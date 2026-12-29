"""Requêtes de données de l'assistant : intention structurée -> SQLAlchemy paramétré.

Aucun SQL n'est généré par le LLM : il ne peut que remplir un schéma de filtres fixe
(validé par Pydantic, liste blanche de champs) ; l'exécution utilise des requêtes
SQLAlchemy paramétrées écrites ici.
"""

from __future__ import annotations

import json
import logging
import re
import unicodedata
from datetime import date, timedelta
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy import exists, extract, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event import Event
from app.models.participant import Attendance, Participant
from app.models.teacher import EventTeacher, Teacher
from tip_common.security import AuthenticatedUser

logger = logging.getLogger(__name__)

MAX_ROWS = 200
FETCH_CAP = 2000


class DataFilters(BaseModel):
    """Schéma fixe des filtres (liste blanche)."""

    entity: Literal["participants", "enseignants", "evenements"]
    role: Literal["participant", "enseignant", "responsable"] | None = None
    city: str | None = Field(default=None, max_length=128)
    country: str | None = Field(default=None, max_length=128)
    year: int | None = Field(default=None, ge=1900, le=2200)
    event_id: UUID | None = None
    event_title: str | None = Field(default=None, max_length=200)
    date_from: date | None = None
    date_to: date | None = None
    present_only: bool = False
    limit: int = Field(default=MAX_ROWS, ge=1, le=MAX_ROWS)

    @field_validator("city", "country", "event_title", mode="before")
    @classmethod
    def _strip(cls, v: Any) -> Any:
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v


# ---------------------------------------------------------------- extraction

def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return text.replace("’", "'")


# La base stocke pays et villes en anglais : les noms français sont ajoutés à la question avant la recherche.
FR_EN_PLACES = {
    "cameroun": "cameroon", "ethiopie": "ethiopia", "nepal": "nepal", "ouganda": "uganda", "tanzanie": "tanzania",
    "zambie": "zambia", "afrique du sud": "south africa", "nigeria": "nigeria", "senegal": "senegal",
    "cote d'ivoire": "ivory coast", "birmanie": "myanmar", "cambodge": "cambodia", "vietnam": "vietnam",
    "viet nam": "vietnam", "inde": "india", "chine": "china", "indonesie": "indonesia", "laos": "laos",
    "zimbabwe": "zimbabwe", "malawi": "malawi", "ghana": "ghana", "mali": "mali", "kenya": "kenya",
    "yaounde": "yaounde", "addis-abeba": "addis ababa", "addis abeba": "addis ababa",
}


def _with_english_places(norm_msg: str) -> str:
    extra = [en for fr, en in FR_EN_PLACES.items() if re.search(rf"(?<![a-z0-9]){re.escape(fr)}(?![a-z0-9])", norm_msg)]
    return norm_msg + (" " + " ".join(extra) if extra else "")


_TEACHER_RE = re.compile(r"\b(enseignant|enseignante|enseignants|enseignantes|teacher|teachers|formateur|formateurs|professeur|professeurs)\b")
_PARTICIPANT_RE = re.compile(r"\b(participant|participante|participants|participantes|apprenant|apprenants|stagiaire|stagiaires|inscrit|inscrits|attendee|attendees|learner|learners|trainee|trainees)\b")
_EVENT_RE = re.compile(r"\b(evenement|evenements|event|events|formation|formations|atelier|ateliers|workshop|workshops)\b")
_LIST_RE = re.compile(r"\b(liste|lister|listes|list|affiche|afficher|montre|montrer|donne|donne-moi|quels|quelles|quel|quelle|qui|show|display|which|who|export|exporter|tableau)\b")
_PRESENT_RE = re.compile(r"\b(present|presents|presente|presentes|presence|pointe|pointes|checked[- ]in|scanne|scannes)\b")
_YEAR_RE = re.compile(r"\b(19\d{2}|20\d{2})\b")
_QUOTED_RE = re.compile(r"[«\"“]([^»\"”]{3,200})[»\"”]")
_ISO_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_FR_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")

