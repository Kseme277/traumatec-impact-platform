"""Génération de badges imprimables au format Word (.docx), charte AO Alliance, style « badge de salon ».

Badge vertical avec QR code (valeur = numéro du badge) : image de fond (beige, formes abstraites, générée par Pillow) derrière un tableau
Word entièrement éditable : logo, titre lisible de l'événement, ville, bloc coloré des dates, lieu, nom du
participant, organisation, numéro de badge discret et bandeau du rôle (couleur selon le rôle).
Polices : Arial Narrow (titres) et Calibri (texte) ; Word/LibreOffice les remplacent par une police voisine si absentes.
"""

from __future__ import annotations

import io
from dataclasses import dataclass

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from PIL import Image

from app.services import badge_image as bi

NAVY = bi.hexcolor(bi.NAVY)
TITLE = bi.hexcolor(bi.TITLE)
BLOCK = bi.hexcolor(bi.BLOCK)
GREEN = bi.hexcolor(bi.GREEN)
GREEN_DARK = bi.hexcolor(bi.GREEN_DARK)
BLUE_MID = bi.hexcolor(bi.BLUE_MID)
MUTED = bi.hexcolor(bi.MUTED)
HEAD_FONT = "Arial Narrow"
BODY_FONT = "Calibri"
PX_PER_MM = 12  # résolution de l'image de fond


@dataclass(frozen=True)
class BadgeFormat:
    width: float  # mm
    height: float  # mm
    cols: int
    rows: int
    scale: float  # facteur de police

    @property
    def per_page(self) -> int:
        return self.cols * self.rows


FORMATS: dict[str, BadgeFormat] = {
    # CR80 (carte bancaire 54 x 85,6 mm) en portrait : 3 x 3 par page A4
    "cr80": BadgeFormat(54, 85, 3, 3, 1.0),
    # Grand badge ~A6 (95 x 135 mm, entre dans les marges d'impression) : 2 x 2 par page A4
    "large": BadgeFormat(95, 135, 2, 2, 1.62),
}
FORMAT_ALIASES = {"a6": "large"}
LAYOUTS = ("card", "sheet")


def resolve_format(name: str | None) -> str:
    name = FORMAT_ALIASES.get((name or "cr80").lower(), (name or "cr80").lower())
    return name if name in FORMATS else "cr80"


@dataclass
class BadgeData:
    full_name: str
    role: str
    institution: str | None
    badge_code: str
    first_name: str | None = None
    last_name: str | None = None
    photo: bytes | None = None  # conservé pour compatibilité (non affiché sur ce modèle)


# ---------------------------------------------------------------------------
# Images
# ---------------------------------------------------------------------------


def _logo_png() -> bytes:
    img = Image.open(bi.LOGO_FILE).convert("RGBA")
    img = img.resize((600, int(img.height * 600 / img.width)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def _background_png(fmt: BadgeFormat) -> bytes:
    img = bi.render_background(int(fmt.width * PX_PER_MM), int(fmt.height * PX_PER_MM))
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Helpers XML / docx
# ---------------------------------------------------------------------------


def _shade(cell, color: str | None) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    for old in tc_pr.findall(qn("w:shd")):
        tc_pr.remove(old)
    if color:
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), color)
        tc_pr.append(shd)


def _cell_margins(cell, top=0, bottom=0, left=0, right=0) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), str(int(val)))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tc_pr.append(mar)


def _valign(cell, value: str = "center") -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    el = OxmlElement("w:vAlign")
    el.set(qn("w:val"), value)
    tc_pr.append(el)


def _borders(cell, color: str | None, style: str = "single", sz: int = 4) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    b = OxmlElement("w:tcBorders")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        if color:
            el.set(qn("w:val"), style)
            el.set(qn("w:sz"), str(sz))
            el.set(qn("w:color"), color)
        else:
            el.set(qn("w:val"), "nil")
        b.append(el)
    tc_pr.append(b)


def _borders_bottom(cell, color: str, sz: int) -> None:
    """Filet inférieur (trait de couleur sous le bloc des dates)."""
    tc_pr = cell._tc.get_or_add_tcPr()
    b = tc_pr.find(qn("w:tcBorders"))
    if b is None:
        b = OxmlElement("w:tcBorders")
        tc_pr.append(b)
    for old in b.findall(qn("w:bottom")):
        b.remove(old)
    el = OxmlElement("w:bottom")
    el.set(qn("w:val"), "single")
    el.set(qn("w:sz"), str(sz))
    el.set(qn("w:color"), color)
    b.append(el)


