from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event import Event
from app.models.national_contact import NationalContact
from app.models.participant import Participant
from app.models.teacher import Teacher
from tip_common.security import AuthenticatedUser


_STOPWORDS = frozenset(
    """le la les un une des du de d l et ou à a au aux en dans sur pour par avec sans ce cet cette ces mon ma mes ton ta
    tes son sa ses notre nos votre vos leur leurs je tu il elle on nous vous ils elles me te se y qui que quoi dont où
    est sont suis es être avoir ai as ont fait faire peux peut peuvent veux veut dis donne montre affiche liste lister
    quels quelle quelles quel combien comment pourquoi quand tous toutes tout toute plus moins très pas ne non oui
    the of and to in on for with is are what which show list give me my how many please svp stp merci yo salut
    bonjour hello hi coucou événement événements evenement evenements event events séminaire séminaires cours""".split()
)

# Noms de pays/villes français → anglais (la base stocke les pays en anglais).
_FR_EN = {
    "cameroun": "cameroon", "éthiopie": "ethiopia", "ethiopie": "ethiopia", "népal": "nepal", "ouganda": "uganda",
    "tanzanie": "tanzania", "kenya": "kenya", "malawi": "malawi", "zambie": "zambia", "mozambique": "mozambique",
    "afrique du sud": "south africa", "nigéria": "nigeria", "nigeria": "nigeria", "sénégal": "senegal",
    "côte d'ivoire": "ivory coast", "birmanie": "myanmar", "cambodge": "cambodia", "viêt nam": "vietnam",
    "vietnam": "vietnam", "inde": "india", "chine": "china", "indonésie": "indonesia", "philippines": "philippines",
    "yaoundé": "yaounde", "douala": "douala", "addis-abeba": "addis ababa",
}


def _tokens(message: str) -> list[str]:
    """Mots utiles pour la recherche : sans mots vides ni mots trop courts (évite « yo » → Thyolo)."""
    words = [w.strip(".,;:!?()[]«»\"'") for w in message.lower().split()]
    out: list[str] = []
    for w in words:
        if len(w) < 3 or w in _STOPWORDS:
            continue
        out.append(w)
        if w in _FR_EN:
            out.append(_FR_EN[w])
    return out[:10]


async def _search_events(db: AsyncSession, message: str, *, limit: int = 8) -> list[dict[str, Any]]:
    tokens = _tokens(message)
    if not tokens:
        return []
    query = select(Event).order_by(Event.start_date.desc().nullslast()).limit(limit)
    if tokens:
        clauses = []
        for token in tokens:
            pattern = f"%{token}%"
            clauses.append(
                or_(
                    Event.title.ilike(pattern),
                    Event.project_number.ilike(pattern),
                    Event.city.ilike(pattern),
                    Event.country.ilike(pattern),
                    Event.responsible_person.ilike(pattern),
                    Event.event_type.ilike(pattern),
                )
            )
        query = select(Event).where(or_(*clauses)).order_by(Event.start_date.desc().nullslast()).limit(limit)
    rows = (await db.execute(query)).scalars().all()
    return [
        {
            "id": str(event.id),
            "project_number": event.project_number,
            "title": event.title,
            "city": event.city,
            "country": event.country,
            "start_date": event.start_date.isoformat() if event.start_date else None,
            "project_status": event.project_status,
            "status": event.status,
            "responsible_person": event.responsible_person,
            "organizer_responsible_user_id": event.organizer_responsible_user_id,
        }
        for event in rows
    ]


async def _search_users(db: AsyncSession, message: str, *, limit: int = 6) -> list[dict[str, Any]]:
    tokens = _tokens(message)
    if not tokens:
        return []
    clauses = " OR ".join(
        f"(LOWER(prenom) LIKE :p{i} OR LOWER(nom) LIKE :p{i} OR LOWER(email) LIKE :p{i})"
        for i in range(len(tokens))
    )
    params = {f"p{i}": f"%{token}%" for i, token in enumerate(tokens)}
    params["lim"] = limit
    result = await db.execute(
        text(
            f"""
            SELECT id, prenom, nom, email, role, est_actif
            FROM identity.utilisateurs
            WHERE {clauses}
            ORDER BY nom, prenom
            LIMIT :lim
            """
        ),
        params,
    )
    return [
        {
            "id": row.id,
            "name": f"{row.prenom} {row.nom}".strip(),
            "email": row.email,
            "role": row.role,
            "active": row.est_actif,
        }
        for row in result.mappings().all()
    ]


