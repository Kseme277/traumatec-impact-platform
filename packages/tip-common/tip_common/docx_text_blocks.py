"""Extraction et réécriture des blocs de texte d'un .docx en préservant la mise en forme.

Un « bloc » est un paragraphe non vide (corps, cellule de tableau, en-tête, pied de page).
À l'écriture, le nouveau texte est placé dans le premier run textuel du paragraphe, les autres
runs textuels sont vidés (leurs propriétés restent), les runs sans texte (images, champs) sont
conservés tels quels.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from typing import Any

from docx import Document
from docx.oxml.ns import qn
from docx.oxml.text.run import CT_R

_W_T, _W_TAB, _W_BR, _W_CR = qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")
_W_P, _W_TBL, _W_TR, _W_TC = qn("w:p"), qn("w:tbl"), qn("w:tr"), qn("w:tc")
_W_DEL = qn("w:del")
_XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
_MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
_TEXT_TAGS = (_W_T, _W_TAB, _W_BR, _W_CR)


class DocxFormatError(ValueError):
    """Fichier illisible ou non .docx."""


@dataclass
class _Part:
    prefix: str
    label: str
    root: Any


def _open(data: bytes):
    try:
        return Document(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001
        raise DocxFormatError("Fichier .docx illisible ou corrompu.") from exc


def _parts(doc) -> list[_Part]:
    parts = [_Part("body", "Corps", doc.element.body)]
    seen: set[int] = set()
    for si, section in enumerate(doc.sections):
        for kind, label, items in (
            ("hdr", "En-tête", (section.header, section.first_page_header, section.even_page_header)),
            ("ftr", "Pied de page", (section.footer, section.first_page_footer, section.even_page_footer)),
        ):
            for vi, item in enumerate(items):
                try:
                    if item.is_linked_to_previous:
                        continue
                    root = item._element
                except Exception:  # noqa: BLE001
                    continue
                if id(root) in seen:
                    continue
                seen.add(id(root))
                parts.append(_Part(f"{kind}{si}_{vi}", label, root))
    return parts


def _in_fallback(el) -> bool:
    return any(a.tag == _MC_FALLBACK for a in el.iterancestors())


def _text_runs(p) -> list:
    runs = []
    for r in p.iter(qn("w:r")):
        if _in_fallback(r) or any(a.tag == _W_DEL for a in r.iterancestors()):
            continue
        # ignore les runs de paragraphes imbriqués (zones de texte) : ils ont leur propre bloc
        if next(a for a in r.iterancestors() if a.tag == _W_P) is not p:
            continue
        if any(c.tag in _TEXT_TAGS for c in r):
            runs.append(r)
    return runs


def _run_text(r) -> str:
    out = []
    for c in r:
        if c.tag == _W_T:
            out.append(c.text or "")
        elif c.tag == _W_TAB:
            out.append("\t")
        elif c.tag in (_W_BR, _W_CR):
            if c.get(qn("w:type")) in (None, "textWrapping", "") or c.tag == _W_CR:
                out.append("\n")
    return "".join(out)


def _para_text(p) -> str:
    return "".join(_run_text(r) for r in _text_runs(p))


def _location(p, root, table_index: dict[int, int], part: _Part, para_no: int) -> str:
    if part.prefix != "body":
        return f"{part.label} · paragraphe {para_no}"
    tc = next((a for a in p.iterancestors() if a.tag == _W_TC), None)
    if tc is None:
        return f"Paragraphe {para_no}"
    tr = tc.getparent()
    tbl = tr.getparent()
    row = list(tbl.iterchildren(_W_TR)).index(tr) + 1
    col = list(tr.iterchildren(_W_TC)).index(tc) + 1
    return f"Tableau {table_index.get(id(tbl), 0) + 1} · ligne {row}, colonne {col}"


def _iter_blocks(doc):
    for part in _parts(doc):
        tables = {id(t): i for i, t in enumerate(part.root.iter(_W_TBL))}
        n = 0
        for p in part.root.iter(_W_P):
            if _in_fallback(p):
                continue
            n += 1
            text = _para_text(p)
            if not text.strip():
                continue
            yield f"{part.prefix}:{n}", _location(p, part.root, tables, part, n), p, text


_PLACEHOLDER_RE = re.compile(r"\{\{|\}\}|\{%|%\}|\{#")
_FIELD_TAGS = (qn("w:fldChar"), qn("w:fldSimple"), qn("w:instrText"))


def _has_placeholder(p, text: str) -> bool:
    """Paragraphe contenant un placeholder Jinja ({{ }}, {% %}) ou un champ Word."""
    if _PLACEHOLDER_RE.search(text):
        return True
    return any(el.tag in _FIELD_TAGS for el in p.iter())


def extract_text_blocks(data: bytes) -> list[dict[str, str]]:
    doc = _open(data)
    return [
        {"id": bid, "location": loc, "text": text, "has_placeholder": _has_placeholder(p, text)}
        for bid, loc, p, text in _iter_blocks(doc)
    ]


def _write_text(r, text: str) -> None:
    for c in [c for c in r if c.tag in _TEXT_TAGS]:
        r.remove(c)
    pieces = text.split("\n")
    for i, piece in enumerate(pieces):
        if i:
            r.append(r.makeelement(_W_BR, {}))
        for j, seg in enumerate(piece.split("\t")):
            if j:
                r.append(r.makeelement(_W_TAB, {}))
            if seg:
                t = r.makeelement(_W_T, {})
                t.text = seg
                t.set(_XML_SPACE, "preserve")
                r.append(t)


def apply_text_changes(data: bytes, changes: dict[str, str]) -> tuple[bytes, int, list[str]]:
    """Retourne (nouveau .docx, nb blocs modifiés, ids inconnus)."""
    doc = _open(data)
    remaining = dict(changes)
    modified = 0
    for bid, _loc, p, text in _iter_blocks(doc):
        if bid not in remaining:
            continue
        new = remaining.pop(bid).replace("\r\n", "\n").replace("\r", "\n")
        if new == text:
            continue
        runs = _text_runs(p)
        _write_text(runs[0], new)
        for r in runs[1:]:
            _write_text(r, "")
        modified += 1
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue(), modified, list(remaining)
