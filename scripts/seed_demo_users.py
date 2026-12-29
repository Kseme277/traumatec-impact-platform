#!/usr/bin/env python3
"""Utilisateurs de test par rôle + affectations (événements, tâches, paquets du workflow).

Usage (racine du dépôt, stack Docker lancée) :

    python3 scripts/seed_demo_users.py            # simulation
    python3 scripts/seed_demo_users.py --apply    # crée / met à jour (idempotent)
    python3 scripts/seed_demo_users.py --purge    # supprime comptes et données de test

Tout est identifiable : e-mails @demo.tip.local, paquets clonés avec rq_job_id « demo-… ».
Les mots de passe de test sont documentés dans docs/COMPTES_TEST.md.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOMAIN = "demo.tip.local"
COMPOSE = ["docker", "compose"]

# username, prénom, nom, rôles, mot de passe, fonction, organisation
USERS = [
    ("demo.admin", "Alice", "Mballa", ["administrateur"], "Admin#Demo2026", "Directrice des programmes", "AO Alliance"),
    ("demo.support1", "Sandrine", "Tchoumi", ["support_administratif"], "Support#Demo1", "Assistante administrative", "AO Alliance"),
    ("demo.support2", "Roland", "Essomba", ["support_administratif"], "Support#Demo2", "Assistant logistique", "AO Alliance"),
    ("demo.controle1", "Estelle", "Fouda", ["controle_procedure"], "Controle#Demo1", "Contrôleuse de procédure", "AO Alliance"),
    ("demo.controle2", "Blaise", "Kamga", ["controle_procedure"], "Controle#Demo2", "Contrôleur de procédure", "AO Alliance"),
    ("demo.validateur1", "Carine", "Ngono", ["validateur"], "Valide#Demo1", "Validatrice finale", "AO Alliance"),
    ("demo.validateur2", "Hervé", "Atangana", ["validateur"], "Valide#Demo2", "Validateur final", "AO Alliance"),
    ("demo.controle.valid", "Mireille", "Biyong", ["controle_procedure", "validateur"], "Double#Demo1",
     "Contrôle + validation", "AO Alliance"),
]

# (statut workflow, index support, index contrôle (None), index validateur (None), échéance en jours)
PHONES = {
    "demo.admin": "+237 6 70 11 22 01", "demo.support1": "+237 6 71 22 33 02", "demo.support2": "+237 6 72 33 44 03",
    "demo.controle1": "+237 6 73 44 55 04", "demo.controle2": "+237 6 74 55 66 05",
    "demo.validateur1": "+237 6 75 66 77 06", "demo.validateur2": "+237 6 76 77 88 07",
    "demo.controle.valid": "+237 6 77 88 99 08",
}
CITIES = {"demo.admin": "Yaoundé", "demo.support1": "Douala", "demo.support2": "Yaoundé", "demo.controle1": "Douala",
          "demo.controle2": "Bafoussam", "demo.validateur1": "Yaoundé", "demo.validateur2": "Buea",
          "demo.controle.valid": "Douala"}

JOBS = [
    ("generated", 0, None, None, 5),
    ("generated", 1, None, None, 4),
    ("submitted", 0, None, None, 3),
    ("submitted", 1, None, None, -2),
    ("under_procedure_review", 0, 0, None, 2),
    ("under_procedure_review", 1, 1, None, -1),
    ("procedure_rejected", 0, 0, None, 6),
    ("under_final_validation", 1, 0, 0, 3),
    ("under_final_validation", 0, 1, 1, -3),
    ("validator_rejected", 1, 1, 0, 6),
    ("approved", 0, 0, 0, 5),
]


def psql(sql: str, *, rows: bool = False):
    cmd = [*COMPOSE, "exec", "-T", "postgres", "psql", "-U", "tip", "-d", "tip", "-v", "ON_ERROR_STOP=1", "-q"]
    if rows:
        cmd += ["-At", "-F", "|"]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, cwd=ROOT)
    if proc.returncode != 0:
        raise RuntimeError(f"psql a échoué : {proc.stderr.strip()[:800]}")
    return [line.split("|") for line in proc.stdout.splitlines() if line.strip()] if rows else proc.stdout


def hash_password(password: str) -> str:
    code = "import sys;from app.services.passwords import hash_password;print(hash_password(sys.argv[1]))"
    proc = subprocess.run([*COMPOSE, "exec", "-T", "identity", "python", "-c", code, password],
                          capture_output=True, text=True, cwd=ROOT)
    if proc.returncode != 0:
        raise RuntimeError(f"Hachage impossible : {proc.stderr.strip()[:400]}")
    return proc.stdout.strip()


def q(v: str) -> str:
    return "'" + v.replace("'", "''") + "'"


def purge() -> None:
    psql(f"""
    DELETE FROM docgen.generation_jobs WHERE rq_job_id LIKE 'demo-%';
    UPDATE events.events SET organizer_responsible_user_id = NULL
      WHERE organizer_responsible_user_id IN (SELECT id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}');
    UPDATE events.event_tasks SET assignee_user_id = NULL, assignee_name = NULL
      WHERE assignee_user_id IN (SELECT id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}');
    DELETE FROM identity.notifications WHERE user_id IN (SELECT id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}');
    UPDATE docgen.generation_jobs SET requested_by_id = 1 WHERE requested_by_id IN
      (SELECT id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}');
    DELETE FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}';
    """)
    print("Comptes et données de test supprimés.")


def apply() -> None:
    # 1) Comptes
    for username, first, last, roles, pwd, job, org in USERS:
        email = f"{username}@{DOMAIN}"
        psql(f"""
        INSERT INTO identity.utilisateurs (username, email, nom, prenom, phone, job_title, organisation, role, est_actif,
                                           password_hash, activation_date)
        VALUES ({q(username)}, {q(email)}, {q(last)}, {q(first)}, {q(PHONES[username])}, {q(job)}, {q(org + ' — ' + CITIES[username])}, {q(roles[0])}, TRUE,
                {q(hash_password(pwd))}, now())
        ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username, nom = EXCLUDED.nom, prenom = EXCLUDED.prenom,
            phone = EXCLUDED.phone, job_title = EXCLUDED.job_title, organisation = EXCLUDED.organisation, role = EXCLUDED.role,
            est_actif = TRUE, password_hash = EXCLUDED.password_hash;
        DELETE FROM identity.user_roles WHERE user_id = (SELECT id FROM identity.utilisateurs WHERE email = {q(email)});
        """ + "".join(
            f"INSERT INTO identity.user_roles (user_id, role) SELECT id, {q(r)} FROM identity.utilisateurs "
            f"WHERE email = {q(email)};\n" for r in roles))
        print(f"  compte {username:<20} {'+'.join(roles)}")

    ids = {r[0]: int(r[1]) for r in psql(
        f"SELECT username, id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}'", rows=True)}
    names = {r[0]: f"{r[1]} {r[2]}" for r in psql(
        f"SELECT username, prenom, nom FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}'", rows=True)}
    support = [ids["demo.support1"], ids["demo.support2"]]
    controle = [ids["demo.controle1"], ids["demo.controle2"]]
    valid = [ids["demo.validateur1"], ids["demo.validateur2"]]
    by_id = {v: names[k] for k, v in ids.items()}

    # 2) Affectation des événements (responsable organisateur) : à venir -> support, passés -> admin
    events = psql("SELECT id, start_date >= current_date FROM events.events WHERE project_number IN "
                  "(SELECT project_number FROM events.events e WHERE EXISTS "
                  "(SELECT 1 FROM events.participants p WHERE p.event_id = e.id)) ORDER BY start_date, project_number",
                  rows=True)
    for i, (eid, upcoming) in enumerate(events):
        uid = support[i % 2] if upcoming == "t" else ids["demo.admin"]
        psql(f"UPDATE events.events SET organizer_responsible_user_id = {uid} WHERE id = '{eid}' "
             f"AND (organizer_responsible_user_id IS NULL OR organizer_responsible_user_id IN "
             f"(SELECT id FROM identity.utilisateurs WHERE email LIKE '%@{DOMAIN}'));")
    print(f"  {len(events)} événements affectés")

    # 3) Tâches Kanban : réparties entre les utilisateurs de test (selon l'étape)
    tasks = psql("SELECT t.id, t.title FROM events.event_tasks t JOIN events.events e ON e.id = t.event_id "
                 "WHERE t.assignee_user_id IS NULL ORDER BY e.start_date, t.position", rows=True)
    for i, (tid, title) in enumerate(tasks):
        low = title.lower()
        if "relecture" in low or "contrôle" in low:
            uid = controle[i % 2]
        elif "valid" in low:
            uid = valid[i % 2]
        elif i % 5 == 0:
            uid = ids["demo.admin"]
        else:
            uid = support[i % 2]
        psql(f"UPDATE events.event_tasks SET assignee_user_id = {uid}, assignee_name = {q(by_id[uid])} "
             f"WHERE id = '{tid}';")
    print(f"  {len(tasks)} tâches assignées")

    # 4) Paquets à tous les stades du workflow : un par événement (les stats ne comptent que le dernier
    #    paquet de chaque événement). Clones des paquets existants, marqués rq_job_id « demo-… ».
    psql("DELETE FROM docgen.generation_jobs WHERE rq_job_id LIKE 'demo-%';")
    base = psql("SELECT id, event_id FROM docgen.generation_jobs ORDER BY created_at", rows=True)
    if not base:
        print("  (aucun paquet de base à cloner : générez d'abord un paquet)")
        return
    own = {eid: jid for jid, eid in base}
    for n, ((eid, _), (status, si, ci, vi, due)) in enumerate(zip(events, JOBS)):
        src = own.get(eid, base[n % len(base)][0])
        reviewer = controle[ci] if ci is not None else None
        validator = valid[vi] if vi is not None else None
        job_id = psql(f"""
        INSERT INTO docgen.generation_jobs
          (event_id, requested_by_id, status, rq_job_id, zip_path, zip_filename, certificate_count,
           template_versions_json, started_at, completed_at, logs_json, workflow_status,
           assigned_reviewer_id, assigned_validator_id, phase_started_at, phase_due_at, created_at)
        SELECT {q(eid)}::uuid, {support[si]}, 'completed', 'demo-{n}', zip_path, zip_filename, certificate_count,
               template_versions_json, started_at, now() - interval '{n} minutes', logs_json, {q(status)},
               {reviewer if reviewer else 'NULL'}, {validator if validator else 'NULL'},
               now() - interval '{max(1, 6 - due)} days', now() + interval '{due} days',
               now() - interval '{n} minutes'
        FROM docgen.generation_jobs WHERE id = '{src}' RETURNING id;
        """, rows=True)
        jid = job_id[0][0]
        steps = [("submit", support[si], by_id[support[si]], "submitted")] if status != "generated" else []
        if reviewer:
            steps.append(("assign_reviewer", reviewer, by_id[reviewer], "under_procedure_review"))
        if status == "procedure_rejected":
            steps.append(("reject", reviewer, by_id[reviewer], "procedure_rejected"))
        if validator:
            steps.append(("complete", reviewer, by_id[reviewer], "procedure_approved"))
        if status == "validator_rejected":
            steps.append(("reject", validator, by_id[validator], "validator_rejected"))
        if status == "approved":
            steps.append(("validator_approve", validator, by_id[validator], "approved"))
        for action, actor, actor_name, step in steps:
            psql(f"INSERT INTO docgen.package_workflow_steps (generation_job_id, step, action, actor_id, actor_name) "
                 f"VALUES ('{jid}', {q(step)}, {q(action)}, {actor}, {q(actor_name)});")
    print(f"  {min(len(JOBS), len(events))} paquets de workflow créés (un par événement)")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--purge", action="store_true")
    args = ap.parse_args()
    if args.purge:
        purge()
    elif args.apply:
        apply()
        print("OK — identifiants dans docs/COMPTES_TEST.md")
    else:
        print("Simulation : %d comptes, %d paquets de workflow. Relancer avec --apply." % (len(USERS), len(JOBS)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
