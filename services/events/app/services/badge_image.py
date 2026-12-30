"""Badge de participation (PNG portrait), style « badge de salon » sans QR code.

Composition (de haut en bas) : logo AO Alliance, titre lisible de l'événement, ville/pays en lettres espacées,
bloc coloré des dates, lieu (si connu), participant (nom en grand, prénom, organisation), numéro de badge discret
(saisie manuelle de la présence) et bandeau plein avec le rôle (couleur propre à chaque rôle).

Le fond (beige, formes organiques abstraites) est généré par Pillow : ``render_background`` est aussi utilisé
par le générateur Word (image de fond derrière le texte, qui reste éditable).
Police : Ubuntu Sans (variable, licence libre, fournie dans ``assets``) avec repli sur DejaVu Sans.
"""

from __future__ import annotations

import io
import math
import random
import re
import unicodedata
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parent.parent / "assets"
LOGO_FILE = ASSETS / "ao-alliance-logo.png"

NAVY = (13, 65, 107)  # #0D416B (texte du logo AO Alliance)
GREEN = (149, 193, 37)  # #95C125 (triangle du logo)

# Palette dérivée du logo AO Alliance : bleu marine (texte du logo) et vert (triangle du logo).
TITLE = NAVY  # titres, nom du participant
BLOCK = NAVY  # bloc des dates
BLUE_MID = (38, 96, 145)  # #266091 : prénom
GREEN_DARK = (84, 120, 14)  # #54780E : vert du logo assombri (lisible sur fond clair), ville
MUTED = (91, 105, 120)  # organisation, numéro
SAND = (228, 232, 224)  # #E4E8E0 : fond haut (sable légèrement verdi)
CREAM = (248, 249, 244)  # #F8F9F4 : fond bas
STONE = (201, 222, 139)  # #C9DE8B : formes organiques (vert du logo éclairci)
GREEN_INK = (13, 41, 0)  # texte lisible sur le vert AO
NAVY_DEEP = (7, 38, 66)  # #072642 : bandeau « responsable »

ROLE_STYLE: dict[str, dict[str, Any]] = {
    "participant": {"label": "PARTICIPANT", "fill": GREEN, "ink": NAVY},
    "enseignant": {"label": "ENSEIGNANT", "fill": NAVY, "ink": (255, 255, 255)},
    "responsable": {"label": "RESPONSABLE", "fill": NAVY_DEEP, "ink": GREEN},
}
ROLE_ALIASES = {"apprenant": "participant", "organisateur": "responsable", "organizer": "responsable"}


def role_style(role: str | None) -> dict[str, Any]:
    key = (role or "participant").lower()
    key = ROLE_ALIASES.get(key, key)
    if key in ROLE_STYLE:
        return ROLE_STYLE[key]
    return {"label": (role or "Participant").upper(), "fill": GREEN, "ink": NAVY}


def hexcolor(rgb: tuple[int, int, int]) -> str:
    return "%02X%02X%02X" % rgb


# Format PNG : proportion CR80 54 x 85 mm
WIDTH, HEIGHT = 900, 1417

# Découpage vertical (fractions de la hauteur), commun au PNG et au Word.
ROW_TOP = 0.31
ROW_DATES = 0.14
ROW_VENUE = 0.08
ROW_QR = 0.20  # QR code (scan à l'accueil) + numéro du badge
ROW_BAND = 0.13
BLOCK_X = 0.14  # marge gauche/droite du bloc des dates (fraction de la largeur)

_MONTHS = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
]


# ---------------------------------------------------------------------------
# Textes
# ---------------------------------------------------------------------------


def _norm(text: str | None) -> str:
    s = unicodedata.normalize("NFKD", text or "")
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c)).lower()).strip()