_ROLE_WORDS = {"enseignant": "enseignant"}


def _find_place(norm_msg: str, names: list[str]) -> str | None:
    best: str | None = None
    for name in names:
        n = _norm(name).strip()
        if len(n) < 3:
            continue
        if re.search(rf"(?<![a-z0-9]){re.escape(n)}(?![a-z0-9])", norm_msg):
            if best is None or len(n) > len(_norm(best)):
                best = name
    return best


def extract_filters_rules(
    message: str,
    *,
    cities: list[str] | None = None,
    countries: list[str] | None = None,
    today: date | None = None,
) -> DataFilters | None:
    """Extraction par règles FR/EN. Retourne None si la question n'est pas une requête de données."""
    today = today or date.today()
    m = _norm(message)

    is_teacher = bool(_TEACHER_RE.search(m))
    is_participant = bool(_PARTICIPANT_RE.search(m))
    is_event = bool(_EVENT_RE.search(m))
    wants_list = bool(_LIST_RE.search(m))
    present = bool(_PRESENT_RE.search(m))

    if not (is_teacher or is_participant or is_event):
        return None

    entity: Literal["participants", "enseignants", "evenements"]
    role = None
    if is_teacher:
        entity, role = "enseignants", "enseignant"
    elif is_participant:
        entity = "participants"
    else:
        entity = "evenements"

    m_places = _with_english_places(m)
    city = _find_place(m_places, cities or [])
    country = _find_place(m_places, countries or [])
    year_match = _YEAR_RE.search(m)
    year = int(year_match.group(1)) if year_match else None

    date_from = date_to = None
    iso = _ISO_DATE_RE.search(m)
    fr = _FR_DATE_RE.search(m)
    try:
        if iso:
            date_from = date_to = date(int(iso.group(1)), int(iso.group(2)), int(iso.group(3)))
        elif fr:
            date_from = date_to = date(int(fr.group(3)), int(fr.group(2)), int(fr.group(1)))
    except ValueError:
        date_from = date_to = None
    if date_from is None:
        if re.search(r"\b(avant-hier)\b", m):
            date_from = date_to = today - timedelta(days=2)
        elif re.search(r"\b(hier|yesterday)\b", m):
            date_from = date_to = today - timedelta(days=1)
        elif re.search(r"\b(aujourd'hui|aujourdhui|today)\b", m):
            date_from = date_to = today
        elif re.search(r"\b(ce mois|this month|mois en cours)\b", m):
            date_from, date_to = today.replace(day=1), today
        elif re.search(r"\b(cette semaine|this week)\b", m):
            date_from, date_to = today - timedelta(days=today.weekday()), today

    title = None
    quoted = _QUOTED_RE.search(message)
    if quoted:
        title = quoted.group(1).strip()

    has_filter = any([city, country, year, date_from, title, present])
    # Pour une requête de données : un verbe de liste, ou au moins un filtre concret
    if entity == "evenements":
        if not (wants_list and (city or country or year or date_from or title)):
            return None
    elif not (wants_list or has_filter):
        return None

    return DataFilters(
        entity=entity,
        role=role,
        city=city,
        country=country,
        year=year,
        event_title=title,
        date_from=date_from,
        date_to=date_to,
        present_only=present and entity != "evenements",
    )


_LLM_PROMPT = """Tu convertis une question en filtres JSON pour interroger la base TIP.
Réponds UNIQUEMENT par un objet JSON, sans texte autour. Si la question ne demande PAS une liste
de participants, d'enseignants ou d'événements, réponds exactement {"entity": null}.
Champs autorisés (tous optionnels sauf entity) :
- entity: "participants" | "enseignants" | "evenements"
- role: "participant" | "enseignant" | "responsable"
- city, country: texte
- year: entier à 4 chiffres
- event_title: texte (fragment du titre de l'événement)
- date_from, date_to: "YYYY-MM-DD"
- present_only: booléen (uniquement les personnes présentes / pointées)
Date du jour : {today}.
"""


