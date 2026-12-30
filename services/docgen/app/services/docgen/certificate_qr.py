"""QR code de vérification des certificats (segno : Python pur, aucune dépendance lourde)."""

from __future__ import annotations

import re
import secrets
import zipfile
from io import BytesIO

# Alphabet sans caractères ambigus (0/O, 1/I/L).
_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 12
_EMU_PER_MM = 36000
QR_SIZE_MM = 22
MARGIN_MM = 12
PAGE_WIDTH_MM = 297  # modèle A4 paysage


def new_verification_code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(CODE_LENGTH))


def verification_url(base_url: str, code: str) -> str:
    return f"{base_url.rstrip('/')}/verify/{code}"


def qr_png_bytes(url: str) -> bytes:
    import segno

    buf = BytesIO()
    segno.make(url, error="m", micro=False).save(buf, kind="png", scale=8, border=3)
    return buf.getvalue()


def _anchor_run_xml(rel_id: str, drawing_id: int) -> str:
    size = QR_SIZE_MM * _EMU_PER_MM
    return (
        "<w:r>"
        '<w:drawing xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" '
        'behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        f'<wp:positionH relativeFrom="page"><wp:posOffset>{(PAGE_WIDTH_MM - QR_SIZE_MM - MARGIN_MM) * _EMU_PER_MM}</wp:posOffset></wp:positionH>'
        f'<wp:positionV relativeFrom="page"><wp:posOffset>{MARGIN_MM * _EMU_PER_MM}</wp:posOffset></wp:positionV>'
        f'<wp:extent cx="{size}" cy="{size}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>'
        f'<wp:docPr id="{drawing_id}" name="QR verification" descr="QR de vérification du certificat"/>'
        "<wp:cNvGraphicFramePr/>"
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        f'<pic:pic><pic:nvPicPr><pic:cNvPr id="{drawing_id}" name="qr.png"/><pic:cNvPicPr/></pic:nvPicPr>'
        f'<pic:blipFill><a:blip r:embed="{rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{size}" cy="{size}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
        "</a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>"
    )


def add_qr_to_docx(docx_bytes: bytes, png: bytes) -> bytes:
    """Ajoute le QR en image flottante (coin haut-droit de la page, zone libre à droite du logo) sans modifier la mise en page."""
    parts: dict[str, bytes] = {}
    with zipfile.ZipFile(BytesIO(docx_bytes), "r") as zin:
        for item in zin.infolist():
            parts[item.filename] = zin.read(item.filename)

    rels_name = "word/_rels/document.xml.rels"
    rels = parts[rels_name].decode("utf-8")
    existing = [int(n) for n in re.findall(r'Id="rId(\d+)"', rels)]
    rel_id = f"rId{max(existing, default=0) + 100}"
    rels = rels.replace(
        "</Relationships>",
        f'<Relationship Id="{rel_id}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
        'Target="media/tip_qr_verify.png"/></Relationships>',
    )
    parts[rels_name] = rels.encode("utf-8")

    ctypes = parts["[Content_Types].xml"].decode("utf-8")
    if 'Extension="png"' not in ctypes:
        ctypes = ctypes.replace("<Override", '<Default Extension="png" ContentType="image/png"/><Override', 1)
        parts["[Content_Types].xml"] = ctypes.encode("utf-8")

    doc = parts["word/document.xml"].decode("utf-8")
    # Premier paragraphe du corps : l'image flottante reste sur la page 1 du certificat.
    first_p = doc.find("</w:p>")
    if first_p == -1:
        return docx_bytes
    doc = doc[:first_p] + _anchor_run_xml(rel_id, 9001) + doc[first_p:]
    parts["word/document.xml"] = doc.encode("utf-8")
    out = BytesIO()
    with zipfile.ZipFile(BytesIO(docx_bytes), "r") as zin, zipfile.ZipFile(out, "w") as zout:
        for info in zin.infolist():
            zout.writestr(info, parts[info.filename], compress_type=info.compress_type)
        zout.writestr("word/media/tip_qr_verify.png", png, compress_type=zipfile.ZIP_STORED)
    return out.getvalue()
