#!/usr/bin/env python3
"""Données de démonstration TIP — cohérentes avec les événements réels importés.

Usage (depuis la racine du dépôt, stack Docker lite lancée) :

    python3 scripts/seed_demo.py                 # simulation (rien n'est écrit)
    python3 scripts/seed_demo.py --apply         # crée / complète les données de démo (idempotent)
    python3 scripts/seed_demo.py --apply --verify  # + contrôle de bout en bout via l'API réelle
    python3 scripts/seed_demo.py --verify        # contrôle seul
    python3 scripts/seed_demo.py --purge         # supprime TOUT ce qui a été créé par la démo

Ce que le script crée (tout est identifiable pour la purge) :
  - participants : e-mails @demo.tip.local + registration_meta {"demo": true}
  - présences (events.attendance) : rattachées aux participants de démo (suppression en cascade)
  - tâches Kanban : titre préfixé « [démo] »
  - enseignants : e-mails @demo.tip.local (events.teachers / event_teachers)
  - catalogue : NON créé (les vrais paquets de Packages/ s'importent via scripts/import_packages.py) ;
    --purge nettoie encore d'anciens éléments de catalogue « [démo] » s'il en reste
  - événements réels : drapeaux d'inscription / thème / ville renseignés ; valeurs d'origine
    sauvegardées dans metadata_json.demo_backup puis restaurées par --purge

Dépendances : bibliothèque standard uniquement (SQL via `docker compose exec postgres psql`,
catalogue et vérifications via les API HTTP). Les identifiants admin sont lus dans .env
(BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD) sans jamais être affichés.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import random
import re
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import uuid
import zipfile
from datetime import date, datetime, time as dtime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_gender import guess_gender  # noqa: E402  (genre plausible à partir du prénom)
DEMO_TAG = "[démo]"
DEMO_DOMAIN = "demo.tip.local"
FRONT_URL = os.getenv("TIP_FRONT_URL", "http://localhost:5173")
API_IDENTITY = os.getenv("TIP_API_IDENTITY", "http://localhost:8001")
API_EVENTS = os.getenv("TIP_API_EVENTS", "http://localhost:8002")
API_CATALOG = os.getenv("TIP_API_CATALOG", "http://localhost:8003")
API_DOCGEN = os.getenv("TIP_API_DOCGEN", "http://localhost:8004")
COMPOSE = os.getenv(
    "TIP_COMPOSE", "docker compose -f docker-compose.yml -f docker-compose.lite.yml"
).split()
BADGE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

# ---------------------------------------------------------------------------
# Plan de démo : événements réels (project_number) et paramètres
# ---------------------------------------------------------------------------
# region : banque de noms ; n : participants ; reg : inscription publique ouverte ;
# fee/cur : frais (si inscription payante) ; theme/city : valeurs à renseigner si absentes ;
# tasks : tâches Kanban par défaut ; teachers : enseignants liés à l'événement.
PLAN = [
    dict(pn="702215", region="cm_en", n=45, sources=(0.60, 0.25, 0.15), rate=(0.93, 0.88, 0.82),
         hospitals="cm_en", note="Cours NonOp Mutengene (clôturé, 3 j)"),
    dict(pn="702256", region="cm_fr", n=18, sources=(0.70, 0.30, 0.0), rate=(0.97, 0.90),
         hospitals="cm_fr", note="FET Douala (clôturé, 2 j)", faculty=True),
    dict(pn="702220", region="mw", n=38, sources=(0.65, 0.25, 0.10), rate=(0.90, 0.84, 0.70),
         hospitals="mw", note="Cours NonOp Blantyre, Malawi (passé, 3 j)"),
    dict(pn="702173", region="et", n=42, sources=(0.55, 0.30, 0.15), rate=(0.95, 0.91, 0.86),
         hospitals="et", note="Cours avancé Addis-Abeba, Éthiopie (passé, 3 j)"),
    dict(pn="702216", region="cm_en", n=52, sources=(0.50, 0.25, 0.25), rate=(0.89, 0.80, 0.66),
         hospitals="cm_en", note="Cours NonOp Mutengene novembre (passé, 3 j)"),
    dict(pn="702280", region="cm_fr", n=28, sources=(0.25, 0.20, 0.55), rate=None,
         hospitals="cm_fr", reg=True, paid=True, fee=10000, cur="XAF", theme="pbo", city="Yaoundé",
         tasks="A", teachers=3, note="Séminaire Traumatologie PBO Cameroun (à venir, inscription PAYANTE)"),
    dict(pn="702208", region="gh", n=22, sources=(0.30, 0.20, 0.50), rate=None,
         hospitals="gh", reg=True, paid=False, cur="GHS", theme="operatory",
         tasks="B", teachers=3, note="Chair Education Training Accra (à venir, inscription gratuite)"),
    dict(pn="702240", region="zw", n=30, sources=(0.30, 0.25, 0.45), rate=None,
         hospitals="zw", reg=True, paid=False, cur="USD",
         tasks="C", teachers=3, note="Cours pédiatrique Bulawayo (à venir, inscription gratuite)"),
    dict(pn="702209", region="gh", n=15, sources=(0.20, 0.20, 0.60), rate=None,
         hospitals="gh", reg=True, paid=False, cur="GHS",
         note="Leadership Program Accra (à venir, inscription gratuite)"),
]
GENERATION_EVENT_PN = "702240"  # événement utilisé pour la génération de contrôle (--verify)
PUBLIC_TEST_EVENT_PN = "702280"

# ---------------------------------------------------------------------------
# Banques de données réalistes
# ---------------------------------------------------------------------------
NAMES = {
    "cm_fr": dict(
        last=["Nkoa", "Mbarga", "Fouda", "Atangana", "Tchoumi", "Ngono", "Essomba", "Kamga", "Ndongo",
              "Biyong", "Mballa", "Tagne", "Njoya", "Fotso", "Ewane", "Ekotto", "Etoga", "Manga",
              "Onana", "Mvondo", "Ebogo", "Nguemo", "Kouam", "Tamo", "Bekolo", "Ossomba", "Nana", "Ayissi"],
        first=["Jean-Pierre", "Marie-Claire", "Paul", "Christelle", "Hervé", "Sandrine", "Roland",
               "Estelle", "Blaise", "Carine", "Arnaud", "Mireille", "Ernest", "Flore", "Gilbert",
               "Josiane", "Serge", "Prisca", "Landry", "Nadège", "Rodrigue", "Annick", "Félix", "Laure"],
        prefix="6", mob=("5", "6", "7", "8", "9"), cc="237", digits=8, group=(2, 2, 2, 2)),
    "cm_en": dict(
        last=["Ayuk", "Tabe", "Ndifor", "Mbah", "Fontem", "Tanyi", "Nkwain", "Achu", "Fon", "Ngwa",
              "Tebid", "Eyong", "Mokube", "Takang", "Ndongmo", "Besong", "Ashu", "Njume", "Mbi", "Enow",
              "Fomum", "Nkeng", "Oben", "Ebai"],
        first=["Emmanuel", "Grace", "Peter", "Blessing", "Collins", "Linda", "Fidelis", "Precious",
               "Ivo", "Beatrice", "Raymond", "Florence", "Elvis", "Doris", "Wilfred", "Mercy", "Larry",
               "Cynthia", "Nelson", "Patience"],
        prefix="6", mob=("5", "7", "7", "8", "9"), cc="237", digits=8, group=(2, 2, 2, 2)),
    "gh": dict(
        last=["Mensah", "Owusu", "Asante", "Boateng", "Osei", "Agyeman", "Adjei", "Quaye", "Tetteh",
              "Ampofo", "Annan", "Darko", "Addo", "Appiah", "Acheampong", "Opoku", "Nartey", "Amoah",
              "Sarpong", "Frimpong"],
        first=["Kwame", "Akosua", "Kofi", "Abena", "Yaw", "Ama", "Kwesi", "Efua", "Nana", "Esi",
               "Kwabena", "Adwoa", "Kojo", "Afia", "Samuel", "Gifty", "Daniel", "Comfort"],
        prefix="", mob=("24", "54", "55", "20", "50", "27"), cc="233", digits=7, group=(3, 4)),
    "mw": dict(
        last=["Banda", "Phiri", "Mwale", "Chirwa", "Kamanga", "Tembo", "Msiska", "Gondwe", "Nyirenda",
              "Mhango", "Chimwala", "Kachingwe", "Mkandawire", "Jere", "Kumwenda", "Zulu", "Mbewe"],
        first=["Chikondi", "Thoko", "Limbani", "Mphatso", "Chisomo", "Tiyamike", "Kondwani", "Chifundo",
               "Yamikani", "Madalitso", "Temwa", "Gift", "Memory", "Patrick", "Esther", "Charles", "Mercy"],
        prefix="", mob=("99", "88", "98", "89"), cc="265", digits=7, group=(3, 4)),
    "et": dict(
        last=["Tesfaye", "Bekele", "Alemu", "Tadesse", "Haile", "Girma", "Abebe", "Wolde", "Mekonnen",
              "Desta", "Kebede", "Assefa", "Negash", "Gebre", "Teklu", "Worku", "Mulugeta", "Demissie"],
        first=["Abebe", "Hana", "Dawit", "Selam", "Yonas", "Meron", "Biruk", "Tigist", "Henok", "Rahel",
               "Samuel", "Bethlehem", "Kidus", "Liya", "Mulu", "Eyob", "Saron", "Natnael"],
        prefix="", mob=("91", "92", "93", "94", "96"), cc="251", digits=7, group=(3, 4)),
    "zw": dict(
        last=["Moyo", "Ncube", "Sibanda", "Dube", "Ndlovu", "Mpofu", "Khumalo", "Nkomo", "Mlilo",
              "Mathe", "Tshuma", "Chigumba", "Mutasa", "Chikwanha", "Zhou", "Gumbo"],
        first=["Thabo", "Nomsa", "Tendai", "Sipho", "Rudo", "Blessing", "Tafadzwa", "Nokuthula",
               "Farai", "Lindiwe", "Tinashe", "Busisiwe", "Takudzwa", "Sibusiso", "Nyasha", "Precious"],
        prefix="", mob=("77", "71", "73", "78"), cc="263", digits=7, group=(3, 4)),
}
HOSPITALS = {
    "cm_fr": ["Hôpital Central de Yaoundé", "Hôpital Laquintinie de Douala", "Hôpital Général de Douala",
              "CHU de Yaoundé", "CNPS Yaoundé", "Hôpital Jamot de Yaoundé", "Hôpital Régional de Bafoussam",
              "Hôpital Régional de Garoua", "Hôpital Gynéco-Obstétrique et Pédiatrique de Douala",
              "Hôpital Régional de Ngaoundéré"],
    "cm_en": ["Mutengene Baptist Hospital", "Hôpital Régional de Buea", "Hôpital Régional de Bamenda",
              "Limbe Regional Hospital", "Hôpital Général de Douala", "Hôpital Laquintinie de Douala",
              "Kumba District Hospital", "Presbyterian Hospital Mbingo"],
    "gh": ["Korle-Bu Teaching Hospital", "Komfo Anokye Teaching Hospital", "Cape Coast Teaching Hospital",
           "Tamale Teaching Hospital", "37 Military Hospital", "Ridge Regional Hospital",
           "Trauma and Specialist Hospital, Winneba", "Effia Nkwanta Regional Hospital"],
    "mw": ["Queen Elizabeth Central Hospital, Blantyre", "Kamuzu Central Hospital, Lilongwe",
           "Zomba Central Hospital", "Mzuzu Central Hospital", "Beit CURE Children's Hospital, Blantyre",
           "Kasungu District Hospital", "Malamulo Adventist Hospital, Thyolo"],
    "et": ["Tikur Anbessa Specialized Hospital", "St. Paul's Hospital Millennium Medical College",
           "CURE Ethiopia Children's Hospital", "Hawassa University Comprehensive Specialized Hospital",
           "University of Gondar Comprehensive Specialized Hospital", "Black Lion Hospital",
           "Bahir Dar Felege Hiwot Hospital"],
    "zw": ["Mpilo Central Hospital, Bulawayo", "United Bulawayo Hospitals", "Parirenyatwa Group of Hospitals",
           "Chitungwiza Central Hospital", "Mater Dei Hospital, Bulawayo", "Gweru Provincial Hospital"],
}
PROFESSIONS = {
    "fr": ["Résident en chirurgie orthopédique", "Infirmier de bloc opératoire", "Médecin généraliste",
           "Infirmier anesthésiste", "Kinésithérapeute", "Technicien orthopédiste-plâtrier",
           "Interne des hôpitaux", "Cadre de santé", "Chirurgien généraliste", "Infirmier diplômé d'État"],
    "en": ["Orthopaedic Resident", "Theatre Nurse", "Medical Officer", "Nurse Anaesthetist", "Physiotherapist",
           "Orthopaedic Technologist", "Medical Intern", "Clinical Officer", "General Surgeon",
           "Registered Nurse"],
}
TEACHER_PROFESSIONS = {
    "fr": ["Chirurgien orthopédiste", "Professeur d'orthopédie-traumatologie", "Chirurgien traumatologue"],
    "en": ["Orthopaedic Surgeon", "Professor of Orthopaedics", "Consultant Trauma Surgeon"],
}
FRENCH_REGIONS = {"cm_fr"}

TASK_SETS = {
    # (titre, jours avant début, statut, responsable)
    "A": [
        ("Signer l'accord / la convention", 45, "done", "Dominique Nkoa"),
        ("Finaliser le programme", 30, "done", "Dominique Nkoa"),
        ("Valider le budget", 30, "done", "Support administratif"),
        ("Réserver la salle et organiser la logistique", 21, "done", "Hôpital hôte"),
        ("Envoyer les invitations et la communication", 21, "doing", "Support administratif"),
        ("Établir la liste des participants", 14, "doing", "Dominique Nkoa"),
        ("Préparer les badges", 7, "todo", "Support administratif"),
        ("Préparer les certificats", 7, "todo", None),
        ("Vérifier le matériel", 2, "todo", "Hôpital hôte"),
        ("Organiser le transport des enseignants", 5, "backlog", None),
        ("Prévoir la couverture photo / communication", 3, "backlog", None),
    ],
    "B": [
        ("Signer l'accord / la convention", 45, "done", "Polly Buehler"),
        ("Finaliser le programme", 30, "done", "Polly Buehler"),
        ("Valider le budget", 30, "doing", "Support administratif"),
        ("Envoyer les invitations et la communication", 21, "doing", "Support administratif"),
        ("Réserver la salle et organiser la logistique", 21, "doing", None),
        ("Établir la liste des participants", 14, "todo", None),
        ("Préparer les badges", 7, "todo", None),
        ("Préparer les certificats", 7, "backlog", None),
        ("Vérifier le matériel", 2, "backlog", None),
    ],
    "C": [
        ("Signer l'accord / la convention", 45, "done", "Isaac Owusu"),
        ("Valider le budget", 30, "done", "Isaac Owusu"),
        ("Finaliser le programme", 30, "doing", "Isaac Owusu"),
        ("Réserver la salle et organiser la logistique", 21, "todo", None),
        ("Envoyer les invitations et la communication", 21, "todo", None),
        ("Établir la liste des participants", 14, "todo", None),
        ("Préparer les badges", 7, "backlog", None),
        ("Préparer les certificats", 7, "backlog", None),
        ("Vérifier le matériel", 2, "backlog", None),
    ],
}

# ---------------------------------------------------------------------------
# Utilitaires : environnement, SQL, HTTP
# ---------------------------------------------------------------------------


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    path = ROOT / ".env"
    if path.exists():
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if line and not line.startswith("#") and "=" in line:
                key, _, value = line.partition("=")
                env[key.strip()] = value.strip().strip("'\"")
    for key in ("BOOTSTRAP_ADMIN_EMAIL", "BOOTSTRAP_ADMIN_PASSWORD"):
        if os.getenv(key):
            env[key] = os.environ[key]
    return env


def sql_lit(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, (date, datetime)):
        return "'" + value.isoformat() + "'"
    if isinstance(value, (dict, list)):
        return sql_lit(json.dumps(value, ensure_ascii=False)) + "::jsonb"
    return "'" + str(value).replace("'", "''") + "'"


def psql(sql: str, *, rows: bool = False) -> list[list[str]] | str:
    cmd = [*COMPOSE, "exec", "-T", "postgres", "psql", "-U", "tip", "-d", "tip",
           "-v", "ON_ERROR_STOP=1", "-q"]
    if rows:
        cmd += ["-At", "-F", "\x1f"]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, cwd=ROOT)
    if proc.returncode != 0:
        raise RuntimeError(f"psql a échoué : {proc.stderr.strip()[:800]}")
    if not rows:
        return proc.stdout
    return [line.split("\x1f") for line in proc.stdout.splitlines() if line.strip()]


def http(method: str, url: str, *, token: str | None = None, body=None, form: dict | None = None,
         file: tuple[str, str, bytes] | None = None, timeout: int = 120):
    headers = {}
    data = None
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if file is not None:
        boundary = "----tipdemo" + uuid.uuid4().hex
        parts = []
        for key, value in (form or {}).items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
        field, filename, content = file
        parts.append(
            (f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
             "Content-Type: application/zip\r\n\r\n").encode() + content + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        data = b"".join(parts)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            ctype = resp.headers.get("Content-Type", "")
            return resp.status, (json.loads(raw) if "json" in ctype and raw else raw)
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            return exc.code, json.loads(raw)
        except Exception:
            return exc.code, raw.decode("utf-8", "replace")[:500]
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Service injoignable ({url}) : {exc.reason}") from exc


def admin_token() -> tuple[str, int]:
    env = load_env()
    ident, pwd = env.get("BOOTSTRAP_ADMIN_EMAIL"), env.get("BOOTSTRAP_ADMIN_PASSWORD")
    if not ident or not pwd:
        raise RuntimeError("BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD absents de .env")
    status, data = http("POST", f"{API_IDENTITY}/api/auth/login", body={"identifier": ident, "password": pwd})
    if status != 200:
        # ne jamais relayer le corps de la réponse (il peut contenir les identifiants envoyés)
        raise RuntimeError(f"Connexion admin refusée (HTTP {status})")
    return data["access_token"], int(data["user"]["id"])


def flush_caches() -> None:
    """Invalide les caches Redis TIP (listes événements, stats, catalogue)."""
    script = "for p in 'tip:events:*' 'tip:analytics:*' 'tip:catalog:*'; do " \
             "redis-cli --scan --pattern \"$p\" | xargs -r redis-cli del >/dev/null; done"
    subprocess.run([*COMPOSE, "exec", "-T", "redis", "sh", "-c", script],
                   capture_output=True, text=True, cwd=ROOT)


def strip_accents(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value) if not unicodedata.combining(c))


# ---------------------------------------------------------------------------
# Génération des participants
# ---------------------------------------------------------------------------


def make_phone(rng: random.Random, spec: dict) -> str:
    """Mobile à 9 chiffres nationaux, formaté avec l'indicatif du pays."""
    head = spec["prefix"] + rng.choice(spec["mob"])
    d = head + "".join(str(rng.randrange(10)) for _ in range(9 - len(head)))
    if spec["cc"] == "237":
        return f"+237 {d[0:3]} {d[3:5]} {d[5:7]} {d[7:9]}"
    return f"+{spec['cc']} {d[0:2]} {d[2:5]} {d[5:9]}"


