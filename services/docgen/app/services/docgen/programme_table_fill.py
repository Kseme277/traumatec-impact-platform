"""Remplit le VRAI fichier programme du paquet (.docx) avec les présentations de l'événement.

Le modèle garde son en-tête, ses logos et sa mise en page : on réutilise ses tableaux « jour »
(ligne titre du jour + ligne TEMPS / SUJET / QUI), on remplace les lignes du corps par une ligne
par présentation (ordre jour, position) en clonant la mise en forme d'une ligne modèle existante.

- Un jour sans présentation conserve le contenu du modèle.
- Plus de jours que de tableaux dans le modèle : le dernier tableau jour est cloné.
- Un jour coupé en plusieurs tableaux (matin / après-midi) est fusionné dans le premier.
"""

from __future__ import annotations

import copy
import io
import logging
import re
import zipfile
from datetime import date
from typing import Any

from lxml import etree

logger = logging.getLogger(__name__)

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML_NS = "http://www.w3.org/XML/1998/namespace"
_MONTHS = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre")
_DAYS = ("Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche")

_TIME_RE = re.compile(r"^\s*\d{1,2}\s*[:hH.]\s*\d{2}")
_BREAK_RE = re.compile(r"pause|déjeuner|dejeuner|repas|lunch|\bcafé\b", re.I)
_MODULE_RE = re.compile(r"^\s*module\b", re.I)


def _q(tag: str) -> str:
    return f"{{{W}}}{tag}"


def _text(el: etree._Element) -> str:
    return "".join(t.text or "" for t in el.iter(_q("t"))).strip()