def _parse_llm_json(raw: str) -> dict[str, Any] | None:
    raw = raw.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", raw, re.S)
    if fence:
        raw = fence.group(1).strip()
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(raw[start : end + 1])
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


async def extract_filters_llm(message: str, today: date | None = None) -> tuple[bool, DataFilters | None]:
    """Retourne (llm_a_répondu, filtres). Filtres None = pas une requête de données (si répondu)."""
    from tip_common.mistral_client import mistral_api_key, mistral_chat_completion

    if not mistral_api_key():
        return False, None
    today = today or date.today()
    content, _ = await mistral_chat_completion(
        messages=[
            {"role": "system", "content": _LLM_PROMPT.replace("{today}", today.isoformat())},
            {"role": "user", "content": message[:1000]},
        ],
        temperature=0.0,
        max_tokens=200,
        timeout=12.0,
    )
    if not content:
        return False, None
    data = _parse_llm_json(content)
    if data is None:
        return False, None
    if not data.get("entity"):
        return True, None
    allowed = set(DataFilters.model_fields) - {"event_id", "limit"}
    clean = {k: v for k, v in data.items() if k in allowed and v is not None}
    try:
        return True, DataFilters.model_validate(clean)
    except ValidationError:
        return False, None


async def _known_places(db: AsyncSession) -> tuple[list[str], list[str]]:
    cities = (await db.execute(select(Event.city).where(Event.city.is_not(None)).distinct())).scalars().all()
    countries = (await db.execute(select(Event.country).where(Event.country.is_not(None)).distinct())).scalars().all()
    return [c for c in cities if c], [c for c in countries if c]


async def resolve_filters(db: AsyncSession, message: str) -> DataFilters | None:
    """Règles d'abord ; le LLM (JSON restreint) complète/précise si configuré, repli sur les règles."""
    cities, countries = await _known_places(db)
    by_rules = extract_filters_rules(message, cities=cities, countries=countries)
    try:
        answered, by_llm = await extract_filters_llm(message)
    except Exception:  # noqa: BLE001 - le LLM ne doit jamais casser le chat
        logger.exception("extraction LLM des filtres échouée")
        answered, by_llm = False, None
    if not answered:
        return by_rules
    if by_llm is None:
        return by_rules  # règles prioritaires si elles ont détecté une requête
    if by_rules is None:
        # normalise ville/pays sur les valeurs connues
        m_city = _find_place(_with_english_places(_norm(by_llm.city or "")), cities) if by_llm.city else None
        m_country = _find_place(_with_english_places(_norm(by_llm.country or "")), countries) if by_llm.country else None
        updates: dict[str, Any] = {}
        if m_city:
            updates["city"] = m_city
        if m_country:
            updates["country"] = m_country
        if by_llm.entity == "enseignants":
            updates["role"] = "enseignant"
        return by_llm.model_copy(update=updates)
    # les deux : les règles gagnent, le LLM comble les champs manquants
    merged = by_rules.model_dump()
    for key, value in by_llm.model_dump().items():
        if merged.get(key) in (None, False) and value not in (None, False):
            merged[key] = value
    return DataFilters.model_validate(merged)


# ----------------------------------------------------------------- exécution

def can_query_personal_data(user: AuthenticatedUser) -> bool:
    return user.is_admin or user.has_role("support_administratif")


DENIED_REPLY = (
    "Cette requête porte sur des données personnelles (participants, enseignants). "
    "Elle est réservée au support administratif et aux administrateurs ; votre rôle n'y donne pas accès."
)