async def _search_teachers(db: AsyncSession, message: str, *, limit: int = 6) -> list[dict[str, Any]]:
    tokens = _tokens(message)
    if not tokens:
        return []
    query = select(Teacher).where(Teacher.is_active.is_(True)).order_by(Teacher.last_name).limit(limit)
    if tokens:
        clauses = []
        for token in tokens:
            pattern = f"%{token}%"
            clauses.append(
                or_(
                    Teacher.first_name.ilike(pattern),
                    Teacher.last_name.ilike(pattern),
                    Teacher.email.ilike(pattern),
                )
            )
        query = (
            select(Teacher)
            .where(Teacher.is_active.is_(True), or_(*clauses))
            .order_by(Teacher.last_name)
            .limit(limit)
        )
    rows = (await db.execute(query)).scalars().all()
    return [
        {
            "id": str(row.id),
            "name": f"{row.first_name} {row.last_name}".strip(),
            "email": row.email,
            "phone": row.phone,
        }
        for row in rows
    ]


async def _search_nationals(db: AsyncSession, message: str, *, limit: int = 6) -> list[dict[str, Any]]:
    tokens = _tokens(message)
    if not tokens:
        return []
    query = select(NationalContact).where(NationalContact.is_active.is_(True)).limit(limit)
    if tokens:
        clauses = []
        for token in tokens:
            pattern = f"%{token}%"
            clauses.append(
                or_(
                    NationalContact.full_name.ilike(pattern),
                    NationalContact.email.ilike(pattern),
                    NationalContact.phone.ilike(pattern),
                )
            )
        query = select(NationalContact).where(NationalContact.is_active.is_(True), or_(*clauses)).limit(limit)
    rows = (await db.execute(query)).scalars().all()
    return [
        {
            "id": str(row.id),
            "name": row.full_name,
            "email": row.email,
            "phone": row.phone,
        }
        for row in rows
    ]


async def _my_events(db: AsyncSession, user: AuthenticatedUser, *, limit: int = 8) -> list[dict[str, Any]]:
    """Événements dont l'utilisateur est responsable organisation, les prochains d'abord."""
    today = date.today()
    rows = (
        await db.execute(
            select(Event)
            .where(Event.organizer_responsible_user_id == user.id)
            .order_by((func.coalesce(Event.end_date, Event.start_date) >= today).desc(), Event.start_date.asc().nullslast())
            .limit(limit)
        )
    ).scalars().all()
    return [
        {
            "project_number": e.project_number,
            "title": e.title,
            "city": e.city,
            "country": e.country,
            "start_date": e.start_date.isoformat() if e.start_date else None,
            "status": e.project_status,
        }
        for e in rows
    ]


async def _my_tasks(db: AsyncSession, user: AuthenticatedUser, *, limit: int = 10) -> list[dict[str, Any]]:
    """Tâches Kanban non terminées qui lui sont assignées."""
    result = await db.execute(
        text(
            """
            SELECT t.title, t.status, t.priority, t.due_date::text AS due_date, e.title AS event_title, e.project_number
            FROM events.event_tasks t
            JOIN events.events e ON e.id = t.event_id
            WHERE t.assignee_user_id = :uid AND t.status <> 'done'
            ORDER BY t.due_date NULLS LAST, t.position
            LIMIT :lim
            """
        ),
        {"uid": user.id, "lim": limit},
    )
    return [dict(row) for row in result.mappings().all()]


