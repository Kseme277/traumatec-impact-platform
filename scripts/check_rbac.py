#!/usr/bin/env python3
"""Vérifie la matrice rôle x endpoint de la plateforme TIP (stdlib uniquement).

Crée des utilisateurs de test temporaires (un par rôle + un support non responsable)
et un événement temporaire, joue les requêtes, affiche la matrice des statuts HTTP,
signale les écarts avec la matrice attendue puis supprime tout ce qui a été créé.

Prérequis : stack lancée (identity 8001, events 8002, catalog 8003, docgen 8004) et
BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD dans l'environnement ou dans .env.
Les mots de passe ne sont jamais affichés.

Usage : python3 scripts/check_rbac.py [--keep]
Code de sortie : 0 si aucun écart, 1 sinon.
"""

from __future__ import annotations

import json
import os
import secrets
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import date, timedelta
from pathlib import Path

HOST = os.environ.get("TIP_HOST", "http://localhost")
IDENTITY, EVENTS, CATALOG, DOCGEN = (f"{HOST}:{p}" for p in (8001, 8002, 8003, 8004))
ROOT = Path(__file__).resolve().parent.parent

# Colonnes : admin, support (responsable de l'événement), support2 (autre support), controle, validateur
COLS = ["admin", "support", "support2", "controle", "validateur"]
A, D, S = "A", "D", "-"  # A = autorisé, D = 403 attendu, S = non joué (action mutante sur donnée réelle)
ALL = [A, A, A, A, A]
ADMIN_ONLY = [A, D, D, D, D]
STAFF_OPS = [A, A, A, D, D]  # support/admin (support non scopé par événement)
OWN_EVENT_READ = [A, A, D, A, A]  # support limité à ses événements ; contrôle/validateur en lecture
OWN_EVENT_WRITE = [A, A, D, D, D]


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def call(method: str, url: str, token: str | None = None, body=None, timeout: int = 30):
    data = None
    headers = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            status = resp.status
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        status = exc.code
    except Exception:  # noqa: BLE001
        return 0, None
    try:
        return status, json.loads(raw) if raw else None
    except ValueError:
        return status, None


def login(identifier: str, password: str) -> str:
    status, data = call("POST", f"{IDENTITY}/api/auth/login", body={"identifier": identifier, "password": password})
    if status != 200 or not data:
        sys.exit(f"Connexion impossible pour {identifier} (HTTP {status})")
    return data.get("access_token") or data.get("token") or data["session_token"]


def purge_user_sql(uid: int, env: dict[str, str]) -> None:
    """Supprime un utilisateur de test et ses traces (audit, notifications, rôles) via psql dans Docker."""
    uid = int(uid)
    sql = (
        f"DELETE FROM identity.audit_logs WHERE actor_id={uid};"
        f"DELETE FROM identity.notifications WHERE user_id={uid};"
        f"DELETE FROM docgen.certificate_generations WHERE requested_by_id={uid};"
        f"DELETE FROM identity.user_roles WHERE user_id={uid};"
        f"DELETE FROM identity.utilisateurs WHERE id={uid};"
    )
    subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "psql", "-q",
         "-U", env.get("POSTGRES_USER", "postgres"), "-d", env.get("POSTGRES_DB", "tip"), "-c", sql],
        cwd=ROOT, check=False, capture_output=True,
    )