def day_label(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{_DAYS[d.weekday()]} {d.day} {_MONTHS[d.month - 1]} {d.year}"


# --------------------------------------------------------------------------- tables


def _rows(tbl: etree._Element) -> list[etree._Element]:
    return tbl.findall(_q("tr"))


def _cells(tr: etree._Element) -> list[etree._Element]:
    return tr.findall(_q("tc"))


def _span(tc: etree._Element) -> int:
    el = tc.find(f"{_q('tcPr')}/{_q('gridSpan')}")
    try:
        return int(el.get(_q("val"))) if el is not None else 1
    except (TypeError, ValueError):
        return 1


def _has_vmerge(tr: etree._Element) -> bool:
    return tr.find(f".//{_q('vMerge')}") is not None


def _starts(tr: etree._Element) -> list[int]:
    out, pos = [], 0
    for tc in _cells(tr):
        out.append(pos)
        pos += _span(tc)
    return out


def _header_index(tbl: etree._Element) -> int | None:
    """Index de la ligne d'en-tête de colonnes (TEMPS/HEURE + SUJET) parmi les 4 premières lignes."""
    for i, tr in enumerate(_rows(tbl)[:4]):
        texts = [_text(tc).upper() for tc in _cells(tr)]
        if any(t.startswith(("TEMPS", "HEURE")) for t in texts) and any(t.startswith("SUJET") for t in texts):
            return i
    return None


def _columns(header: etree._Element) -> dict[str, int]:
    """Position de grille de chaque colonne : time / title / who."""
    cols: dict[str, int] = {}
    for start, tc in zip(_starts(header), _cells(header)):
        t = _text(tc).upper()
        if t.startswith(("TEMPS", "HEURE")) and "time" not in cols:
            cols["time"] = start
        elif t.startswith("SUJET") and "title" not in cols:
            cols["title"] = start
        elif t.startswith("QUI") and "who" not in cols:
            cols["who"] = start
    return cols


def _cell_at(tr: etree._Element, grid_col: int) -> etree._Element | None:
    for start, tc in zip(_starts(tr), _cells(tr)):
        if start <= grid_col < start + _span(tc):
            return tc
    return None


def _set_cell_text(tc: etree._Element, value: str, *, keep_extra_paragraphs: bool = False) -> None:
    paras = tc.findall(_q("p"))
    if not paras:
        paras = [etree.SubElement(tc, _q("p"))]
    target = next((p for p in paras if _text(p)), paras[0])
    if not keep_extra_paragraphs:
        for p in paras:
            if p is not target:
                tc.remove(p)
    runs = [r for r in target.iter(_q("r"))]
    run = next((r for r in runs if r.find(_q("t")) is not None), runs[0] if runs else None)
    if run is None:
        run = etree.SubElement(target, _q("r"))
        ppr_rpr = target.find(f"{_q('pPr')}/{_q('rPr')}")
        if ppr_rpr is not None:
            run.append(copy.deepcopy(ppr_rpr))
    for r in runs:
        if r is run:
            continue
        for node in list(r):
            if node.tag in (_q("t"), _q("tab"), _q("br")):
                r.remove(node)
        if len(r) == 0 or all(n.tag == _q("rPr") for n in r):
            r.getparent().remove(r)
    for node in list(run):
        if node.tag in (_q("t"), _q("tab"), _q("br")):
            run.remove(node)
    rpr = run.find(_q("rPr"))
    if rpr is not None:  # le modèle surligne ses zones à remplir : plus de surlignage une fois rempli
        for tag in ("highlight", "shd"):
            for node in rpr.findall(_q(tag)):
                rpr.remove(node)
    # une seule ligne par valeur ; les sauts de ligne internes deviennent des w:br
    parts = str(value).split("\n")
    for i, part in enumerate(parts):
        if i:
            etree.SubElement(run, _q("br"))
        t = etree.SubElement(run, _q("t"))
        t.text = part
        t.set(f"{{{XML_NS}}}space", "preserve")


def _classify(tr: etree._Element, cols: dict[str, int]) -> str:
    """normal / break / module / other pour une ligne du corps."""
    if _has_vmerge(tr) or "title" not in cols:
        return "other"
    title_tc = _cell_at(tr, cols["title"])
    time_tc = _cell_at(tr, cols["time"]) if "time" in cols else None
    title = _text(title_tc) if title_tc is not None else ""
    timed = time_tc is not None and bool(_TIME_RE.match(_text(time_tc)))
    if not title:
        return "other"
    if _MODULE_RE.match(title) and not timed:
        return "module"
    if _BREAK_RE.search(title) and len(title) < 40:
        return "break"
    if timed:
        who_tc = _cell_at(tr, cols["who"]) if "who" in cols else None
        return "normal" if (who_tc is not None and _text(who_tc)) else "normal_nowho"
    return "other"


def _pick_prototypes(body: list[etree.Element], cols: dict[str, int]) -> dict[str, etree._Element]:
    protos: dict[str, etree._Element] = {}
    for tr in body:
        kind = _classify(tr, cols)
        if kind == "normal_nowho":
            protos.setdefault("normal_nowho", tr)
        else:
            protos.setdefault(kind, tr)
    if "normal" not in protos and "normal_nowho" in protos:
        protos["normal"] = protos["normal_nowho"]
    return protos


def _time_label(p: dict[str, Any]) -> str:
    start, end = p.get("start_time") or "", p.get("end_time") or ""
    if start and end:
        return f"{start}–{end}"
    return start


def _build_row(proto: etree._Element, cols: dict[str, int], p: dict[str, Any], kind: str) -> etree._Element:
    row = copy.deepcopy(proto)
    used: set[Any] = set()
    values = {
        "time": _time_label(p) if kind != "module" else "",
        "title": p["title"],
        "who": p.get("speaker") or "",
    }
    for key, grid_col in cols.items():
        tc = _cell_at(row, grid_col)
        if tc is None or tc in used:
            continue
        used.add(tc)
        _set_cell_text(tc, values[key])
    _absorb_empty_trailing_cells(row, cols.get("who"))
    # colonnes annexes du modèle (ex. « Salle XX ») : salle de la présentation ou vide
    for tc in _cells(row):
        if tc in used:
            continue
        if _text(tc):
            _set_cell_text(tc, p.get("room") or "")
    return row


def _absorb_empty_trailing_cells(row: etree._Element, who_col: int | None) -> None:
    """Colonne QUI trop étroite (cellule d'extrémité vide à droite) : on l'élargit sur les cellules vides suivantes."""
    if who_col is None:
        return
    tcs = _cells(row)
    idx = next((i for i, tc in enumerate(tcs) if _cell_at(row, who_col) is tc), None)
    if idx is None:
        return
    who = tcs[idx]
    for nxt in tcs[idx + 1 :]:
        if _text(nxt) or nxt.find(f".//{_q('vMerge')}") is not None:
            return
    for nxt in tcs[idx + 1 :]:
        pr = who.find(_q("tcPr"))
        if pr is None:
            return
        span = pr.find(_q("gridSpan"))
        if span is None:
            span = etree.Element(_q("gridSpan"))
            tcw = pr.find(_q("tcW"))
            (tcw.addnext(span) if tcw is not None else pr.insert(0, span))
        span.set(_q("val"), str(_span(who) + _span(nxt)))
        w1, w2 = who.find(f"{_q('tcPr')}/{_q('tcW')}"), nxt.find(f"{_q('tcPr')}/{_q('tcW')}")
        if w1 is not None and w2 is not None:
            try:
                w1.set(_q("w"), str(int(w1.get(_q("w"))) + int(w2.get(_q("w")))))
            except (TypeError, ValueError):
                pass
        row.remove(nxt)


# --------------------------------------------------------------------------- groupes de jours


def _day_key(tbl: etree._Element) -> str:
    title = _text(_rows(tbl)[0]) if _rows(tbl) else ""
    m = re.search(r"\d+", title)
    return m.group(0) if m else title.lower()


def _schedule_groups(body: etree._Element) -> list[list[etree._Element]]:
    groups: list[list[etree._Element]] = []
    last_key: str | None = None
    for tbl in body.findall(_q("tbl")):
        if _header_index(tbl) is None:
            continue
        key = _day_key(tbl)
        if groups and key == last_key:
            groups[-1].append(tbl)
        else:
            groups.append([tbl])
        last_key = key
    return groups


def _page_break_paragraph() -> etree._Element:
    p = etree.Element(_q("p"))
    r = etree.SubElement(p, _q("r"))
    br = etree.SubElement(r, _q("br"))
    br.set(_q("type"), "page")
    return p


def _is_blank_paragraph(el: etree._Element | None) -> bool:
    return el is not None and el.tag == _q("p") and not _text(el)


def _remove_table(tbl: etree._Element) -> None:
    prev = tbl.getprevious()
    parent = tbl.getparent()
    parent.remove(tbl)
    if _is_blank_paragraph(prev) and prev.getparent() is parent:
        parent.remove(prev)


_DAY_TITLE_RE = re.compile(
    r"^\s*(jour\s*\d+(\s*[–-].*)?|(lundi|mardi|mercredi|marcredi|jeudi|vendredi|samedi|dimanche)\s+\d{1,2}\s+\S+\s+\d{4,5}|date)\s*$",
    re.I,
)


def _set_day_title(tbl: etree._Element, iso: str, ordinal: int) -> None:
    """Lignes titre du jour (1re ligne, et rappels « Jour N » / date seule en cours de tableau) : « Jour N – date » ou la date seule."""
    rows = _rows(tbl)
    if not rows:
        return
    header = _header_index(tbl) or 0
    label = day_label(iso)
    for i, tr in enumerate(rows):
        tcs = _cells(tr)
        if not tcs:
            continue
        old = _text(tcs[0])
        if i == 0:
            if header == 0:
                continue
        elif not (_DAY_TITLE_RE.match(old) and not any(_text(tc) for tc in tcs[1:])):
            continue
        new = f"Jour {ordinal} – {label}" if re.match(r"^\s*jour\b", old, re.I) else label
        _set_cell_text(tcs[0], new, keep_extra_paragraphs=True)


def _fill_group(group: list[etree._Element], items: list[dict[str, Any]], iso: str, ordinal: int) -> bool:
    first = group[0]
    hidx = _header_index(first)
    if hidx is None:
        return False
    rows = _rows(first)
    cols = _columns(rows[hidx])
    if "title" not in cols:
        return False
    body_rows = rows[hidx + 1 :]
    protos = _pick_prototypes(body_rows, cols)
    if "normal" not in protos:  # repli : un autre tableau du même jour
        for other in group[1:]:
            oh = _header_index(other)
            if oh is None:
                continue
            ocols = _columns(_rows(other)[oh])
            if ocols == cols:
                protos = _pick_prototypes(_rows(other)[oh + 1 :], ocols) or protos
                if "normal" in protos:
                    break
    if "normal" not in protos:
        return False
    protos = {k: copy.deepcopy(v) for k, v in protos.items()}

    for tr in body_rows:
        first.remove(tr)
    for it in items:
        title = it["title"]
        if _MODULE_RE.match(title) and not it.get("start_time") and "module" in protos:
            kind = "module"
        elif _BREAK_RE.search(title) and not it.get("speaker") and "break" in protos:
            kind = "break"
        else:
            kind = "normal"
        proto = protos[kind]
        first.append(_build_row(proto, cols, it, kind))
    for other in group[1:]:
        _remove_table(other)
    _set_day_title(first, iso, ordinal)
    return True


def _iso_plus(start_iso: str, n: int) -> str:
    from datetime import timedelta

    return (date.fromisoformat(start_iso[:10]) + timedelta(days=n)).isoformat()


def fill_programme_docx(
    docx_bytes: bytes,
    presentations: list[dict[str, Any]],
    start_date: str | None = None,
    end_date: str | None = None,
) -> bytes:
    """Dates des jours + présentations dans le docx programme.

    - Chaque jour n du modèle reçoit la date start_date + n - 1 (FR), avec ou sans présentation.
    - Événement plus court que le modèle : jours en trop supprimés ; plus long : dernier jour cloné.
    - Présentations : une ligne par présentation (ordre jour, position) ; sans présentation, les lignes d'horaires du modèle restent.
    """
    zin = zipfile.ZipFile(io.BytesIO(docx_bytes))
    root = etree.fromstring(zin.read("word/document.xml"))
    body = root.find(_q("body"))
    changed = _drop_dangling_ignorable(root)
    groups = _schedule_groups(body)
    if not groups:
        if presentations:
            logger.warning("Programme : aucun tableau jour détecté, présentations non insérées")
        return _repack(zin, root) if changed else docx_bytes

    start_iso = str(start_date)[:10] if start_date else ""
    try:
        date.fromisoformat(start_iso)
    except ValueError:
        start_iso = ""
    n_days = 0
    if start_iso and end_date:
        try:
            n_days = (date.fromisoformat(str(end_date)[:10]) - date.fromisoformat(start_iso)).days + 1
        except ValueError:
            n_days = 0

    by_day: dict[str, list[dict[str, Any]]] = {}
    for p in presentations:
        by_day.setdefault(p["day"], []).append(p)
    days = sorted(by_day)
    indexes = list(range(len(days)))
    if start_iso and days:
        try:
            offs = [(date.fromisoformat(d) - date.fromisoformat(start_iso)).days for d in days]
            if all(0 <= o < 15 for o in offs):
                indexes = offs
        except ValueError:
            pass
    needed = max(n_days, (max(indexes) + 1) if indexes else 0) or len(groups)
    needed = min(needed, 15)

    # jours supplémentaires : clone du dernier jour du modèle (tous ses tableaux), saut de page entre les jours
    last_snapshot = [copy.deepcopy(t) for t in groups[-1]]
    anchor = groups[-1][-1]
    while len(groups) < needed:
        pb = _page_break_paragraph()
        anchor.addnext(pb)
        clones = [copy.deepcopy(t) for t in last_snapshot]
        prev = pb
        for c in clones:
            prev.addnext(c)
            prev = c
        groups.append(clones)
        anchor = clones[-1]

    filled: set[int] = set()
    for idx, iso in zip(indexes, days):
        items = sorted(by_day[iso], key=lambda x: (x["position"], x.get("start_time") or ""))
        group = groups[idx]
        if not _fill_group(group, items, iso, idx + 1):
            logger.warning("Programme : jour %s non rempli (modèle sans ligne type)", iso)
            continue
        filled.add(idx)
        prev = group[0].getprevious()
        if prev is not None and prev.tag == _q("tbl"):  # évite la fusion visuelle de deux jours
            prev.addnext(_page_break_paragraph())

    # jours du modèle au-delà de la durée réelle de l'événement : supprimés
    keep = len(groups)
    if n_days >= 1:
        keep = max(n_days, (max(indexes) + 1) if indexes else 0)
        for group in groups[keep:]:
            for tbl in group:
                _remove_table(tbl)

    # date de chaque jour : start_date + n - 1 (tous les tableaux du jour encore présents)
    if start_iso:
        for idx, group in enumerate(groups[:keep]):
            iso = _iso_plus(start_iso, idx)
            for tbl in group:
                if tbl.getparent() is not None:
                    _set_day_title(tbl, iso, idx + 1)

    return _repack(zin, root)


def _drop_dangling_ignorable(root: etree._Element) -> bool:
    """mc:Ignorable cite des préfixes (w14, wp14…) que le remplacement ElementTree amont a retirés : Word refuse le fichier."""
    changed = False
    for key in list(root.attrib):
        if key.endswith("}Ignorable"):
            prefixes = root.attrib[key].split()
            if any(root.nsmap.get(pf) is None for pf in prefixes):
                del root.attrib[key]
                changed = True
    return changed


def _repack(zin: zipfile.ZipFile, root: etree._Element) -> bytes:
    xml = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = xml if item.filename == "word/document.xml" else zin.read(item.filename)
            zout.writestr(item, data)
    return out.getvalue()