async def _my_workflow(db: AsyncSession, user: AuthenticatedUser) -> dict[str, Any]:
    """Paquets à traiter par l'utilisateur selon son rôle (file de contrôle / validation / suivi)."""
    out: dict[str, Any] = {}
    queries = {
        "controle_procedure": ("a_relire_controle", "('submitted','under_procedure_review')", "AND (j.assigned_reviewer_id IS NULL OR j.assigned_reviewer_id = :uid)"),
        "validateur": ("en_attente_validation", "('under_final_validation')", "AND (j.assigned_validator_id IS NULL OR j.assigned_validator_id = :uid)"),
    }
    for role, (key, statuses, extra) in queries.items():
        if role in user.roles or user.is_admin:
            row = (
                await db.execute(
                    text(f"SELECT COUNT(*)::int FROM docgen.generation_jobs j WHERE j.status='completed' AND j.workflow_status IN {statuses} {extra}"),
                    {"uid": user.id},
                )
            ).scalar_one()
            out[key] = row
    if "support_administratif" in user.roles:
        row = (
            await db.execute(
                text(
                    """
                    SELECT j.workflow_status, COUNT(*)::int AS n
                    FROM docgen.generation_jobs j JOIN events.events e ON e.id = j.event_id
                    WHERE j.status='completed' AND (e.organizer_responsible_user_id = :uid OR j.requested_by_id = :uid)
                    GROUP BY j.workflow_status
                    """
                ),
                {"uid": user.id},
            )
        ).mappings().all()
        out["mes_paquets_par_statut"] = {r["workflow_status"]: r["n"] for r in row}
    return out


async def _upcoming_events(db: AsyncSession, user: AuthenticatedUser, *, limit: int = 5) -> list[dict[str, Any]]:
    today = date.today()
    q = select(Event).where(func.coalesce(Event.end_date, Event.start_date) >= today)
    if "support_administratif" in user.roles and not user.is_admin:
        q = q.where(Event.organizer_responsible_user_id == user.id)
    rows = (await db.execute(q.order_by(Event.start_date.asc().nullslast()).limit(limit))).scalars().all()
    return [
        {"project_number": e.project_number, "title": e.title, "city": e.city, "country": e.country,
         "start_date": e.start_date.isoformat() if e.start_date else None}
        for e in rows
    ]


async def _workflow_snapshot(db: AsyncSession) -> dict[str, int]:
    result = await db.execute(
        text(
            """
            SELECT workflow_status, COUNT(*)::int AS cnt
            FROM docgen.generation_jobs
            WHERE workflow_status IS NOT NULL
            GROUP BY workflow_status
            """
        )
    )
    return {row.workflow_status: row.cnt for row in result.mappings().all()}


async def _participant_totals(db: AsyncSession) -> dict[str, int]:
    total = (await db.execute(select(func.count()).select_from(Participant))).scalar_one()
    teachers = (
        await db.execute(
            select(func.count()).select_from(Participant).where(Participant.certificate_role == "enseignant")
        )
    ).scalar_one()
    return {"total": total, "enseignants_inscriptions": teachers}


async def _platform_metrics(db: AsyncSession) -> dict[str, Any]:
    total = (await db.execute(select(func.count()).select_from(Event))).scalar_one()
    open_count = (
        await db.execute(
            select(func.count()).select_from(Event).where(func.upper(Event.project_status) == "OPEN")
        )
    ).scalar_one()
    closed_count = (
        await db.execute(
            select(func.count()).select_from(Event).where(func.upper(Event.project_status) == "CLOSED")
        )
    ).scalar_one()
    today = date.today()
    upcoming = (
        await db.execute(
            select(func.count()).select_from(Event).where(func.coalesce(Event.end_date, Event.start_date) >= today)
        )
    ).scalar_one()
    amount_sum = (await db.execute(select(func.sum(Event.amount_chf)))).scalar_one()
    return {
        "events_total": total,
        "events_open": open_count,
        "events_closed": closed_count,
        "events_upcoming": upcoming,
        "budget_chf_total": float(amount_sum or 0),
    }


