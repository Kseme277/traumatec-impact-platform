"""Écrit les informations de l'événement dans le fichier programme (.docx) du paquet.

Indépendant des présentations : les emplacements du modèle (titre, ville, pays, lieu, dates, responsable)
sont repérés par leur texte (champs ``{{ }}`` ou textes exemple du modèle) et remplacés à plat, paragraphe
par paragraphe (les champs peuvent être coupés en plusieurs « runs » Word). La section « Collège
d'enseignants » n'est jamais modifiée. Les dates des jours (« Jour 1 – date ») sont posées par
programme_table_fill.fill_programme_docx.
"""

from __future__ import annotations

import io
import re
import zipfile
from typing import Any

from lxml import etree

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML_NS = "http://www.w3.org/XML/1998/namespace"


def _q(tag: str) -> str:
    return f"{{{W}}}{tag}"


_APOS = r"[’'`´ ]?"
_RE_TITLE = re.compile(r"\{\{\s*Nom\s+de\s+l" + _APOS + r"\s*[eé]v[eé]nement\s*\}\}", re.I)
_RE_DATE = re.compile(r"\{\{\s*Date\s+de\s+l" + _APOS + r"\s*[eé]v[eé]nement\s*\}\}", re.I)
_RE_CITY = re.compile(r"\{\{\s*Ville\s*\}\}", re.I)
_RE_COUNTRY = re.compile(r"\{\{\s*Pays\s*\}\}", re.I)
_RE_RESP = re.compile(r"\{\{\s*Nom\s+du\s+respons[a-z]*[^}]*\}\}", re.I)
_RE_LIEU_HEAD = re.compile(r"^\s*Lieu\s+du\s+(cours|séminaire|seminaire)\s*$", re.I)
_COLLEGE_START = re.compile(r"Collège\s+d.\s*enseignants", re.I)
_COLLEGE_END = re.compile(r"^\s*Organisation\s+du\s+(cours|séminaire|seminaire)", re.I)


def _own_text_nodes(p: etree._Element) -> list[etree._Element]:
    """Éléments w:t appartenant directement à ce paragraphe (pas ceux des zones de texte imbriquées)."""
    out = []
    for t in p.iter(_q("t")):
        anc = t.getparent()
        while anc is not None and anc.tag != _q("p"):
            anc = anc.getparent()
        if anc is p:
            out.append(t)
    return out


def _strip_highlight(p: etree._Element, nodes: list[etree._Element]) -> None:
    for t in nodes:
        r = t.getparent()
        rpr = r.find(_q("rPr")) if r is not None else None
        if rpr is not None:
            for tag in ("highlight", "shd"):
                for n in rpr.findall(_q(tag)):
                    rpr.remove(n)


def _set_t(t: etree._Element, value: str) -> None:
    t.text = value
    t.set(f"{{{XML_NS}}}space", "preserve")


def _replace_spans(nodes: list[etree._Element], spans: list[tuple[int, int, str]]) -> None:
    """Remplace des plages [s, e) du texte concaténé des nœuds w:t (de droite à gauche)."""
    for s, e, new in sorted(spans, reverse=True):
        pos = 0
        placed = False
        for t in nodes:
            txt = t.text or ""
            a, b = pos, pos + len(txt)
            pos = b
            if b <= s or a >= e:
                continue
            lo, hi = max(s, a) - a, min(e, b) - a
            if not placed:
                _set_t(t, txt[:lo] + new + txt[hi:])
                placed = True
            else:
                _set_t(t, txt[:lo] + txt[hi:])


def _sub(p: etree._Element, pattern: re.Pattern[str], value: str) -> bool:
    nodes = _own_text_nodes(p)
    text = "".join(t.text or "" for t in nodes)
    spans = [(m.start(), m.end(), value) for m in pattern.finditer(text)]
    if not spans:
        return False
    _replace_spans(nodes, spans)
    _strip_highlight(p, nodes)
    return True


def _ptext(p: etree._Element) -> str:
    return "".join(t.text or "" for t in _own_text_nodes(p))


def _fill_part(root: etree._Element, values: dict[str, str]) -> None:
    in_college = False
    lieu_countdown = 0
    for p in root.iter(_q("p")):
        text = _ptext(p)
        if _COLLEGE_START.search(text):
            in_college = True
        elif in_college and _COLLEGE_END.search(text):
            in_college = False

        # lieu : première ligne non vide après « Lieu du cours / séminaire » (texte exemple du modèle)
        if lieu_countdown and text.strip():
            nodes = _own_text_nodes(p)
            m = re.search(r"\S(?:.*\S)?", text)
            if m and values["lieu"]:
                _replace_spans(nodes, [(m.start(), m.end(), values["lieu"])])
                _strip_highlight(p, nodes)
            lieu_countdown = 0
            continue
        if lieu_countdown:
            lieu_countdown -= 1
        if _RE_LIEU_HEAD.match(text):
            lieu_countdown = 3
            continue

        if "{{" not in text or in_college:
            continue
        if re.search(r"Ens\.|Nom\s+du\s+Res\.", text, re.I):
            continue
        if values["title"]:
            _sub(p, _RE_TITLE, values["title"])
        if values["date"]:
            _sub(p, _RE_DATE, values["date"])
        if values["city"]:
            _sub(p, _RE_CITY, values["city"])
        if values["country"]:
            _sub(p, _RE_COUNTRY, values["country"])
        if values["responsible"]:
            _sub(p, _RE_RESP, values["responsible"])


def fill_programme_event_info(docx_bytes: bytes, context: dict[str, Any]) -> bytes:
    """Retourne le docx avec titre / dates / ville / pays / lieu / responsable de l'événement écrits à leur place."""
    from tip_common.location_fields import country_doc_display

    country_raw = str(context.get("country") or "").strip()
    values = {
        "title": str(context.get("title") or "").strip(),
        "date": str(context.get("date_range_formatted") or context.get("date_single_formatted") or "").strip(),
        "city": str(context.get("city") or "").strip(),
        "country": country_doc_display(country_raw) if country_raw else "",
        "lieu": str(context.get("lieu_formatted") or context.get("lieu") or "").strip(),
        "responsible": str(context.get("responsible_person") or "").strip(),
    }
    zin = zipfile.ZipFile(io.BytesIO(docx_bytes))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if re.fullmatch(r"word/(document|header\d*|footer\d*)\.xml", item.filename):
                root = etree.fromstring(data)
                _fill_part(root, values)
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            zout.writestr(item, data)
    return out.getvalue()
