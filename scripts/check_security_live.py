#!/usr/bin/env python3
"""Vérifications de sécurité sur une plateforme EN COURS D'EXÉCUTION (comptes de démonstration de docs/COMPTES_TEST.md).

    python scripts/check_security_live.py            # services sur localhost (8001-8004)
    BASE_HOST=192.168.0.114 python scripts/check_security_live.py

Contrôle : authentification obligatoire, révocation des sessions à la déconnexion, périmètre du support, rôles,
clés d'API, limitation de débit, absence d'accès sans jeton aux suivis d'import. Aucune donnée n'est modifiée durablement.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request

HOST = os.environ.get("BASE_HOST", "127.0.0.1")
ID, EV, CAT, DOC = (f"http://{HOST}:{p}" for p in (8001, 8002, 8003, 8004))
FAILURES: list[str] = []


def call(method: str, url: str, token: str | None = None, body: dict | None = None, headers: dict | None = None) -> tuple[int, object]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            return exc.code, json.loads(raw)
        except Exception:  # noqa: BLE001
            return exc.code, raw[:80]


def check(label: str, ok: bool, detail: str = "") -> None:
    print(("OK    " if ok else "ÉCHEC ") + label + (f"  [{detail}]" if detail and not ok else ""))
    if not ok:
        FAILURES.append(label)


def login(user: str, password: str) -> str:
    status, data = call("POST", f"{ID}/api/auth/login", body={"identifier": user, "password": password})
    assert status == 200 and isinstance(data, dict), f"connexion {user} impossible ({status})"
    return data["access_token"]


def main() -> int:
    admin = login("demo.admin", "Admin#Demo2026")
    support = login("demo.support1", "Support#Demo1")
    controle1 = login("demo.controle1", "Controle#Demo1")

    # 1. Authentification obligatoire
    for label, url in [
        ("événements sans jeton", f"{EV}/api/v1/events/"),
        ("participants sans jeton", f"{EV}/api/v1/participants/search"),
        ("clés d'API sans jeton", f"{EV}/api/v1/api-keys"),
        ("suivi d'import (événements) sans jeton", f"{EV}/api/v1/imports/annual-plan/jobs/00000000-0000-0000-0000-000000000000"),
        ("suivi d'import (catalogue) sans jeton", f"{CAT}/api/v1/packages/import-jobs/00000000-0000-0000-0000-000000000000"),
        ("file de workflow sans jeton", f"{DOC}/api/v1/workflow/queue?role=controle"),
    ]:
        status, _ = call("GET", url)
        check(f"401 : {label}", status in (401, 403), str(status))
    status, _ = call("GET", f"{EV}/api/v1/events/", token="abc.def.ghi")
    check("401 : jeton falsifié", status == 401, str(status))

    # 2. Rôles
    status, _ = call("GET", f"{EV}/api/v1/api-keys", token=support)
    check("403 : le support ne liste pas les clés d'API", status == 403, str(status))
    status, _ = call("POST", f"{EV}/api/v1/events/", token=support, body={"title": "x", "start_date": "2027-01-01"})
    check("403 : le support ne crée pas d'événement", status == 403, str(status))
    status, _ = call("GET", f"{DOC}/api/v1/workflow/queue?role=validateur&queue_scope=pending", token=controle1)
    check("403 : un contrôleur ne lit pas la file du validateur", status == 403, str(status))

    # 3. Périmètre du support
    _, total_admin = call("GET", f"{EV}/api/v1/participants/search?page_size=1", token=admin)
    _, total_support = call("GET", f"{EV}/api/v1/participants/search?page_size=1", token=support)
    check("le support voit moins de participants que l'administrateur", total_support["total"] < total_admin["total"], f"{total_support['total']} / {total_admin['total']}")
    _, events_admin = call("GET", f"{EV}/api/v1/events/", token=admin)
    _, events_support = call("GET", f"{EV}/api/v1/events/", token=support)
    other = next((e for e in events_admin["items"] if e["id"] not in {x["id"] for x in events_support["items"]}), None)
    if other:
        status, _ = call("GET", f"{EV}/api/v1/events/{other['id']}/attendance/roster", token=support)
        check("403 : liste d'un événement d'un autre responsable", status == 403, str(status))
        status, _ = call("GET", f"{DOC}/api/v1/certificates/events/{other['id']}/issued", token=support)
        check("403 : certificats d'un événement d'un autre responsable", status == 403, str(status))

    # 4. Clés d'API : refus sans clé / mauvaise clé
    body = {"event_id": "00000000-0000-0000-0000-000000000000", "provider": "moodle", "email": "x@y.zz", "status": "completed"}
    status, _ = call("POST", f"{EV}/api/v1/integrations/inbound/participation", body=body)
    check("401 : entrée externe sans clé", status == 401, str(status))
    status, _ = call("POST", f"{EV}/api/v1/integrations/inbound/participation", body=body, headers={"X-API-Key": "tip_live_invalide"})
    check("401 : entrée externe avec une mauvaise clé", status == 401, str(status))

    # 5. Révocation de session à la déconnexion (tous les services)
    token = login("demo.support2", "Support#Demo2")
    s1, _ = call("GET", f"{EV}/api/v1/events/", token=token)
    call("POST", f"{ID}/api/auth/logout", token=token)
    s2, _ = call("GET", f"{EV}/api/v1/events/", token=token)
    s3, _ = call("GET", f"{DOC}/api/v1/workflow/queue?role=support", token=token)
    check("la déconnexion révoque le jeton (events, docgen)", s1 == 200 and s2 == 401 and s3 == 401, f"{s1}/{s2}/{s3}")
    time.sleep(1.1)
    token2 = login("demo.support2", "Support#Demo2")
    status, _ = call("GET", f"{EV}/api/v1/events/", token=token2)
    check("une nouvelle connexion fonctionne après la déconnexion", status == 200, str(status))

    # 6. Mot de passe : règles
    status, data = call("POST", f"{ID}/api/auth/change-password", token=token2, body={"current_password": "Support#Demo2", "new_password": "court1A!"})
    check("400 : mot de passe trop court refusé", status == 400, str(status))
    status, data = call("POST", f"{ID}/api/auth/change-password", token=token2, body={"current_password": "Support#Demo2", "new_password": "aaaaaaaaaaaa1"})
    check("400 : mot de passe répétitif refusé", status == 400, str(status))

    # 7. Limitation de débit (vérification publique de certificat : 30 / min)
    codes = [call("GET", f"{DOC}/api/v1/certificates/verify/ABCDEFGH2345")[0] for _ in range(40)]
    check("429 : la vérification de certificat est limitée", 429 in codes, str(sorted(set(codes))))

    print()
    if FAILURES:
        print(f"{len(FAILURES)} contrôle(s) en échec :", *FAILURES, sep="\n  - ")
        return 1
    print("Tous les contrôles de sécurité sont passés.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