def build_participants(ev: dict, plan: dict, taken_badges: set[str], rng: random.Random) -> list[dict]:
    spec = NAMES[plan["region"]]
    lang = "fr" if plan["region"] in FRENCH_REGIONS else "en"
    hospitals = HOSPITALS[plan["hospitals"]]
    n = plan["n"]
    n_teachers = max(3, round(n * 0.14)) if not plan.get("faculty") else max(4, round(n * 0.25))
    emails, phones, names = set(), set(), set()
    today = date.today()
    start: date = ev["start_date"]
    people: list[dict] = []
    src_w = plan["sources"]
    paid_event = bool(plan.get("paid"))
    for i in range(n):
        while True:
            last, first = rng.choice(spec["last"]), rng.choice(spec["first"])
            if (last, first) not in names:
                names.add((last, first))
                break
        base = f"{strip_accents(first).lower().replace(' ', '').replace('-', '')}.{strip_accents(last).lower()}"
        email, k = f"{base}@{DEMO_DOMAIN}", 1
        while email in emails:
            k += 1
            email = f"{base}{k}@{DEMO_DOMAIN}"
        emails.add(email)
        while True:
            phone = make_phone(rng, spec)
            norm = re.sub(r"\D", "", phone)
            if norm not in phones:
                phones.add(norm)
                break
        while True:
            badge = "".join(rng.choice(BADGE_ALPHABET) for _ in range(10))
            if badge not in taken_badges:
                taken_badges.add(badge)
                break
        teacher = i < n_teachers
        role = "enseignant" if teacher else "participant"
        source = rng.choices(["import", "manual", "self"], weights=src_w if sum(src_w) else (1, 0, 0))[0]
        if paid_event:
            payment = rng.choices(["paid", "pending"], weights=(0.62, 0.38))[0]
        else:
            payment = "not_required"
        offset = rng.randint(3, 40)
        created = datetime.combine(start - timedelta(days=offset), dtime(rng.randint(7, 17), rng.randint(0, 59)),
                                   tzinfo=timezone.utc)
        if created.date() > today:
            created = datetime.combine(today - timedelta(days=rng.randint(0, 6)),
                                       dtime(rng.randint(7, 17), rng.randint(0, 59)), tzinfo=timezone.utc)
        people.append(dict(
            last=last, first=first, full=f"{last} {first}", email=email, phone=phone, phone_norm=norm,
            hospital=rng.choice(hospitals),
            profession=rng.choice(TEACHER_PROFESSIONS[lang] if teacher else PROFESSIONS[lang]),
            gender=guess_gender(first, last),
            role=role, statut="Enseignant national" if teacher else "Apprenant", badge=badge,
            source=source, payment=payment, created=created, row=i + 1,
        ))
    rng.shuffle(people)
    for idx, p in enumerate(people, start=1):
        p["row"] = idx
    return people