def _event_conditions(f: DataFilters) -> list[Any]:
    conds: list[Any] = []
    if f.event_id:
        conds.append(Event.id == f.event_id)
    if f.city:
        conds.append(func.lower(Event.city) == f.city.lower())
    if f.country:
        conds.append(func.lower(Event.country) == f.country.lower())
    if f.year:
        conds.append(extract("year", Event.start_date) == f.year)
    if f.event_title:
        conds.append(Event.title.ilike(f"%{f.event_title}%"))
    if f.date_from or f.date_to:
        if not f.present_only:  # sinon, la date porte sur le jour de présence
            if f.date_to:
                conds.append(Event.start_date <= f.date_to)
            if f.date_from:
                conds.append(func.coalesce(Event.end_date, Event.start_date) >= f.date_from)
    return conds


def _fmt_date(d: date | None) -> str:
    return d.strftime("%d/%m/%Y") if d else ""


PERSON_COLUMNS = [
    {"key": "name", "label": "Nom"},
    {"key": "role", "label": "Rôle"},
    {"key": "email", "label": "Email"},
    {"key": "phone", "label": "Téléphone"},
    {"key": "institution", "label": "Établissement"},
    {"key": "event", "label": "Événement"},
    {"key": "place", "label": "Lieu"},
    {"key": "date", "label": "Date"},
]
EVENT_COLUMNS = [
    {"key": "project_number", "label": "N° projet"},
    {"key": "title", "label": "Titre"},
    {"key": "place", "label": "Lieu"},
    {"key": "start_date", "label": "Début"},
    {"key": "end_date", "label": "Fin"},
    {"key": "status", "label": "Statut"},
]


def _place(city: str | None, country: str | None) -> str:
    return ", ".join(p for p in (city, country) if p)


def describe_filters(f: DataFilters) -> dict[str, str]:
    out: dict[str, str] = {}
    if f.role:
        out["Rôle"] = f.role
    if f.city:
        out["Ville"] = f.city
    if f.country:
        out["Pays"] = f.country
    if f.year:
        out["Année"] = str(f.year)
    if f.event_title:
        out["Événement"] = f.event_title
    if f.date_from or f.date_to:
        a, b = _fmt_date(f.date_from), _fmt_date(f.date_to)
        out["Période"] = a if a == b else f"{a} - {b}".strip(" -")
    if f.present_only:
        out["Présence"] = "présents uniquement"
    return out


def _where_text(f: DataFilters) -> str:
    parts = []
    if f.event_title:
        parts.append(f"à « {f.event_title} »")
    if f.city:
        parts.append(f"à {f.city}")
    if f.country:
        parts.append(f"({f.country})" if f.city else f"au {f.country}")
    if f.year:
        parts.append(f"en {f.year}")
    if f.date_from:
        a, b = _fmt_date(f.date_from), _fmt_date(f.date_to)
        parts.append(f"le {a}" if a == b else f"du {a} au {b}")
    return " ".join(parts)


async def _participant_rows(db: AsyncSession, f: DataFilters) -> list[dict[str, Any]]:
    conds = _event_conditions(f)
    if f.role:
        conds.append(Participant.certificate_role == f.role)
    if f.present_only:
        att = [Attendance.participant_id == Participant.id]
        if f.date_from:
            att.append(Attendance.day >= f.date_from)
        if f.date_to:
            att.append(Attendance.day <= f.date_to)
        conds.append(exists().where(*att))
    rows = (
        await db.execute(
            select(Participant, Event)
            .join(Event, Event.id == Participant.event_id)
            .where(*conds)
            .order_by(Event.start_date.desc().nullslast(), Participant.full_name.asc())
            .limit(FETCH_CAP)
        )
    ).all()
    return [
        {
            "name": p.full_name,
            "role": p.certificate_role,
            "email": p.email or "",
            "phone": p.phone or "",
            "institution": p.hospital or "",
            "event": ev.title,
            "place": _place(ev.city, ev.country),
            "date": _fmt_date(ev.start_date),
        }
        for p, ev in rows
    ]