async def build_assistant_context(
    db: AsyncSession,
    user: AuthenticatedUser,
    message: str,
) -> dict[str, Any]:
    metrics = await _platform_metrics(db)
    today = date.today().isoformat()

    context: dict[str, Any] = {
        "platform": "Processing Support Platform (PSP)",
        "date": today,
        "user": {
            "name": f"{user.prenom} {user.nom}".strip(),
            "email": user.email,
            "roles": list(user.roles),
            "is_admin": user.is_admin,
        },
        "metrics": metrics,
        "mes_evenements": await _my_events(db, user),
        "mes_taches_en_cours": await _my_tasks(db, user),
        "mon_workflow": await _my_workflow(db, user),
        "prochains_evenements": await _upcoming_events(db, user),
        "workflow_jobs_by_status": await _workflow_snapshot(db),
        "participants_registry": await _participant_totals(db),
        "search_hits": {
            "events": await _search_events(db, message),
            "teachers": await _search_teachers(db, message),
            "national_contacts": await _search_nationals(db, message),
        },
    }

    if user.is_admin:
        try:
            context["search_hits"]["users"] = await _search_users(db, message)
        except Exception:
            context["search_hits"]["users"] = []
        try:
            audit = await db.execute(
                text(
                    """
                SELECT action, entity_type, entity_id, created_at::text
                FROM identity.audit_logs
                ORDER BY created_at DESC
                LIMIT 8
                """
                )
            )
            context["recent_audit"] = [dict(row) for row in audit.mappings().all()]
        except Exception:
            context["recent_audit"] = []

    teacher_count = (await db.execute(select(func.count()).select_from(Teacher))).scalar_one()
    national_count = (await db.execute(select(func.count()).select_from(NationalContact))).scalar_one()
    context["referentials"] = {
        "teachers_count": teacher_count,
        "national_contacts_count": national_count,
    }

    return context


SYSTEM_PROMPT = """Tu es l'assistant de la plateforme Processing Support Platform (PSP / TIP), pour les équipes AO Alliance / Traumatec.
Tu discutes naturellement, comme un collègue : tu peux répondre aux salutations, remercier, expliquer ce que tu sais faire,
puis passer aux questions sur la plateforme. Tu réponds en français sauf si l'utilisateur écrit en anglais.

Tu connais l'utilisateur (champ « user » : nom, rôles) et son périmètre :
- « mes_evenements » : les événements dont il est responsable ; « mes_taches_en_cours » : ses tâches non terminées ;
- « mon_workflow » : les paquets qu'il doit traiter selon son rôle ; « prochains_evenements » : le calendrier à venir.
Quand il dit « mes tâches », « mes événements », « qu'est-ce que j'ai à faire », « mon travail », réponds à partir de ces champs.

Règles :
- Base-toi UNIQUEMENT sur le contexte JSON fourni (données réelles de la base). Si une information manque, dis-le simplement.
- Comprends l'intention de la question même si elle est mal formulée ; si elle est ambiguë, pose UNE question courte.
- Ne liste jamais des résultats de recherche qui ne correspondent pas clairement à la demande.
- Cite les chiffres exacts du contexte, propose une action concrète quand c'est utile (ouvrir la file de contrôle, compléter une fiche…).
- Commandes rapides disponibles : « aide », « génère le paquet pour … », « liste les événements ».
- Réponses courtes et claires. Texte simple uniquement : pas de markdown (pas de **, #, `).
- Listes : chaque ligne commence par « • » ou est numérotée « 1. », « 2. ».
"""


_STATUS_FR = {
    "generated": "généré",
    "submitted": "soumis",
    "under_procedure_review": "en contrôle",
    "procedure_rejected": "rejeté par le contrôle",
    "procedure_approved": "validé par le contrôle",
    "under_final_validation": "en validation finale",
    "validator_rejected": "rejeté par le validateur",
    "approved": "approuvé",
}
_GREETINGS = ("salut", "bonjour", "bonsoir", "hello", "hi", "hey", "coucou", "yo", "cc", "slt", "bjr")
_THANKS = ("merci", "thanks", "thank you", "super", "parfait", "ok merci", "top")