def build_attendance(ev: dict, plan: dict, people: list[dict], rng: random.Random, admin_id: int):
    """Une ligne par (participant, jour) pour les événements passés ou en cours."""
    start, end = ev["start_date"], ev["end_date"] or ev["start_date"]
    today = date.today()
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    days = [d for d in days if d <= today]
    rates = plan.get("rate")
    if not rates or not days:
        return []
    rows = []
    for p in people:
        # 7 % de participants inscrits qui ne viennent jamais
        if rng.random() < 0.07:
            continue
        for di, day in enumerate(days):
            rate = rates[min(di, len(rates) - 1)]
            if p["role"] == "enseignant":
                rate = min(0.99, rate + 0.07)
            if rng.random() > rate:
                continue
            method = rng.choices(["scan", "manual", "auto"], weights=(0.72, 0.23, 0.05))[0]
            at = datetime.combine(day, dtime(7, 30), tzinfo=timezone.utc) + timedelta(minutes=rng.randint(0, 150))
            rows.append(dict(pid=p["id"], day=day, at=at, method=method,
                             by=None if method == "auto" else admin_id))
    return rows


# ---------------------------------------------------------------------------
# Étapes
# ---------------------------------------------------------------------------


def log(msg: str) -> None:
    print(msg, flush=True)