async def _teacher_rows(db: AsyncSession, f: DataFilters) -> list[dict[str, Any]]:
    """Enseignants du référentiel rattachés à un événement (table event_teachers)."""
    if f.present_only:
        return []  # la présence n'est suivie que pour les inscrits
    rows = (
        await db.execute(
            select(Teacher, Event)
            .join(EventTeacher, EventTeacher.teacher_id == Teacher.id)
            .join(Event, Event.id == EventTeacher.event_id)
            .where(*_event_conditions(f))
            .order_by(Event.start_date.desc().nullslast(), Teacher.last_name.asc())
            .limit(FETCH_CAP)
        )
    ).all()
    return [
        {
            "name": f"{t.first_name} {t.last_name}".strip(),
            "role": "enseignant",
            "email": t.email or "",
            "phone": t.phone or "",
            "institution": "",
            "event": ev.title,
            "place": _place(ev.city, ev.country),
            "date": _fmt_date(ev.start_date),
        }
        for t, ev in rows
    ]


async def _event_rows(db: AsyncSession, f: DataFilters) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(Event).where(*_event_conditions(f)).order_by(Event.start_date.desc().nullslast()).limit(FETCH_CAP)
        )
    ).scalars().all()
    return [
        {
            "project_number": e.project_number or "",
            "title": e.title,
            "place": _place(e.city, e.country),
            "start_date": _fmt_date(e.start_date),
            "end_date": _fmt_date(e.end_date),
            "status": e.project_status or e.status or "",
        }
        for e in rows
    ]


async def run_data_query(db: AsyncSession, f: DataFilters) -> dict[str, Any]:
    """Exécute la requête et retourne {'reply': str, 'data': {...}}."""
    if f.entity == "evenements":
        rows = await _event_rows(db, f)
        columns, noun_one, noun_many, title = EVENT_COLUMNS, "événement", "événements", "Événements"
    else:
        rows = await _participant_rows(db, f)
        if f.entity == "enseignants":
            seen = {(r["name"].lower(), r["event"]) for r in rows}
            for r in await _teacher_rows(db, f):
                if (r["name"].lower(), r["event"]) not in seen:
                    rows.append(r)
        columns = PERSON_COLUMNS
        if f.entity == "enseignants":
            noun_one, noun_many, title = "enseignant", "enseignants", "Enseignants"
        else:
            noun_one, noun_many, title = "participant", "participants", "Participants"
            if f.present_only:
                noun_one, noun_many = "participant présent", "participants présents"

    total = len(rows)
    limit = min(f.limit, MAX_ROWS)
    truncated = total > limit
    rows = rows[:limit]
    where = _where_text(f)

    if total == 0:
        reply = f"Aucun résultat : aucun {noun_one} ne correspond à cette recherche" + (f" {where}" if where else "") + "."
    else:
        if f.entity == "evenements":
            verb = f"{total} {noun_many if total > 1 else noun_one} {'trouvés' if total > 1 else 'trouvé'}"
        elif f.entity == "enseignants":
            verb = f"{total} {noun_many if total > 1 else noun_one} {'ont' if total > 1 else 'a'} participé"
        elif f.present_only:
            verb = f"{total} {noun_many if total > 1 else noun_one} {'trouvés' if total > 1 else 'trouvé'}"
        else:
            verb = f"{total} {noun_many if total > 1 else noun_one} {'ont' if total > 1 else 'a'} participé"
        reply = verb + (f" {where}" if where else "") + "."
        if truncated:
            reply += f" Seules les {limit} premières lignes sont affichées."
        reply += " Vous pouvez exporter le tableau en PDF ou en CSV."

    title_full = title + (f" — {where}" if where else "")
    return {
        "reply": reply,
        "data": {
            "title": title_full,
            "columns": columns,
            "rows": rows,
            "total": total,
            "truncated": truncated,
            "filters": describe_filters(f),
        },
    }


async def try_data_answer(
    db: AsyncSession, user: AuthenticatedUser, message: str
) -> dict[str, Any] | None:
    """None -> question hors données (comportement inchangé)."""
    filters = await resolve_filters(db, message)
    if filters is None:
        return None
    if not can_query_personal_data(user):
        return {"reply": DENIED_REPLY, "data": None}
    return await run_data_query(db, filters)