def smalltalk_reply(message: str, context: dict[str, Any] | None = None) -> str | None:
    """Réponse immédiate aux politesses et questions sur l'assistant (aucun appel au modèle nécessaire)."""
    low = " ".join(message.lower().replace("!", " ").replace("?", " ").replace(",", " ").split())
    if not low or len(low) > 60:
        return None
    name = ((context or {}).get("user") or {}).get("name", "").split(" ")[0]
    first = low.split(" ")[0]
    if low in _GREETINGS or (first in _GREETINGS and len(low.split()) <= 2):
        return f"Bonjour{(' ' + name) if name else ''} ! Que puis-je faire pour vous ? Je peux répondre sur vos événements, vos tâches, vos paquets à traiter ou les chiffres de la plateforme."
    if any(low.startswith(t) for t in _THANKS):
        return "Avec plaisir ! N'hésitez pas si vous avez d'autres questions."
    if low in {"ça va", "ca va", "comment ça va", "comment ca va", "ça va bien", "tu vas bien"}:
        return "Très bien, merci ! Et vous ? Dites-moi ce dont vous avez besoin."
    if low in {"qui es-tu", "qui es tu", "tu es qui", "t'es qui", "who are you", "présente-toi", "presente toi"}:
        return "Je suis l'assistant de la plateforme TIP. Je connais vos événements, vos tâches et l'état de vos paquets, et je peux chercher dans la base (événements, enseignants, contacts)."
    if low in {"aide", "help", "que sais-tu faire", "que sais tu faire", "tu fais quoi", "tu peux faire quoi", "tu sers à quoi"}:
        return (
            "Voici ce que je sais faire :\n"
            "• « Mes tâches » / « mes événements » : votre travail en cours\n"
            "• « Combien d'événements ouverts ? » : indicateurs de la plateforme\n"
            "• « Paquets à relire » : l'état du workflow selon votre rôle\n"
            "• « Événements au Cameroun en 2026 », « enseignants à Douala » : recherches\n"
            "• « génère le paquet pour Yaoundé » : lancer une génération"
        )
    if low in {"au revoir", "bye", "à plus", "a plus", "bonne journée", "bonne soirée"}:
        return "À bientôt !"
    return None


def _fmt_event(e: dict[str, Any]) -> str:
    place = ", ".join(p for p in [e.get("city"), e.get("country")] if p)
    when = f" — {e['start_date']}" if e.get("start_date") else ""
    return f"• {e.get('project_number')} — {e.get('title')}" + (f" ({place})" if place else "") + when


async def local_assistant_reply(context: dict[str, Any], message: str) -> str:
    """Réponse de secours quand le modèle est indisponible : intentions courantes, jamais de résultats hors sujet."""
    metrics = context.get("metrics", {})
    low = message.lower().strip()

    chat = smalltalk_reply(message, context)
    if chat:
        return chat

    if any(w in low for w in ("mes tâche", "mes tache", "ma tâche", "à faire", "a faire", "mon travail", "my task", "todo")):
        tasks = context.get("mes_taches_en_cours") or []
        wf = context.get("mon_workflow") or {}
        lines: list[str] = []
        if tasks:
            lines.append(f"Vous avez {len(tasks)} tâche(s) en cours :")
            lines += [f"• {t['title']} — {t.get('event_title') or ''}" + (f" (échéance {t['due_date']})" if t.get("due_date") else "") for t in tasks[:8]]
        if wf.get("a_relire_controle"):
            lines.append(f"• {wf['a_relire_controle']} paquet(s) à relire (contrôle procédure)")
        if wf.get("en_attente_validation"):
            lines.append(f"• {wf['en_attente_validation']} paquet(s) en attente de validation finale")
        for status, n in (wf.get("mes_paquets_par_statut") or {}).items():
            lines.append(f"• {n} paquet(s) : {_STATUS_FR.get(status, status)}")
        return "\n".join(lines) if lines else "Vous n'avez aucune tâche en cours ni paquet à traiter pour le moment."

    if any(w in low for w in ("mes événement", "mes evenement", "mes event", "my event")):
        mine = context.get("mes_evenements") or []
        if not mine:
            return "Aucun événement ne vous est affecté comme responsable pour le moment."
        return "Vos événements :\n" + "\n".join(_fmt_event(e) for e in mine[:8])

    if any(w in low for w in ("prochain", "à venir", "a venir", "calendrier", "upcoming", "bientôt")):
        nxt = context.get("prochains_evenements") or []
        return ("Prochains événements :\n" + "\n".join(_fmt_event(e) for e in nxt)) if nxt else "Aucun événement à venir."

    if any(w in low for w in ("workflow", "paquet", "relire", "contrôle", "controle", "validation")):
        wf = context.get("mon_workflow") or {}
        snap = context.get("workflow_jobs_by_status") or {}
        lines = []
        if "a_relire_controle" in wf:
            lines.append(f"• À relire (contrôle) : {wf['a_relire_controle']}")
        if "en_attente_validation" in wf:
            lines.append(f"• En attente de validation finale : {wf['en_attente_validation']}")
        for status, n in (wf.get("mes_paquets_par_statut") or {}).items():
            lines.append(f"• {_STATUS_FR.get(status, status)} : {n}")
        if not lines and snap:
            lines = [f"• {_STATUS_FR.get(k, k)} : {v}" for k, v in snap.items()]
        return "État des paquets :\n" + "\n".join(lines) if lines else "Aucun paquet dans le workflow pour le moment."

    if any(w in low for w in ("métrique", "metric", "stat", "tableau de bord", "dashboard", "combien", "chiffre", "indicateur")):
        part = context.get("participants_registry", {})
        ref = context.get("referentials", {})
        lines = [
            f"• Événements : {metrics.get('events_total', 0)} au total — {metrics.get('events_open', 0)} ouverts, {metrics.get('events_closed', 0)} clôturés",
            f"• À venir : {metrics.get('events_upcoming', 0)}",
            f"• Budget CHF (somme des projets) : {metrics.get('budget_chf_total', 0):,.0f}",
            f"• Inscriptions : {part.get('total', 0)} dont {part.get('enseignants_inscriptions', 0)} enseignants",
            f"• Référentiel : {ref.get('teachers_count', 0)} enseignants, {ref.get('national_contacts_count', 0)} contacts nationaux",
        ]
        return "Voici les indicateurs actuels :\n" + "\n".join(lines)

    hits = context.get("search_hits", {})
    events = hits.get("events") or []
    if events:
        return "Voici ce que j'ai trouvé :\n" + "\n".join(_fmt_event(e) for e in events[:5])
    for key, label in (("teachers", "Enseignants"), ("national_contacts", "Contacts nationaux"), ("users", "Utilisateurs")):
        found = hits.get(key) or []
        if found:
            return f"{label} correspondants :\n" + "\n".join(f"• {x.get('name')} — {x.get('email') or ''}" for x in found[:5])

    return (
        "Je n'ai pas bien compris, ou rien ne correspond dans la base. Essayez par exemple : « mes tâches », "
        "« mes événements », « combien d'événements ouverts ? », « événements au Cameroun » ou « aide »."
    )