def _fixed_layout(table) -> None:
    tbl_pr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl_pr.append(layout)
    ind = OxmlElement("w:tblInd")  # pas de retrait : le badge doit coller au bord gauche de la page
    ind.set(qn("w:w"), "0")
    ind.set(qn("w:type"), "dxa")
    tbl_pr.append(ind)
    mar = OxmlElement("w:tblCellMar")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), "0")
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tbl_pr.append(mar)
    table.autofit = False


def _row_height(row, mm: float) -> None:
    row.height = Mm(mm)
    row.height_rule = WD_ROW_HEIGHT_RULE.EXACTLY


def _no_split(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))


def _para(cell, first: bool = True):
    p = cell.paragraphs[0] if first else cell.add_paragraph()
    pf = p.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    return p


def _run(p, text: str, size: float, bold=False, color: str = "000000", spacing: float | None = None):
    r = p.add_run(text)
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.name = "Calibri"
    r.font.color.rgb = RGBColor.from_string(color)
    if spacing:
        sp = OxmlElement("w:spacing")
        sp.set(qn("w:val"), str(int(spacing * 20)))
        r._r.get_or_add_rPr().append(sp)
    return r


def _shrink_trailing_paragraph(cell) -> None:
    """Word impose un paragraphe après un tableau imbriqué : le réduire à 1 pt."""
    last = cell.paragraphs[-1]
    last.paragraph_format.space_before = Pt(0)
    last.paragraph_format.space_after = Pt(0)
    last.paragraph_format.line_spacing = Pt(1)
    r = last.add_run("")
    r.font.size = Pt(1)


def _truncate(text: str, limit: int) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


# ---------------------------------------------------------------------------
# Badge
# ---------------------------------------------------------------------------

NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"


def _anchor_behind(run, offset_x_twips: int = 0) -> None:
    """Transforme l'image en ligne d'un run en image flottante derrière le texte, calée en haut à gauche de la cellule."""
    inline = run._r.xpath(".//wp:inline")[0]
    extent = inline.find(qn("wp:extent"))
    doc_pr = inline.find(qn("wp:docPr"))
    graphic = inline.find(qn("a:graphic"))
    anchor = parse_xml(
        f'<wp:anchor xmlns:wp="{NS_WP}" distT="0" distB="0" distL="0" distR="0" simplePos="0" '
        'relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        f'<wp:positionH relativeFrom="column"><wp:posOffset>{-offset_x_twips * 635}</wp:posOffset></wp:positionH>'
        '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
        f'<wp:extent cx="{extent.get("cx")}" cy="{extent.get("cy")}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/></wp:anchor>'
    )
    anchor.append(doc_pr)
    anchor.append(OxmlElement("wp:cNvGraphicFramePr"))
    anchor.append(graphic)
    inline.getparent().replace(inline, anchor)