def fetch_events() -> dict[str, dict]:
    pns = ",".join(sql_lit(p["pn"]) for p in PLAN)
    rows = psql(
        "SELECT id, project_number, title, COALESCE(city,''), COALESCE(country,''), start_date, end_date, status, "
        "project_status, COALESCE(preparation_theme,''), participants_expected, participants_real, "
        "registration_open, registration_paid, registration_fee, registration_currency "
        "FROM events.events WHERE project_number IN (" + pns + ") AND start_date >= '2026-01-01' "
        "AND title NOT ILIKE '%CrossYear%' ORDER BY start_date",
        rows=True,
    )
    out: dict[str, dict] = {}
    for r in rows:
        ev = dict(id=r[0], pn=r[1], title=r[2], city=r[3], country=r[4],
                  start_date=date.fromisoformat(r[5]), end_date=date.fromisoformat(r[6]) if r[6] else None,
                  status=r[7], project_status=r[8], theme=r[9],
                  expected=int(r[10]) if r[10] else None, real=int(r[11]) if r[11] else None,
                  reg_open=r[12] == "t", reg_paid=r[13] == "t", reg_fee=r[14], reg_cur=r[15])
        if ev["pn"] in out:
            raise RuntimeError(f"Numéro de projet ambigu : {ev['pn']}")
        out[ev["pn"]] = ev
    missing = [p["pn"] for p in PLAN if p["pn"] not in out]
    if missing:
        raise RuntimeError(f"Événements introuvables en base : {missing}")
    return out