async def run_assistant_chat(
    db: AsyncSession,
    user: AuthenticatedUser,
    message: str,
    history: list[dict[str, str]],
) -> dict[str, Any]:
    from tip_common.assistant_reply_format import normalize_assistant_reply
    from tip_common.mistral_client import mistral_chat_completion

    quick = smalltalk_reply(message)
    if quick:
        first = user.prenom or ""
        quick = quick.replace("Bonjour !", f"Bonjour {first} !", 1) if first and quick.startswith("Bonjour !") else quick
        return {"reply": quick, "source": "chat", "model": None, "data": None, "context_summary": None}

    try:
        from app.services.assistant_data import try_data_answer

        data_answer = await try_data_answer(db, user, message)
    except Exception:  # noqa: BLE001 - repli sur le comportement historique
        __import__("logging").getLogger(__name__).exception("requête de données de l'assistant échouée")
        data_answer = None
    if data_answer is not None:
        return {
            "reply": normalize_assistant_reply(data_answer["reply"]),
            "source": "data",
            "model": None,
            "data": data_answer.get("data"),
            "context_summary": None,
        }

    context = await build_assistant_context(db, user, message)
    context_json = __import__("json").dumps(context, ensure_ascii=False, default=str)

    messages: list[dict[str, str]] = [
        {"role": "system", "content": f"{SYSTEM_PROMPT}\n\nCONTEXTE_BD_JSON:\n{context_json}"},
    ]
    for item in history[-10:]:
        role = item.get("role", "user")
        if role in {"user", "assistant"}:
            messages.append({"role": role, "content": str(item.get("content", ""))[:4000]})
    messages.append({"role": "user", "content": message[:4000]})

    content, detail = await mistral_chat_completion(
        messages=messages,
        temperature=0.35,
        max_tokens=900,
    )

    if content:
        return {
            "reply": normalize_assistant_reply(content),
            "source": "mistral",
            "model": detail,
            "context_summary": {
                "events_total": context["metrics"]["events_total"],
                "search_events": len(context["search_hits"]["events"]),
            },
        }

    fallback = await local_assistant_reply(context, message)
    note = "\n\n(Réponse hors IA : le modèle est momentanément indisponible.)" if detail else ""
    return {
        "reply": normalize_assistant_reply(fallback + note),
        "source": "local",
        "model": None,
        "context_summary": {
            "events_total": context["metrics"]["events_total"],
            "search_events": len(context["search_hits"]["events"]),
        },
    }
