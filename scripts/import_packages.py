#!/usr/bin/env python3
"""Importe les VRAIS paquets du dossier Packages/ dans le catalogue (idempotent).

    python3 scripts/import_packages.py            # importe les paquets nouveaux ou modifiés
    python3 scripts/import_packages.py --force    # réimporte tout (nouvelle version)
    python3 scripts/import_packages.py FET OP_C   # limite à certains types

Chaque sous-dossier de Packages/ est zippé dans package-zips/<TYPE>.zip puis envoyé à
POST /api/v1/packages/upload (admin). L'empreinte SHA-256 du contenu est stockée dans les notes du
bundle : un paquet inchangé n'est pas réimporté. Identifiants admin lus dans .env (jamais affichés).
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_demo import API_CATALOG, admin_token, flush_caches, http, log  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PACKAGES = ROOT / "Packages"
OUT = ROOT / "package-zips"
TAG = "Packages/ sha256:"


def package_files(folder: Path) -> list[Path]:
    return sorted((p for p in folder.iterdir() if p.is_file() and not p.name.startswith(("~$", "."))),
                  key=lambda p: p.name)


def build_zip(folder: Path) -> tuple[Path, str]:
    digest = hashlib.sha256()
    OUT.mkdir(exist_ok=True)
    zip_path = OUT / f"{folder.name}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in package_files(folder):
            digest.update(path.name.encode() + b"\0" + path.read_bytes())
            zf.write(path, arcname=path.name)
    return zip_path, digest.hexdigest()[:16]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("types", nargs="*", help="codes de paquet (défaut : tous les dossiers de Packages/)")
    ap.add_argument("--force", action="store_true", help="réimporte même si le contenu est identique")
    args = ap.parse_args()

    token, _ = admin_token()
    auth = dict(token=token)
    st, bundles = http("GET", f"{API_CATALOG}/api/v1/packages/bundles", **auth)
    if st != 200:
        log(f"Liste des bundles impossible (HTTP {st})")
        return 1
    known = {(b["package_type"], (b.get("notes") or "")) for b in bundles if b["is_active"]}

    wanted = {t.upper() for t in args.types}
    folders = [f for f in sorted(PACKAGES.iterdir()) if f.is_dir() and not f.name.startswith(".")
               and (not wanted or f.name.upper() in wanted) and package_files(f)]
    errors = 0
    for folder in folders:
        ptype = folder.name.upper()
        zip_path, sha = build_zip(folder)
        notes = f"{TAG}{sha}"
        if not args.force and (ptype, notes) in known:
            log(f"  {ptype}: déjà importé et actif (inchangé)")
            continue
        st, data = http("POST", f"{API_CATALOG}/api/v1/packages/upload",
                        form=dict(package_type=ptype, notes=notes, activate="true", use_ai="false"),
                        file=("file", zip_path.name, zip_path.read_bytes()), timeout=300, **auth)
        if st != 202:
            log(f"  {ptype}: ERREUR upload HTTP {st} {data}")
            errors += 1
            continue
        final = None
        for _ in range(300):
            time.sleep(1)
            s2, prog = http("GET", f"{API_CATALOG}/api/v1/packages/import-jobs/{data['job_id']}")
            if s2 == 200 and prog.get("status") in ("completed", "done", "failed", "error"):
                final = prog
                break
        if not final or final.get("status") not in ("completed", "done"):
            log(f"  {ptype}: ERREUR import {final or 'timeout'}")
            errors += 1
            continue
        log(f"  {ptype}: importé ({len(package_files(folder))} fichiers)")
    flush_caches()
    log("Terminé" + (f" avec {errors} erreur(s)" if errors else " sans erreur"))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