def phase(ev: dict) -> str:
    today = date.today()
    end = ev["end_date"] or ev["start_date"]
    if end < today:
        return "passé"
    if ev["start_date"] <= today:
        return "en cours"
    return "à venir"


def seed_events_participants(apply: bool, admin_id: int) -> dict:
    events = fetch_events()
    existing = {r[0]: int(r[1]) for r in psql(
        "SELECT event_id::text, count(*) FROM events.participants "
        "WHERE registration_meta->>'demo' = 'true' GROUP BY 1", rows=True)}
    foreign = {r[0]: int(r[1]) for r in psql(
        "SELECT event_id::text, count(*) FROM events.participants "
        "WHERE COALESCE(registration_meta->>'demo','') <> 'true' GROUP BY 1", rows=True)}
    taken = {r[0] for r in psql("SELECT badge_code FROM events.participants WHERE badge_code IS NOT NULL", rows=True)}
    summary = dict(events=[], participants=0, attendance=0, skipped=[])
    sql: list[str] = ["BEGIN;"]
    for plan in PLAN:
        ev = events[plan["pn"]]
        rng = random.Random(f"tip-demo-{plan['pn']}")  # déterministe => reproductible
        entry = dict(pn=ev["pn"], id=ev["id"], title=ev["title"], city=ev["city"] or plan.get("city", ""),
                     country=ev["country"], phase=phase(ev), start=str(ev["start_date"]), end=str(ev["end_date"]),
                     reg=bool(plan.get("reg")), paid=bool(plan.get("paid")), note=plan["note"], n=0, att=0)
        if foreign.get(ev["id"]):
            summary["skipped"].append(f"{ev['pn']} : participants réels déjà présents, ignoré")
            continue
        if existing.get(ev["id"]):
            entry["n"], entry["att"] = existing[ev["id"]], -1
            summary["events"].append(entry)
            continue
        people = build_participants(ev, plan, taken, rng)
        for p in people:
            p["id"] = str(uuid.uuid4())
        attendance = build_attendance(ev, plan, people, rng, admin_id)
        entry["n"], entry["att"] = len(people), len(attendance)
        summary["participants"] += len(people)
        summary["attendance"] += len(attendance)
        summary["events"].append(entry)
        if not apply:
            continue
        # --- sauvegarde de l'état d'origine + mise à jour de l'événement
        backup = dict(status=ev["status"], theme=ev["theme"], city=ev["city"], participants_expected=ev["expected"],
                      participants_real=ev["real"], registration_open=ev["reg_open"],
                      registration_paid=ev["reg_paid"], registration_fee=ev["reg_fee"] or None,
                      registration_currency=ev["reg_cur"])
        expected = ev["expected"] or int(math.ceil(len(people) * 1.15 / 5) * 5)
        sets = [f"participants_real = {len(people)}", f"participants_expected = {expected}",
                f"registration_open = {sql_lit(bool(plan.get('reg')))}",
                f"registration_paid = {sql_lit(bool(plan.get('paid')))}",
                f"registration_fee = {sql_lit(plan.get('fee'))}",
                f"registration_currency = {sql_lit(plan.get('cur', ev['reg_cur'] or 'XAF'))}"]
        if plan.get("theme") and not ev["theme"]:
            sets.append(f"preparation_theme = {sql_lit(plan['theme'])}")
        if plan.get("city") and not ev["city"]:
            sets.append(f"city = {sql_lit(plan['city'])}")
        sets.append("metadata_json = COALESCE(metadata_json, '{}'::jsonb) || "
                    + sql_lit({"demo_backup": backup}))
        sql.append(f"UPDATE events.events SET {', '.join(sets)}, updated_at = now() WHERE id = {sql_lit(ev['id'])};")
        # --- participants
        vals = []
        for p in people:
            meta = {"demo": True, "seed": "seed_demo.py"}
            if plan["region"] in ("cm_fr", "cm_en"):
                meta["country"] = "Cameroun"
            vals.append("(" + ", ".join(map(sql_lit, [
                p["id"], ev["id"], p["full"], p["hospital"], p["row"], p["created"], p["first"], p["last"],
                p["email"], p["statut"], p["role"], meta, p["created"],
                f"email:{p['email']}", p["phone"], p["email"], p["phone_norm"], p["profession"], p["badge"],
                p["source"], p["payment"], p["gender"]])) + ")")
        for i in range(0, len(vals), 100):
            sql.append(
                "INSERT INTO events.participants (id, event_id, full_name, hospital, row_number, created_at, "
                "first_name, last_name, email, statut, certificate_role, registration_meta, imported_at, "
                "identity_key, phone, email_normalized, phone_normalized, profession, badge_code, "
                "registration_source, payment_status, gender) VALUES\n" + ",\n".join(vals[i:i + 100]) + ";")
        att = [f"({sql_lit(ev['id'])}, {sql_lit(a['pid'])}, {sql_lit(a['day'])}, {sql_lit(a['at'])}, "
               f"{sql_lit(a['by'])}, {sql_lit(a['method'])})" for a in attendance]
        for i in range(0, len(att), 200):
            sql.append("INSERT INTO events.attendance (event_id, participant_id, day, checked_in_at, checked_in_by, "
                       "method) VALUES\n" + ",\n".join(att[i:i + 200]) + ";")
        # --- enseignants (table events.teachers) liés aux événements à venir
        n_t = plan.get("teachers", 0)
        if n_t:
            teachers = [p for p in people if p["role"] == "enseignant"][:n_t]
            for p in teachers:
                tid = str(uuid.uuid4())
                sql.append(
                    "WITH t AS (INSERT INTO events.teachers (id, last_name, first_name, email, phone) VALUES "
                    f"({sql_lit(tid)}, {sql_lit(p['last'])}, {sql_lit(p['first'])}, "
                    f"{sql_lit(p['email'].replace('@', '+t' + ev['pn'] + '@'))}, {sql_lit(p['phone'])}) RETURNING id) "
                    f"INSERT INTO events.event_teachers (event_id, teacher_id) SELECT {sql_lit(ev['id'])}, id FROM t;")
        # --- tâches Kanban
        if plan.get("tasks"):
            positions: dict[str, int] = {}
            for title, days_before, status, assignee in TASK_SETS[plan["tasks"]]:
                pos = positions.get(status, 0)
                positions[status] = pos + 1
                due = ev["start_date"] - timedelta(days=days_before)
                desc = f"Tâche de démonstration ({DEMO_TAG}) pour {ev['pn']}."
                sql.append(
                    "INSERT INTO events.event_tasks (event_id, title, description, status, position, due_date, "
                    f"assignee_name) VALUES ({sql_lit(ev['id'])}, {sql_lit(DEMO_TAG + ' ' + title)}, "
                    f"{sql_lit(desc)}, {sql_lit(status)}, {pos}, {sql_lit(due)}, {sql_lit(assignee)});")
    sql.append("COMMIT;")
    if apply and len(sql) > 2:
        psql("\n".join(sql))
        flush_caches()
    return summary