def badge_title(title: str, city: str | None = None, country: str | None = None) -> str:
    """Titre lisible (sans « 2026_… », ville/pays, entre parenthèses) via le formateur commun tip_common."""
    raw = re.sub(r"^\d{4}_", "", (title or "").strip())
    drop = {_norm(city), _norm(country), "tbd", "tba"}
    try:
        from tip_common.title_formatter import _country_to_fr

        drop.add(_norm(_country_to_fr(country or "")))
    except Exception:  # pragma: no cover - formateur indisponible
        pass
    parts = [p.strip() for p in re.split(r"_+", raw) if p.strip()]
    kept = [p for p in parts if _norm(p) not in drop and not p.startswith("(")]
    kept = kept or parts
    cleaned = "_".join(kept)
    try:
        from tip_common.title_formatter import format_document_title

        text = format_document_title({"title": cleaned, "city": None, "country": None}) or cleaned
    except Exception:  # pragma: no cover
        text = cleaned.replace("_", " ")
    text = re.sub(r"\s*[—–-]\s*(République|Sénégal)[^—]*$", "", text)
    text = re.sub(r"AO Alliance\s*[—–-]\s*", "", text)
    text = re.sub(r"\([^)]*\)", "", text)
    text = re.sub(r"^(Cours|Séminaire)\s+(?=(Course|Cours|Seminar|Seminaire|Séminaire)\b)", "", text, flags=re.I)
    text = re.sub(r"^(Course|Cours)\b", "Cours", text, flags=re.I)
    text = re.sub(r"^(Seminar|Seminaire|Séminaire)\b", "Séminaire", text, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip(" -—_")
    city_words = _norm(city).split()
    words = text.split()
    while len(words) > 2 and city_words and len(_norm(words[-1])) >= 3 and city_words[0].startswith(_norm(words[-1])):
        words.pop()  # fragment de la ville resté à la fin du titre
    text = " ".join(words)
    return text or (title or "").strip()


def split_title(title: str) -> tuple[str, str]:
    """(mot-clé du type, reste) : « Cours » / « Principes du traitement… »."""
    words = title.split()
    if len(words) >= 3 and _norm(words[0]) in {"cours", "seminaire", "atelier", "programme", "formation", "conference"}:
        return words[0], " ".join(words[1:])
    return "", title


def _ordinal(day: int) -> str:
    return "1ER" if day == 1 else str(day)


def badge_dates(start: date | None, end: date | None) -> tuple[list[str], str]:
    """Lignes de dates en capitales (« DU 18 AU 19 DÉCEMBRE ») et année (vide si deux années)."""
    if not start and not end:
        return [], ""
    start = start or end
    end = end or start
    assert start and end
    sm, em = _MONTHS[start.month - 1].upper(), _MONTHS[end.month - 1].upper()
    if start == end:
        return [f"LE {_ordinal(start.day)} {sm}"], str(start.year)
    if start.year == end.year and start.month == end.month:
        return [f"DU {_ordinal(start.day)} AU {_ordinal(end.day)} {em}"], str(end.year)
    if start.year == end.year:
        return [f"DU {_ordinal(start.day)} {sm}", f"AU {_ordinal(end.day)} {em}"], str(end.year)
    return [f"DU {_ordinal(start.day)} {sm} {start.year}", f"AU {_ordinal(end.day)} {em} {end.year}"], ""


def format_dates(start: date | None, end: date | None) -> str:
    """Dates sur une ligne, en minuscules (e-mail)."""
    if not start and not end:
        return ""
    start = start or end
    end = end or start
    assert start and end
    if start == end:
        return f"{start.day} {_MONTHS[start.month - 1]} {start.year}"
    if start.year == end.year and start.month == end.month:
        return f"{start.day} – {end.day} {_MONTHS[end.month - 1]} {end.year}"
    return f"{start.day} {_MONTHS[start.month - 1]} {start.year} – {end.day} {_MONTHS[end.month - 1]} {end.year}"


def event_venue(event: Any) -> str:
    """Lieu précis (hôpital, salle) si renseigné dans les métadonnées de l'événement."""
    meta = getattr(event, "metadata_json", None) or {}
    for key in ("venue", "lieu", "location", "hospital", "site"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip():
            return " ".join(value.split())
    return ""


def split_person(full_name: str, first_name: str | None = None, last_name: str | None = None) -> tuple[str, str]:
    """(NOM, prénom) : champs dédiés s'ils existent, sinon déduit du nom complet (dernier mot = nom)."""
    last, first = (last_name or "").strip(), (first_name or "").strip()
    if last or first:
        return last.upper(), first
    parts = (full_name or "").split()
    if len(parts) <= 1:
        return (full_name or "").upper(), ""
    return parts[-1].upper(), " ".join(parts[:-1])


# ---------------------------------------------------------------------------
# Polices
# ---------------------------------------------------------------------------

_VF = ASSETS / "UbuntuSans-VF.ttf"


@lru_cache(maxsize=256)
def font(size: int, narrow: bool = False, weight: int = 800) -> ImageFont.FreeTypeFont:
    """Ubuntu Sans variable : ``narrow`` = chasse condensée (titres), sinon chasse normale."""
    size = max(1, int(size))
    try:
        f = ImageFont.truetype(str(_VF), size)
        f.set_variation_by_axes([75 if narrow else 100, weight])
        return f
    except Exception:
        name = "DejaVuSans-Bold.ttf" if weight >= 600 else "DejaVuSans.ttf"
        return ImageFont.truetype(str(ASSETS / name), size)


def text_width(text: str, size: float, narrow: bool = False, weight: int = 800, spacing: float = 0.0) -> float:
    """Largeur du texte (même unité que ``size``), espacement de lettres inclus."""
    ref = 200
    f = font(ref, narrow, weight)
    return f.getlength(text) * size / ref + spacing * max(0, len(text) - 1)


def wrap_words(text: str, size: float, max_width: float, narrow=False, weight=800, spacing=0.0) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in text.split():
        trial = f"{current} {word}".strip()
        if not current or text_width(trial, size, narrow, weight, spacing) <= max_width:
            current = trial
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def fit_text(
    text: str, sizes: list[float], max_width: float, max_lines: int, narrow=False, weight=800, spacing=0.0
) -> tuple[float, list[str]]:
    """Plus grande taille de ``sizes`` (décroissantes) qui tient en ``max_lines`` lignes ; sinon tronque avec « … »."""
    for size in sizes:
        lines = wrap_words(text, size, max_width, narrow, weight, spacing)
        if len(lines) <= max_lines and all(text_width(x, size, narrow, weight, spacing) <= max_width for x in lines):
            return size, lines
    size = sizes[-1]
    lines = wrap_words(text, size, max_width, narrow, weight, spacing)[:max_lines]
    if lines:
        last = lines[-1]
        while last and text_width(last + "…", size, narrow, weight, spacing) > max_width:
            last = last[:-1]
        if len(wrap_words(text, size, max_width, narrow, weight, spacing)) > max_lines or text_width(lines[-1], size, narrow, weight, spacing) > max_width:
            lines[-1] = last.rstrip() + "…"
    return size, lines


# ---------------------------------------------------------------------------
# QR code
# ---------------------------------------------------------------------------


def qr_png(code: str, px: int = 400) -> bytes:
    """QR code du badge (valeur = numéro du badge) en bleu marine AO sur fond blanc, avec zone de silence."""
    import segno

    buf = io.BytesIO()
    # micro=False : sans cela segno choisit un Micro QR (M4) pour un code court, illisible par les scanners courants.
    segno.make(code or "-", error="q", micro=False).save(buf, kind="png", scale=10, border=4, dark=NAVY, light=(255, 255, 255))
    img = Image.open(io.BytesIO(buf.getvalue())).convert("RGB").resize((px, px), Image.NEAREST)
    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


# ---------------------------------------------------------------------------
# Fond (formes organiques)
# ---------------------------------------------------------------------------

# Formes de la maquette (591 x 1004) : (cx, cy, rx, ry, rotation)
_BLOBS = [
    (60, 358, 20, 30, -10), (8, 415, 22, 22, 15), (72, 482, 17, 20, 0), (16, 535, 24, 20, 10),
    (88, 578, 19, 15, 20), (26, 630, 26, 30, 30), (112, 660, 18, 27, -10),
]


def _organic(draw_img: Image.Image, cx: float, cy: float, rx: float, ry: float, rot: float, seed: int, fill) -> None:
    rnd = random.Random(seed)
    n = 28
    phases = [rnd.uniform(0, math.tau) for _ in range(3)]
    pts = []
    for i in range(n):
        a = math.tau * i / n
        wobble = 1 + 0.10 * math.sin(2 * a + phases[0]) + 0.06 * math.sin(3 * a + phases[1]) + 0.04 * math.sin(5 * a + phases[2])
        x, y = rx * wobble * math.cos(a), ry * wobble * math.sin(a)
        r = math.radians(rot)
        pts.append((cx + x * math.cos(r) - y * math.sin(r), cy + x * math.sin(r) + y * math.cos(r)))
    ImageDraw.Draw(draw_img).polygon(pts, fill=fill)


def render_background(width: int, height: int) -> Image.Image:
    """Fond du badge : beige clair en bas, sable en haut (découpe en diagonale douce) et galets abstraits."""
    k = 2  # sur-échantillonnage (bords lisses)
    W, H = width * k, height * k
    img = Image.new("RGB", (W, H), CREAM)
    d = ImageDraw.Draw(img)
    # bord de la zone sable : de 52 % (gauche) à 45,5 % (droite), arrondi par une courbe douce
    pts = [(0, 0), (W, 0)]
    steps = 40
    for i in range(steps + 1):
        t = i / steps
        x = W * (1 - t)
        y = H * (0.455 + 0.065 * t - 0.012 * math.sin(math.pi * t))
        pts.append((x, y))
    d.polygon(pts, fill=SAND)
    sx = W / 591
    for i, (cx, cy, rx, ry, rot) in enumerate(_BLOBS):
        _organic(img, cx * sx, cy / 1004 * H, rx * sx, ry * sx, rot, i + 7, STONE)
    return img.resize((width, height), Image.LANCZOS)


# ---------------------------------------------------------------------------
# Rendu PNG
# ---------------------------------------------------------------------------


def _spaced(d: ImageDraw.ImageDraw, cx: float, top: float, text: str, size: int, fill, spacing: int, narrow=False, weight=800) -> None:
    """Texte centré en x avec espacement de lettres ; ``top`` = haut de la boîte du texte."""
    f = font(size, narrow, weight)
    ascent = f.getmetrics()[0]
    x = cx - text_width(text, size, narrow, weight, spacing) / 2
    for c in text:
        d.text((x, top + ascent), c, font=f, fill=fill, anchor="ls")
        x += f.getlength(c) + spacing


def render_badge_png(
    *,
    badge_code: str,
    full_name: str,
    role: str | None,
    institution: str | None,
    event_title: str,
    start_date: date | None,
    end_date: date | None,
    city: str | None,
    country: str | None,
    first_name: str | None = None,
    last_name: str | None = None,
    venue: str | None = None,
) -> bytes:
    W, H = WIDTH, HEIGHT
    img = render_background(W, H)
    d = ImageDraw.Draw(img)
    side = 64
    cx = W / 2
    inner = W - 2 * side
    style = role_style(role)

    # --- haut : logo, titre, ville -------------------------------------------------
    logo = Image.open(LOGO_FILE).convert("RGBA")
    lw = 230
    logo = logo.resize((lw, int(logo.height * lw / logo.width)), Image.LANCZOS)
    img.paste(logo, ((W - lw) // 2, 44), logo)

    title = badge_title(event_title, city, country)
    kind, rest = split_title(title)
    y = 44 + logo.height + 30
    where = ", ".join(p for p in [city, country] if p).upper()
    zone_bottom = int(H * ROW_TOP) - (62 if where else 14)
    if kind:  # mot-clé du type (« COURS ») : petit repère au-dessus du titre, pas plus grand que lui
        ksize = 36
        _spaced(d, cx, y, kind.upper(), ksize, GREEN_DARK, 12, weight=700)
        y += int(ksize * 1.5)
    avail = max(120, zone_bottom - y)
    for sizes, lines_max in (([100, 92, 84, 76, 68, 62, 56], 3), ([52, 48, 44, 40, 36, 32, 28], 4)):
        size, lines = fit_text((rest or title).upper(), sizes, inner, lines_max, narrow=True)
        if len(lines) * size * 1.08 <= avail:
            break
    y += min(70, max(0, int((avail - len(lines) * size * 1.08) / 2)))  # titre court : centré dans la zone haute
    for line in lines:
        d.text((cx, y), line, font=font(int(size), True), fill=TITLE, anchor="mt")
        y += int(size * 1.08)
    if where:
        wsz, wl = fit_text(where, [34, 30, 26, 22], inner, 1, weight=700, spacing=7)
        _spaced(d, cx, int(H * ROW_TOP) - 58, wl[0], int(wsz), GREEN_DARK, 7, weight=700)

    # --- bloc des dates (bleu marine, année en vert AO) -------------------------------------
    top = int(H * ROW_TOP)
    block_h = int(H * ROW_DATES)
    bx0, bx1 = int(W * BLOCK_X), int(W * (1 - BLOCK_X))
    d.rectangle((bx0, top, bx1, top + block_h), fill=BLOCK)
    d.rectangle((bx0, top + block_h - 8, bx1, top + block_h), fill=GREEN)
    lines, year = badge_dates(start_date, end_date)
    if lines:
        bw = bx1 - bx0 - 40
        size = 46
        while size > 24 and any(text_width(x, size, weight=600, spacing=4) > bw for x in lines):
            size -= 2
        ysize = int(size * 1.3)
        total = len(lines) * int(size * 1.3) + (int(ysize * 1.25) if year else 0)
        ty = top + (block_h - 8 - total) // 2
        for line in lines:
            _spaced(d, cx, ty, line, size, (255, 255, 255), 4, weight=600)
            ty += int(size * 1.3)
        if year:
            _spaced(d, cx, ty + 2, year, ysize, GREEN, 5, weight=800)

    # --- lieu ----------------------------------------------------------------------------
    y = top + block_h
    venue = (venue or "").strip()
    if venue:
        vsz, vl = fit_text(venue.upper(), [38, 34, 30, 26], inner, 2, weight=800, spacing=4)
        vh = int(H * ROW_VENUE)
        vy = y + (vh - len(vl) * int(vsz * 1.3)) // 2
        for line in vl:
            _spaced(d, cx, vy, line, int(vsz), GREEN_DARK, 4)
            vy += int(vsz * 1.3)
        y += vh

    # --- participant -------------------------------------------------------------------------
    band_top = H - int(H * ROW_BAND)
    qr_h = int(H * ROW_QR)
    qr_top = band_top - qr_h
    last, first = split_person(full_name, first_name, last_name)
    zone = qr_top - y
    lsz, llines = fit_text(last, [92, 82, 72, 64, 56, 48, 42], inner, 2, narrow=True)
    fsz, flines = fit_text(first, [52, 46, 42, 36, 32], inner, 2, weight=600) if first else (0, [])
    inst = " ".join((institution or "").split())
    isz, ilines = fit_text(inst, [30, 27, 24, 21], inner, 2, weight=500) if inst else (0, [])
    total = (
        len(llines) * int(lsz * 1.05)
        + len(flines) * int(fsz * 1.15)
        + (10 if flines else 0)
        + (len(ilines) * int(isz * 1.2) + 8 if ilines else 0)
    )
    ty = y + max(4, (zone - total) // 2)
    for line in llines:
        d.text((cx, ty), line, font=font(int(lsz), True), fill=TITLE, anchor="mt")
        ty += int(lsz * 1.05)
    if flines:
        ty += 10
        for line in flines:
            d.text((cx, ty), line, font=font(int(fsz), False, 600), fill=BLUE_MID, anchor="mt")
            ty += int(fsz * 1.15)
    if ilines:
        ty += 8
        for line in ilines:
            d.text((cx, ty), line, font=font(int(isz), False, 500), fill=MUTED, anchor="mt")
            ty += int(isz * 1.2)

    # --- QR code + numéro du badge (groupe centré) ----------------------------------------------
    if badge_code:
        qs = min(qr_h - 24, 250)
        label = f"N° {badge_code}"
        lsize = 30
        gap = 30
        group_w = qs + gap + text_width(label, lsize, weight=700)
        gx = int((W - group_w) / 2)
        qy = qr_top + (qr_h - qs) // 2
        d.rectangle((gx - 8, qy - 8, gx + qs + 8, qy + qs + 8), fill=(255, 255, 255), outline=(214, 222, 205), width=2)
        img.paste(Image.open(io.BytesIO(qr_png(badge_code, qs))), (gx, qy))
        d.text((gx + qs + gap, qy + qs / 2), label, font=font(lsize, False, 700), fill=TITLE, anchor="lm")

    # --- bandeau du rôle -----------------------------------------------------------------------
    d.rectangle((0, band_top, W, H), fill=style["fill"])
    rsz, rl = fit_text(style["label"], [104, 94, 84, 74, 64, 54], W - 100, 1, weight=700, spacing=10)
    rh = int(rsz * 1.2)
    _spaced(d, cx, band_top + (H - band_top - rh) // 2 + 4, rl[0], int(rsz), style["ink"], 10, weight=700)

    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


def png_to_pdf(png: bytes) -> bytes:
    """PDF à la taille d'une carte CR80 (54 x 85 mm), page = badge, sans marge (impression directe)."""
    img = Image.open(io.BytesIO(png)).convert("RGB")
    dpi = img.width / (54 / 25.4)  # 900 px sur 54 mm
    out = io.BytesIO()
    img.save(out, format="PDF", resolution=dpi, title="Badge AO Alliance", author="AO Alliance - TIP")
    return out.getvalue()