def main() -> int:
    keep = "--keep" in sys.argv
    env = {**load_env(), **os.environ}
    admin_email, admin_pwd = env.get("BOOTSTRAP_ADMIN_EMAIL"), env.get("BOOTSTRAP_ADMIN_PASSWORD")
    if not admin_email or not admin_pwd:
        sys.exit("BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD requis")
    tokens = {"admin": login(admin_email, admin_pwd)}
    admin = tokens["admin"]

    tag = secrets.token_hex(3)
    wanted = {
        "support": "support_administratif",
        "support2": "support_administratif",
        "controle": "controle_procedure",
        "validateur": "validateur",
    }
    user_ids: dict[str, int] = {}
    event_id: str | None = None
    try:
        for col, role in wanted.items():
            email = f"rbac-{col}-{tag}@rbac-test.example.com"
            pwd = secrets.token_urlsafe(18) + "aA1!"
            status, data = call(
                "POST", f"{IDENTITY}/api/admin/users/create", admin,
                {"email": email, "nom": "RBAC", "prenom": col.capitalize(), "roles": [role]},
            )
            if status != 201:
                sys.exit(f"Création de {col} impossible (HTTP {status})")
            user_ids[col] = data["id"]
            invite_token = urllib.parse.parse_qs(urllib.parse.urlparse(data["invitation_url"]).query)["token"][0]
            status, _ = call("POST", f"{IDENTITY}/api/auth/accept-invitation", body={"token": invite_token, "password": pwd})
            if status != 200:
                sys.exit(f"Activation de {col} impossible (HTTP {status})")
            tokens[col] = login(email, pwd)

        today = date.today()
        status, ev = call(
            "POST", f"{EVENTS}/api/v1/events/", admin,
            {
                "project_number": f"RBAC-{tag}", "title": f"RBAC test {tag}", "country": "Cameroun",
                "start_date": today.isoformat(), "end_date": (today + timedelta(days=1)).isoformat(),
                "organizer_responsible_user_id": user_ids["support"],
            },
        )
        if status != 201:
            sys.exit(f"Création de l'événement de test impossible (HTTP {status})")
        event_id = ev["id"]
        ev_url = f"{EVENTS}/api/v1/events/{event_id}"
        rnd = str(uuid.uuid4())

        # Un job de paquet réel (pour les endpoints workflow en lecture)
        _, queue = call("GET", f"{DOCGEN}/api/v1/workflow/queue?role=admin&queue_scope=history&limit=1", admin)
        job = queue[0]["job_id"] if isinstance(queue, list) and queue and "job_id" in queue[0] else None
        job_id = job or rnd

        task = {"title": "Tâche RBAC"}
        pres = {"day": today.isoformat(), "title": "Présentation RBAC"}
        part = {"last_name": "Rbac", "first_name": "Test", "email": f"p-{tag}@rbac-test.example.com"}
        # (libellé, méthode, url, corps, attendu par colonne)
        probes: list[tuple[str, str, str, object, list[str]]] = [
            ("Profil /users/me", "GET", f"{IDENTITY}/api/users/me", None, ALL),
            ("Notifications (liste)", "GET", f"{IDENTITY}/api/v1/notifications", None, ALL),
            ("Annuaire utilisateurs (lecture seule)", "GET", f"{IDENTITY}/api/v1/notifications/directory", None, STAFF_OPS),
            ("Admin : liste utilisateurs", "GET", f"{IDENTITY}/api/admin/users", None, ADMIN_ONLY),
            ("Admin : audit", "GET", f"{IDENTITY}/api/v1/audit/events", None, ADMIN_ONLY),
            ("Admin : types de paquets (custom)", "GET", f"{CATALOG}/api/v1/packages/types/custom", None, ADMIN_ONLY),
            ("Admin : catégories de paquets", "GET", f"{CATALOG}/api/v1/packages/categories", None, ADMIN_ONLY),
            ("Catalogue types de paquets (lecture)", "GET", f"{CATALOG}/api/v1/packages/types", None, ALL),
            ("Templates (lecture)", "GET", f"{CATALOG}/api/v1/templates/", None, ALL),
            ("Templates : analyser champs", "POST", f"{CATALOG}/api/v1/templates/{rnd}/analyze-fields", {}, ADMIN_ONLY),
            ("Événements : liste", "GET", f"{EVENTS}/api/v1/events/", None, ALL),
            ("Événements : stats dashboard", "GET", f"{EVENTS}/api/v1/events/stats", None, ALL),
            ("Événement : fiche", "GET", ev_url, None, OWN_EVENT_READ),
            ("Événement : créer", "POST", f"{EVENTS}/api/v1/events/", {}, STAFF_OPS),
            ("Événement : modifier", "PATCH", ev_url, {}, OWN_EVENT_WRITE),
            ("Événement : clôturer", "POST", f"{ev_url}/close", None, [S, S, D, D, D]),
            ("Événement : supprimer", "DELETE", ev_url, None, [S, D, D, D, D]),
            ("Tâches : lire (Kanban)", "GET", f"{ev_url}/tasks", None, OWN_EVENT_READ),
            ("Tâches : créer", "POST", f"{ev_url}/tasks", task, OWN_EVENT_WRITE),
            ("Tâches : modifier", "PATCH", f"{ev_url}/tasks/{rnd}", {}, OWN_EVENT_WRITE),
            ("Tâches : supprimer", "DELETE", f"{ev_url}/tasks/{rnd}", None, OWN_EVENT_WRITE),
            ("Programme : lire", "GET", f"{ev_url}/presentations", None, OWN_EVENT_READ),
            ("Programme : intervenants", "GET", f"{ev_url}/presentations/speakers", None, OWN_EVENT_READ),
            ("Programme : créer", "POST", f"{ev_url}/presentations", pres, OWN_EVENT_WRITE),
            ("Programme : modifier", "PATCH", f"{ev_url}/presentations/{rnd}", {}, OWN_EVENT_WRITE),
            ("Programme : supprimer", "DELETE", f"{ev_url}/presentations/{rnd}", None, OWN_EVENT_WRITE),
            ("Participants : liste événement", "GET", f"{EVENTS}/api/v1/participants/events/{event_id}", None, STAFF_OPS),
            ("Participants : stats événement", "GET", f"{EVENTS}/api/v1/participants/events/{event_id}/stats", None, STAFF_OPS),
            ("Participants : stats globales", "GET", f"{EVENTS}/api/v1/participants/stats", None, STAFF_OPS),
            ("Participants : analytique", "GET", f"{EVENTS}/api/v1/participants/analytics", None, STAFF_OPS),
            ("Participants : analytique options", "GET", f"{EVENTS}/api/v1/participants/analytics/options", None, STAFF_OPS),
            ("Participants : recherche", "GET", f"{EVENTS}/api/v1/participants/search?q=abc", None, STAFF_OPS),
            ("Participants : fiche", "GET", f"{EVENTS}/api/v1/participants/{rnd}", None, STAFF_OPS),
            ("Participants : ajouter", "POST", f"{ev_url}/participants", part, STAFF_OPS),
            ("Participants : import Excel", "POST", f"{EVENTS}/api/v1/participants/events/{event_id}/import", None, STAFF_OPS),
            ("Participants : export", "GET", f"{ev_url}/participants/export", None, STAFF_OPS),
            ("Badges : liste", "GET", f"{ev_url}/badges", None, STAFF_OPS),
            ("Badges : Word", "GET", f"{ev_url}/badges.docx", None, STAFF_OPS),
            ("Présence : liste", "GET", f"{ev_url}/attendance", None, STAFF_OPS),
            ("Présence : scan", "POST", f"{ev_url}/attendance/check-in", {}, STAFF_OPS),
            ("Enseignants (lecture)", "GET", f"{EVENTS}/api/v1/teachers/", None, ALL),
            ("Enseignants : créer", "POST", f"{EVENTS}/api/v1/teachers/", {}, ADMIN_ONLY),
            ("Contacts nationaux : créer", "POST", f"{EVENTS}/api/v1/national-contacts/", {}, ADMIN_ONLY),
            ("Import plan annuel : liste", "GET", f"{EVENTS}/api/v1/imports/", None, ADMIN_ONLY),
            ("Assistant", "POST", f"{EVENTS}/api/v1/assistant/chat", {"message": "bonjour"}, ALL),
            ("Workflow stats : support", "GET", f"{DOCGEN}/api/v1/workflow/stats?role=support", None, STAFF_OPS),
            ("Workflow stats : contrôle", "GET", f"{DOCGEN}/api/v1/workflow/stats?role=controle", None, [A, D, D, A, D]),
            ("Workflow stats : validateur", "GET", f"{DOCGEN}/api/v1/workflow/stats?role=validateur", None, [A, D, D, D, A]),
            ("Workflow stats : admin", "GET", f"{DOCGEN}/api/v1/workflow/stats?role=admin", None, ADMIN_ONLY),
            ("Workflow file : contrôle", "GET", f"{DOCGEN}/api/v1/workflow/queue?role=controle", None, [A, D, D, A, D]),
            ("Workflow file : validateur", "GET", f"{DOCGEN}/api/v1/workflow/queue?role=validateur", None, [A, D, D, D, A]),
            ("Générations récentes", "GET", f"{DOCGEN}/api/v1/generations/recent", None, ALL),
            ("Générer un paquet", "POST", f"{DOCGEN}/api/v1/generations/events/{event_id}", {}, OWN_EVENT_WRITE),
            ("Paquet : état workflow", "GET", f"{DOCGEN}/api/v1/generations/{job_id}/workflow", None, ALL),
            ("Paquet : soumettre", "POST", f"{DOCGEN}/api/v1/generations/{job_id}/submit", {}, [S, S, S, D, D]),
            ("Paquet : assigner contrôleur", "POST", f"{DOCGEN}/api/v1/generations/{job_id}/assign-reviewer", {}, [S, D, D, S, D]),
            ("Paquet : clôturer contrôle", "POST", f"{DOCGEN}/api/v1/generations/{job_id}/procedure/complete", {}, [S, D, D, S, D]),
            ("Paquet : valider (final)", "POST", f"{DOCGEN}/api/v1/generations/{job_id}/validator/approve", {}, [S, D, D, D, S]),
            ("Paquet : brouillon e-mail", "GET", f"{DOCGEN}/api/v1/generations/{job_id}/delivery-draft", None, [A, D, D, D, A]),
            ("Paquet : envoyer e-mail", "POST", f"{DOCGEN}/api/v1/generations/{job_id}/send-delivery", {}, [S, D, D, D, S]),
            ("Certificats : générations", "GET", f"{DOCGEN}/api/v1/certificates/events/{event_id}/generations", None, STAFF_OPS),
            ("Certificats : émis", "GET", f"{DOCGEN}/api/v1/certificates/issued?full_name=abc&event_ids={event_id}", None, STAFF_OPS),
            ("Certificats : générer", "POST", f"{DOCGEN}/api/v1/certificates/events/{event_id}/generate", {}, STAFF_OPS),
            ("Vérification publique (sans jeton)", "GET", f"{DOCGEN}/api/v1/certificates/verify/RBAC-{tag}", None, ALL),
            ("Admin : stockage (GC)", "GET", f"{DOCGEN}/api/v1/generations/admin/storage-gc/analytics", None, ADMIN_ONLY),
        ]

        results: list[tuple[str, list[str], list[str], list[str]]] = []
        mismatches: list[str] = []
        for label, method, url, body, expected in probes:
            codes: list[str] = []
            for col, exp in zip(COLS, expected):
                if exp == S:
                    codes.append("-")
                    continue
                if method == "POST" and url.endswith("/import") and body is None:
                    body = {}
                status, _ = call(method, url, tokens[col], body)
                codes.append(str(status))
                denied = status in (401, 403)
                if (exp == D and not denied) or (exp == A and (denied or status >= 500 or status == 0)):
                    mismatches.append(f"{label} [{col}] : HTTP {status}, attendu {'403' if exp == D else 'accès autorisé'}")
            results.append((label, expected, codes, []))

        # Sans jeton : tout doit être refusé
        for label, url in (("Sans jeton : événements", f"{EVENTS}/api/v1/events/"), ("Sans jeton : utilisateurs", f"{IDENTITY}/api/admin/users")):
            status, _ = call("GET", url)
            if status != 401:
                mismatches.append(f"{label} : HTTP {status}, attendu 401")

        width = max(len(r[0]) for r in results) + 2
        print(f"{'Endpoint'.ljust(width)}" + "".join(c.ljust(12) for c in COLS))
        for label, expected, codes, _ in results:
            cells = ""
            for exp, code in zip(expected, codes):
                mark = "" if exp == S or (exp == D) == (code in ("401", "403")) else " !"
                cells += (code + mark).ljust(12)
            print(label.ljust(width) + cells)
        print("\n(attendu : 2xx/4xx métier = autorisé ; 403 = refusé ; '!' = écart ; '-' = non joué)")
        if mismatches:
            print(f"\n{len(mismatches)} écart(s) :")
            for m in mismatches:
                print(" -", m)
        else:
            print("\nAucun écart.")
        return 1 if mismatches else 0
    finally:
        if not keep:
            if event_id:
                call("DELETE", f"{EVENTS}/api/v1/events/{event_id}", admin)
            for uid in user_ids.values():
                status, _ = call("DELETE", f"{IDENTITY}/api/admin/users/{uid}", admin)
                if status >= 300:  # journal d'audit / notifications liés à la connexion de test
                    purge_user_sql(uid, env)


if __name__ == "__main__":
    sys.exit(main())