def purge_catalog(token: str | None) -> None:
    """Supprime d'éventuels éléments de catalogue « [démo] » (anciennes versions du script)."""
    if token:
        auth = dict(token=token)
        st, bundles = http("GET", f"{API_CATALOG}/api/v1/packages/bundles", **auth)
        demo = [b for b in bundles if (b.get("notes") or "").startswith(DEMO_TAG)] if st == 200 else []
        if demo:
            ids_sql = ",".join(sql_lit(b["id"]) for b in demo)
            # profils qui pointent vers ces bundles, puis désactivation (l'API refuse de supprimer l'actif)
            psql(f"DELETE FROM catalog.event_profiles WHERE active_bundle_id IN ({ids_sql}) "
                 "AND id NOT IN (SELECT event_profile_id FROM events.events WHERE event_profile_id IS NOT NULL);"
                 f"UPDATE catalog.package_bundles SET is_active = false WHERE id IN ({ids_sql});"
                 f"UPDATE catalog.event_profiles SET active_bundle_id = NULL WHERE active_bundle_id IN ({ids_sql});")
            for b in demo:
                st, _ = http("DELETE", f"{API_CATALOG}/api/v1/packages/bundles/{b['id']}", **auth)
                log(f"  paquet {b['package_type']} v{b['version']} : {'supprimé' if st == 204 else f'HTTP {st}'}")
        st, types = http("GET", f"{API_CATALOG}/api/v1/packages/types/custom", **auth)
        for t in (types if st == 200 else []):
            if t["label"].startswith(DEMO_TAG):
                http("DELETE", f"{API_CATALOG}/api/v1/packages/types/{t['code']}", **auth)
                log(f"  type {t['code']} supprimé")
        st, cats = http("GET", f"{API_CATALOG}/api/v1/packages/categories", **auth)
        for c in (cats if st == 200 else []):
            if c["label"].startswith(DEMO_TAG):
                http("DELETE", f"{API_CATALOG}/api/v1/packages/categories/{c['code']}", **auth)
                log(f"  catégorie {c['code']} supprimée")
    else:
        log("  (catalogue ignoré : pas de jeton admin)")
    flush_caches()