def _set_font(r, name: str) -> None:
    r.font.name = name
    rpr = r._r.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.insert(0, fonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        fonts.set(qn(attr), name)


def _text(p, text: str, size: float, color: str, bold=True, head=False, spacing: float | None = None) -> None:
    r = p.add_run(text)
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = RGBColor.from_string(color)
    _set_font(r, HEAD_FONT if head else BODY_FONT)
    if spacing:
        sp = OxmlElement("w:spacing")
        sp.set(qn("w:val"), str(int(spacing * 20)))
        r._r.get_or_add_rPr().append(sp)


def _line(cell, first: bool, space_before: float = 0, line_pt: float | None = None):
    p = _para(cell, first)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(space_before)
    if line_pt:
        p.paragraph_format.line_spacing = Pt(line_pt)
    return p


def _merge_row(row, ncols: int):
    cell = row.cells[0]
    if ncols > 1:
        cell = cell.merge(row.cells[ncols - 1])
    return cell


def _fill_badge(cell, badge: BadgeData, event, title: str, venue: str, fmt: BadgeFormat, assets: dict[str, bytes]) -> None:
    w, h, s = fmt.width, fmt.height, fmt.scale
    style = bi.role_style(badge.role)
    fill, ink = bi.hexcolor(style["fill"]), bi.hexcolor(style["ink"])
    has_venue = bool(venue)
    total = h - 1.2  # place pour le paragraphe obligatoire après le tableau
    fr = [bi.ROW_TOP, bi.ROW_DATES, bi.ROW_VENUE if has_venue else 0.0, 0.0, bi.ROW_QR, bi.ROW_BAND]
    fr[3] = 1.0 - sum(fr)
    heights = [total * f for f in fr]
    margin_w = w * bi.BLOCK_X
    cols = [margin_w, w - 2 * margin_w, margin_w]

    first_p = cell.paragraphs[0]._p if cell.paragraphs and not cell.paragraphs[0].text else None
    nrows = 6 if has_venue else 5
    inner = cell.add_table(rows=nrows, cols=3)
    if first_p is not None:  # paragraphe vide initial : il décalerait le badge vers le bas
        first_p.getparent().remove(first_p)
    inner.alignment = WD_TABLE_ALIGNMENT.CENTER
    _fixed_layout(inner)
    for col, cw in zip(inner.columns, cols):
        col.width = Mm(cw)
    hs = [x for x in heights if x > 0]
    for row, hh in zip(inner.rows, hs):
        _row_height(row, hh)
        _no_split(row)
    pad = int(w * 2.0)  # marges latérales du texte (twips)

    def merged(i):
        c = _merge_row(inner.rows[i], 3)
        c.width = Mm(w)
        _borders(c, None)
        _cell_margins(c, left=pad, right=pad)
        return c

    inner_w_mm = w - 2 * pad / 56.7
    safe = inner_w_mm * 0.95  # marge de sécurité (la police de repli peut être plus large)

    # 1. haut : logo + titre + ville
    c = merged(0)
    _valign(c, "top")
    p0 = _para(c)  # paragraphe d'ancrage du fond (1 pt), calé sur le coin haut-gauche du badge
    p0.paragraph_format.line_spacing = Pt(1)
    bg_run = p0.add_run()
    bg_run.add_picture(io.BytesIO(assets["bg"]), width=Mm(w), height=Mm(h))
    _anchor_behind(bg_run, pad)
    p = _line(c, False, space_before=h * 0.035 * 2.83)
    p.add_run().add_picture(io.BytesIO(assets["logo"]), width=Mm(w * 0.40))
    kind, rest = bi.split_title(title)
    where = ", ".join(x for x in [event.city, event.country] if x).upper()
    avail_pt = heights[0] / 25.4 * 72 - h * 0.035 * 2.83 - 1 - (w * 0.40 * 220 / 718) / 25.4 * 72 - (11 * s if where else 4) - 4
    if kind:  # mot-clé du type (« COURS ») : petit repère au-dessus du titre
        ksz = 6.6 * s
        q = _line(c, False, space_before=3 * s, line_pt=ksz * 1.2)
        _text(q, kind.upper(), ksz, GREEN_DARK, spacing=2.6 * s)
        avail_pt -= ksz * 1.2 + 3 * s
    pt_w = safe / 25.4 * 72  # largeur disponible en points
    for sizes, max_lines in (
        ([17 * s, 15.5 * s, 14 * s, 12.5 * s, 11 * s, 10 * s, 9 * s, 8 * s], 3),
        ([7.4 * s, 6.8 * s, 6.2 * s, 5.6 * s, 5.0 * s], 4),
    ):
        size, lines = bi.fit_text((rest or title).upper(), sizes, pt_w, max_lines, narrow=True)
        if len(lines) * size * 1.1 <= avail_pt:
            break
    for line in lines:
        q = _line(c, False, space_before=0, line_pt=size * 1.1)
        _text(q, line, size, TITLE, head=True)
    if where:
        wsz, wl = bi.fit_text(where, [6.8 * s, 6 * s, 5.2 * s, 4.6 * s], pt_w, 1, weight=700, spacing=1.6 * s)
        q = _line(c, False, space_before=3 * s)
        _text(q, wl[0], wsz, GREEN_DARK, spacing=1.6 * s)

    # 2. bloc des dates (cellule centrale colorée)
    row = inner.rows[1]
    for i in (0, 2):
        row.cells[i].width = Mm(cols[i])
        _borders(row.cells[i], None)
    dc = row.cells[1]
    dc.width = Mm(cols[1])
    _shade(dc, BLOCK)
    _borders(dc, None)
    _valign(dc)
    dlines, year = bi.badge_dates(event.start_date, event.end_date)
    first = True
    dw_pt = (cols[1] - 2) / 25.4 * 72 * 0.95
    dsz = 8.4 * s
    while dsz > 5 and any(bi.text_width(x, dsz, weight=600, spacing=0.9 * s) > dw_pt for x in dlines):
        dsz -= 0.4
    for line in dlines:
        q = _line(dc, first, line_pt=dsz * 1.25)
        first = False
        _text(q, line, dsz, "FFFFFF", bold=False, spacing=0.9 * s)
    if year:
        q = _line(dc, first, space_before=2 * s)
        _text(q, year, dsz * 1.25, GREEN, spacing=1.1 * s)
    _borders_bottom(dc, GREEN, 18)

    idx = 2
    # 3. lieu (facultatif)
    if has_venue:
        c = merged(idx)
        _valign(c)
        vsz, vl = bi.fit_text(venue.upper(), [8 * s, 7 * s, 6 * s, 5.2 * s], pt_w, 2, weight=800, spacing=0.9 * s)
        for i, line in enumerate(vl):
            q = _line(c, i == 0, line_pt=vsz * 1.2)
            _text(q, line, vsz, GREEN_DARK, spacing=0.9 * s)
        idx += 1

    # 4. participant
    c = merged(idx)
    _valign(c)
    last, first_name = bi.split_person(badge.full_name, badge.first_name, badge.last_name)
    inst = " ".join((badge.institution or "").split())
    budget = heights[idx] / 25.4 * 72 - 4  # points disponibles dans le bloc participant
    for k in (1.0, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52):  # réduction progressive si noms/organisation longs
        lsz, llines = bi.fit_text(last, [x * s * k for x in (18, 16, 14, 12.5, 11, 9.5, 8.5)], pt_w, 2, narrow=True)
        fsz, fl = bi.fit_text(first_name, [x * s * k for x in (11, 10, 9, 8, 7)], pt_w, 2, weight=600) if first_name else (0, [])
        isz, il = bi.fit_text(inst, [x * s * k for x in (6.8, 6, 5.4, 4.8)], pt_w, 2, weight=500) if inst else (0, [])
        csz = 0
        need = (
            len(llines) * lsz * 1.05
            + len(fl) * fsz * 1.15 + (2 * s if fl else 0)
            + len(il) * isz * 1.2 + (3 * s if il else 0)
            + (csz * 1.2 + 4 * s if csz else 0)
        )
        if need <= budget:
            break
    first = True
    for line in llines:
        q = _line(c, first, line_pt=lsz * 1.05)
        first = False
        _text(q, line, lsz, TITLE, head=True)
    for i, line in enumerate(fl):
        q = _line(c, False, space_before=2 * s if i == 0 else 0, line_pt=fsz * 1.15)
        _text(q, line, fsz, BLUE_MID, bold=True)
    for i, line in enumerate(il):
        q = _line(c, False, space_before=3 * s if i == 0 else 0, line_pt=isz * 1.2)
        _text(q, line, isz, MUTED, bold=False)
    idx += 1

    # 5. QR code + numéro du badge
    c = merged(idx)
    _valign(c)
    qr_mm = min(heights[idx] * 0.86, w * 0.36)
    q = _line(c, True)
    if badge.badge_code:
        q.add_run().add_picture(io.BytesIO(bi.qr_png(badge.badge_code, 400)), width=Mm(qr_mm), height=Mm(qr_mm))
        csz = 6.2 * s
        r_text = q.add_run(f"   N° {badge.badge_code}")
        r_text.font.size = Pt(csz)
        r_text.font.bold = True
        r_text.font.color.rgb = RGBColor.from_string(TITLE)
        _set_font(r_text, BODY_FONT)
        rise = max(0, int((qr_mm / 25.4 * 72 / 2 - csz * 0.35) * 2))  # demi-points : centre le texte sur le QR
        pos = OxmlElement("w:position")
        pos.set(qn("w:val"), str(rise))
        r_text._r.get_or_add_rPr().append(pos)
    idx += 1

    # 6. bandeau du rôle
    c = merged(idx)
    _shade(c, fill)
    _valign(c)
    rsz, rl = bi.fit_text(style["label"], [19 * s, 17 * s, 15 * s, 13 * s, 11 * s], pt_w, 1, weight=700, spacing=2.2 * s)
    q = _line(c, True)
    _text(q, rl[0], rsz, ink, spacing=2.2 * s)

    _shrink_trailing_paragraph(cell)


def build_badges_docx(event, badges: list[BadgeData], fmt_name: str = "cr80", layout: str = "sheet", venue: str = "") -> bytes:
    """``layout="card"`` : une page = un badge, à la taille exacte du badge, marges 0 (impression directe
    sur cartes / porte-badges). ``layout="sheet"`` : planche A4 avec plusieurs badges et traits de coupe."""
    fmt = FORMATS[resolve_format(fmt_name)]
    assets = {"logo": _logo_png(), "bg": _background_png(fmt)}
    title = bi.badge_title(event.title, getattr(event, "city", None), getattr(event, "country", None))
    doc = Document()
    sec = doc.sections[0]
    normal = doc.styles["Normal"]
    normal.font.name = BODY_FONT
    normal.paragraph_format.space_after = Pt(0)

    def _tail_paragraph():
        last = doc.add_paragraph()
        last.paragraph_format.space_before = Pt(0)
        last.paragraph_format.space_after = Pt(0)
        last.paragraph_format.line_spacing = Pt(1)
        last.add_run("").font.size = Pt(1)

    if layout == "card":
        sec.page_width, sec.page_height = Mm(fmt.width), Mm(fmt.height)
        sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Mm(0)
        sec.header_distance = sec.footer_distance = Mm(0)
        for index, badge in enumerate(badges or [None]):
            table = doc.add_table(rows=1, cols=1)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            _fixed_layout(table)
            table.columns[0].width = Mm(fmt.width)
            row = table.rows[0]
            row.height = Mm(fmt.height - 0.8)  # « au moins » : une hauteur exacte masque le contenu imbriqué dans LibreOffice
            row.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
            _no_split(row)
            cell = row.cells[0]
            cell.width = Mm(fmt.width)
            _cell_margins(cell)
            _borders(cell, None)
            if badge is not None:
                _fill_badge(cell, badge, event, title, venue, fmt, assets)
            if index < len(badges) - 1:
                _tail_paragraph()
                doc.add_section(WD_SECTION.NEW_PAGE)  # saut de page : la section porte la taille du badge
        _tail_paragraph()
    else:
        sec.page_width, sec.page_height = Mm(210), Mm(297)
        margin = 8
        sec.left_margin = sec.right_margin = Mm(margin)
        sec.top_margin = sec.bottom_margin = Mm(margin)
        gap = 2.0  # mm autour de chaque badge (trait de coupe)
        cell_w = fmt.width + gap
        cell_h = fmt.height + gap
        chunks = [badges[i : i + fmt.per_page] for i in range(0, len(badges), fmt.per_page)] or [[]]
        for index, chunk in enumerate(chunks):
            if index:
                doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
            rows = max(1, -(-len(chunk) // fmt.cols))
            table = doc.add_table(rows=rows, cols=fmt.cols)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            _fixed_layout(table)
            for col in table.columns:
                col.width = Mm(cell_w)
            for r_i, row in enumerate(table.rows):
                _row_height(row, cell_h)
                _no_split(row)
                for c_i, cell in enumerate(row.cells):
                    cell.width = Mm(cell_w)
                    _cell_margins(cell, top=int(gap * 56.7 / 2), bottom=int(gap * 56.7 / 2), left=int(gap * 56.7 / 2), right=int(gap * 56.7 / 2))
                    _borders(cell, "B0B7BF", style="dashed", sz=4)
                    pos = r_i * fmt.cols + c_i
                    if pos < len(chunk):
                        _fill_badge(cell, chunk[pos], event, title, venue, fmt, assets)
                    else:
                        _borders(cell, None)
            if index == len(chunks) - 1:
                _tail_paragraph()
    doc.core_properties.title = f"Badges - {event.title}"
    doc.core_properties.author = "AO Alliance - TIP"
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
