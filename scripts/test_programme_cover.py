#!/usr/bin/env python3
"""Test de non-régression : page de couverture du programme (02) des séminaires.

Pour chaque modèle Template/Paquet_Sem/*/02_*.docx, génère le programme et vérifie :
  - le logo et les images du modèle sont conservés ;
  - le titre complet de l'événement est présent ;
  - aucun « {{…}} » ne reste sur la couverture (hors bloc enseignants).
"""

from __future__ import annotations

import re
import sys
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "packages" / "tip-common"), str(ROOT / "services" / "docgen")]

from app.services.docgen.template_render import render_package_document  # noqa: E402

TITLE = "Séminaire AO Alliance—Principes du Traitement des Fractures"
CONTEXT = {
    "title": TITLE,
    "title_formatted": TITLE,
    "date_single_formatted": "31 décembre 2026",
    "city": "Yaoundé",
    "country": "Cameroon",
    "responsible_person": "Dominique Nkoa",
    "presentations": [],
}


def _text(docx: bytes) -> str:
    with zipfile.ZipFile(BytesIO(docx)) as zf:
        xml = zf.read("word/document.xml").decode("utf-8")
    return re.sub(r"<[^>]+>", "", xml)


def _media(docx: bytes) -> set[str]:
    with zipfile.ZipFile(BytesIO(docx)) as zf:
        return {n for n in zf.namelist() if n.startswith("word/media/")}


def main() -> int:
    templates = sorted((ROOT / "Template" / "Paquet_Sem").glob("*/02_*.docx"))
    if not templates:
        print("Aucun modèle de programme .docx trouvé")
        return 1
    failures = 0
    for path in templates:
        src = path.read_bytes()
        out = render_package_document(src, suffix=".docx", context=CONTEXT, document_role="programme")
        errors = []
        if _media(src) - _media(out):
            errors.append(f"images perdues : {sorted(_media(src) - _media(out))}")
        text = _text(out)
        if TITLE not in text:
            errors.append("titre complet absent")
        # Le bloc enseignants/responsable (Ens. n, Nom du Res., Pays) est rempli par les présentations.
        left = [m for m in re.findall(r"\{\{[^}]*\}\}", text) if not re.search(r"Ens\.|Res\.|Pays|Responsable", m)]
        if left:
            errors.append(f"placeholders restants : {sorted(set(left))}")
        print(("OK   " if not errors else "FAIL ") + path.parent.name, *errors)
        failures += bool(errors)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