def purge(token: str | None) -> None:
    log("== Purge des données de démo ==")
    # 1. participants (présences en cascade), tâches, enseignants
    res = psql(
        "BEGIN;\n"
        "WITH d AS (DELETE FROM events.participants WHERE registration_meta->>'demo' = 'true' "
        f"OR email_normalized LIKE '%@{DEMO_DOMAIN}' RETURNING 1) SELECT 'participants', count(*) FROM d;\n"
        "COMMIT;", rows=True)
    log(f"  participants supprimés (présences en cascade) : {res[0][1] if res else '?'}")
    res = psql(f"WITH d AS (DELETE FROM events.event_tasks WHERE title LIKE '{DEMO_TAG}%' RETURNING 1) "
               "SELECT count(*) FROM d;", rows=True)
    log(f"  tâches supprimées : {res[0][0]}")
    res = psql(f"WITH d AS (DELETE FROM events.teachers WHERE email LIKE '%@{DEMO_DOMAIN}' RETURNING 1) "
               "SELECT count(*) FROM d;", rows=True)
    log(f"  enseignants supprimés : {res[0][0]}")
    # 2. jobs docgen et certificats des événements de démo
    ids = [r[0] for r in psql("SELECT id::text FROM events.events WHERE metadata_json ? 'demo_backup'", rows=True)]
    if ids:
        in_list = ",".join(sql_lit(i) for i in ids)
        res = psql(f"WITH d AS (DELETE FROM docgen.generation_jobs WHERE event_id IN ({in_list}) RETURNING 1) "
                   "SELECT count(*) FROM d;", rows=True)
        log(f"  jobs de génération supprimés : {res[0][0]}")
    # 3. restauration des événements réels
    res = psql(
        "WITH d AS (UPDATE events.events SET "
        "status = COALESCE(metadata_json#>>'{demo_backup,status}', status), "
        "preparation_theme = NULLIF(metadata_json#>>'{demo_backup,theme}', ''), "
        "city = NULLIF(metadata_json#>>'{demo_backup,city}', ''), "
        "participants_expected = (metadata_json#>>'{demo_backup,participants_expected}')::int, "
        "participants_real = (metadata_json#>>'{demo_backup,participants_real}')::int, "
        "registration_open = COALESCE((metadata_json#>>'{demo_backup,registration_open}')::boolean, false), "
        "registration_paid = COALESCE((metadata_json#>>'{demo_backup,registration_paid}')::boolean, false), "
        "registration_fee = (metadata_json#>>'{demo_backup,registration_fee}')::numeric, "
        "registration_currency = COALESCE(metadata_json#>>'{demo_backup,registration_currency}', 'XAF'), "
        "metadata_json = metadata_json - 'demo_backup', updated_at = now() "
        "WHERE metadata_json ? 'demo_backup' RETURNING 1) SELECT count(*) FROM d;", rows=True)
    log(f"  événements restaurés : {res[0][0]}")
    purge_catalog(token)
    flush_caches()
    log("Purge terminée.")


# ---------------------------------------------------------------------------
# Vérification de bout en bout
# ---------------------------------------------------------------------------


def verify(token: str, with_generation: bool = True) -> bool:
    ok = True

    def check(label: str, cond: bool, detail: str = "") -> None:
        nonlocal ok
        ok &= bool(cond)
        log(f"  [{'OK' if cond else 'ÉCHEC'}] {label}" + (f" — {detail}" if detail else ""))

    events = fetch_events()
    auth = dict(token=token)
    log("== Vérification de bout en bout ==")
    # 1. page publique + inscription
    ev = events[PUBLIC_TEST_EVENT_PN]
    st, pub = http("GET", f"{API_EVENTS}/api/v1/public/events/{ev['id']}")
    check("GET public /events/{id}", st == 200 and pub.get("registration_open") is True,
          f"paid={pub.get('registration_paid')} fee={pub.get('registration_fee')} {pub.get('registration_currency')}" if st == 200 else str(pub))
    test_email = f"verify.{uuid.uuid4().hex[:6]}@{DEMO_DOMAIN}"
    payload = dict(last_name="Verification", first_name="Test", email=test_email, phone="+237 6 99 00 11 22",
                   profession="Médecin généraliste", institution="Hôpital de test", role="apprenant", consent=True)
    before = int(psql(f"SELECT count(*) FROM events.participants WHERE event_id = {sql_lit(ev['id'])}", rows=True)[0][0])
    st, reg = http("POST", f"{API_EVENTS}/api/v1/public/events/{ev['id']}/register", body=payload)
    check("POST /register (nouveau participant)", st == 201 and bool(reg.get("badge_code")) if st == 201 else False,
          f"HTTP {st} payment={reg.get('payment_status') if st == 201 else reg}")
    st2, _ = http("POST", f"{API_EVENTS}/api/v1/public/events/{ev['id']}/register", body=payload)
    check("POST /register doublon => 409", st2 == 409, f"HTTP {st2}")
    after = int(psql(f"SELECT count(*), max(participants_real) FROM events.participants p JOIN events.events e "
                     f"ON e.id = p.event_id WHERE p.event_id = {sql_lit(ev['id'])}", rows=True)[0][0])
    real = psql(f"SELECT participants_real FROM events.events WHERE id = {sql_lit(ev['id'])}", rows=True)[0][0]
    check("participants_real mis à jour après inscription", after == before + 1 and int(real) == after, f"{before}->{after}, real={real}")
    st, stats = http("GET", f"{API_EVENTS}/api/v1/participants/events/{ev['id']}/stats", **auth)
    check("/participants/stats cohérent (total = participants + enseignants)",
          st == 200 and stats["total"] == after and stats["participants"] + stats["enseignants"] == stats["total"],
          str({k: stats[k] for k in ("total", "participants", "enseignants", "with_email")}) if st == 200 else str(stats))
    # purge du participant de test
    psql(f"DELETE FROM events.participants WHERE email_normalized = {sql_lit(test_email)};"
         f"UPDATE events.events SET participants_real = (SELECT count(*) FROM events.participants "
         f"WHERE event_id = {sql_lit(ev['id'])}) WHERE id = {sql_lit(ev['id'])};")
    left = psql(f"SELECT count(*) FROM events.participants WHERE email_normalized = {sql_lit(test_email)}", rows=True)[0][0]
    check("participant de test purgé", left == "0")
    closed = events["702215"]
    st, _ = http("POST", f"{API_EVENTS}/api/v1/public/events/{closed['id']}/register", body=payload)
    check("inscription sur événement fermé => 403", st == 403, f"HTTP {st}")
    # 2. présences
    past = events["702215"]
    st, att = http("GET", f"{API_EVENTS}/api/v1/events/{past['id']}/attendance", **auth)
    if st == 200:
        days = att["summary"]
        check("présences par jour (événement passé)", len(days) == 3 and all(d["present"] > 0 for d in days),
              ", ".join(f"{d['day']}: {d['present']}/{d['total']}" for d in days))
    else:
        check("présences par jour", False, f"HTTP {st}")
    # 3. tâches
    st, tasks = http("GET", f"{API_EVENTS}/api/v1/events/{events['702280']['id']}/tasks", **auth)
    if st == 200:
        cols = {s: sum(1 for t in tasks if t["status"] == s) for s in ("backlog", "todo", "doing", "done")}
        check("Kanban réparti sur 4 colonnes", all(v > 0 for v in cols.values()), str(cols))
    else:
        check("Kanban", False, f"HTTP {st}")
    # 4. catalogue
    st, tpls = http("GET", f"{API_CATALOG}/api/v1/templates/", **auth)
    check("catalogue : templates actifs", st == 200 and len(tpls) > 0, f"{len(tpls) if st == 200 else tpls} templates")
    if st == 200 and tpls:
        t = next((x for x in tpls if (x.get("placeholders") or {}).get("document_role") == "programme"), tpls[0])
        fields = (t.get("placeholders") or {}).get("replacement_fields") or []
        check("éditeur de champs : replacement_fields détectés", len(fields) > 0, f"{t['name']} : {len(fields)} champ(s)")
    # 5. génération
    if with_generation:
        gev = events[GENERATION_EVENT_PN]
        st, job = http("POST", f"{API_DOCGEN}/api/v1/generations/events/{gev['id']}", **auth)
        if st != 200:
            check("génération : démarrage", False, f"HTTP {st} {job}")
            return False
        log(f"  génération lancée sur {gev['pn']} (job {job['job_id']})…")
        final = None
        for _ in range(180):
            time.sleep(2)
            st, final = http("GET", f"{API_DOCGEN}/api/v1/generations/{job['job_id']}", **auth)
            if st == 200 and final["status"] in ("completed", "failed"):
                break
        check("génération : job terminé", bool(final) and final.get("status") == "completed",
              f"status={final.get('status') if final else None} err={(final or {}).get('error_message')}")
        if final and final.get("status") == "completed":
            st, zbytes = http("GET", f"{API_DOCGEN}/api/v1/generations/{job['job_id']}/download", **auth)
            if st == 200:
                names = zipfile.ZipFile(io.BytesIO(zbytes)).namelist()
                check("ZIP téléchargeable", len(names) > 0, f"{len(names)} fichier(s) : " + "; ".join(names[:6]))
    log("Vérification : " + ("TOUT EST OK" if ok else "DES ÉCHECS ONT ÉTÉ DÉTECTÉS"))
    return ok


# ---------------------------------------------------------------------------


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="écrit les données (sinon simulation)")
    ap.add_argument("--purge", action="store_true", help="supprime toutes les données de démo")
    ap.add_argument("--purge-catalog", action="store_true", help="supprime seulement le catalogue « [démo] » (anciens paquets/catégories/types)")
    ap.add_argument("--verify", action="store_true", help="contrôle de bout en bout via l'API réelle")
    ap.add_argument("--skip-catalog", action="store_true", help="(sans effet, conservé pour compatibilité)")
    ap.add_argument("--skip-generation", action="store_true", help="avec --verify : saute la génération de paquet")
    args = ap.parse_args()

    token, admin_id = None, 0
    try:
        token, admin_id = admin_token()
    except RuntimeError as exc:
        if args.purge:
            log(f"Avertissement : {exc} — purge SQL uniquement")
        elif args.apply or args.verify or not args.skip_catalog:
            log(f"Avertissement : {exc}")
            if args.apply or args.verify:
                return 2

    if args.purge_catalog:
        purge_catalog(token)
        return 0

    if args.purge:
        purge(token)
        return 0

    mode = "APPLICATION" if args.apply else "SIMULATION (ajoutez --apply pour écrire)"
    if args.apply or not args.verify:
        log(f"== Données de démo TIP — {mode} ==")
        summary = seed_events_participants(args.apply, admin_id)
        log(f"{'Événements de démo':<22}")
        for e in summary["events"]:
            att = "déjà présent" if e["att"] == -1 else f"{e['att']} présences"
            log(f"  {e['pn']} | {e['phase']:<8} | {e['start']}→{e['end']} | {e['city'] or '-'}, {e['country']} | "
                f"{e['n']} participants, {att}" + (" | INSCRIPTION " + ("PAYANTE" if e["paid"] else "gratuite") if e["reg"] else ""))
            log(f"      {e['title']}")
            log(f"      id={e['id']}" + (f"  URL={FRONT_URL}/inscription/{e['id']}" if e["reg"] else ""))
        for s in summary["skipped"]:
            log(f"  ! {s}")
        log(f"Total : {summary['participants']} participants, {summary['attendance']} présences nouvellement "
            f"{'créés' if args.apply else 'prévus'}")
    if args.verify:
        return 0 if verify(token, with_generation=not args.skip_generation) else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
