"""Tâches de base d'un événement et calcul de la progression.

TÂCHES DE BASE (source unique : ``BASE_TASKS``)
------------------------------------------------
Dérivées de la documentation (CAHIER_DES_CHARGES §circuit qualité / étapes de préparation,
CAHIER_D_ANALYSE cas d'usage « générer le paquet », « soumettre », « contrôler »,
« valider », « remettre au responsable national », REFACTOR_RBAC_WORKFLOW : workflow
generated -> submitted -> under_procedure_review -> procedure_approved ->
under_final_validation -> approved, EVOLUTIONS_V3 : participants, présences, certificats).

Chaque événement possède ces tâches (clé système ``system_key`` stable, unique par
événement). Elles ne se suppriment pas : on peut seulement les déplacer dans le Kanban.
Les tâches personnalisées (``system_key`` NULL) s'ajoutent librement.

Règles d'auto-complétion (``auto=True``) : l'état réel des données prime. Si la condition
est vraie la tâche passe en ``done`` ; si elle est fausse et que la tâche était ``done`` elle
repasse en ``todo`` (ex. paquet rejeté). Les tâches sans règle (``auto=False``) suivent
uniquement le choix manuel de l'utilisateur.

Progression = tâches faites / total des tâches (base + personnalisées). Pour un événement
dont les tâches n'existent pas encore, la progression est « virtuelle » (calculée à partir des
règles auto, sans écriture en base).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event import Event
from app.models.event_task import EventTask

Anchor = Literal["start", "end"]


@dataclass(frozen=True)
class BaseTask:
    key: str
    title: str
    description: str
    anchor: Anchor  # date de référence de l'échéance
    offset_days: int  # négatif = avant, positif = après la date de référence
    auto: bool  # True : complétée automatiquement d'après les données réelles


BASE_TASKS: tuple[BaseTask, ...] = (
    BaseTask("event_info_complete", "Compléter la fiche de l'événement",
             "Dates, pays et responsable renseignés.", "start", -45, True),
    BaseTask("national_contact_set", "Renseigner le responsable national",
             "Nom et email du responsable national (destinataire du dossier validé).", "start", -30, True),
    BaseTask("registration_link_open", "Ouvrir les inscriptions et diffuser le lien d'inscription",
             "Activer « Inscriptions ouvertes » sur la fiche de l'événement, puis partager le lien public.",
             "start", -21, True),
    BaseTask("participants_listed", "Établir la liste des participants",
             "Au moins un participant enregistré ou importé.", "start", -14, True),
    BaseTask("package_generated", "Générer le paquet documentaire",
             "Un paquet (ZIP) généré avec succès.", "start", -7, True),
    BaseTask("submitted_review", "Soumettre le paquet à la relecture",
             "Soumission du paquet au contrôle de procédure.", "start", -5, True),
    BaseTask("procedure_review_done", "Relecture / contrôle de la procédure",
             "Revue fichier par fichier approuvée par le contrôleur.", "start", -3, True),
    BaseTask("final_validation_done", "Validation finale du paquet",
             "Approbation définitive par le validateur.", "end", 7, True),
    BaseTask("attendance_recorded", "Saisir les présences (émargement)",
             "Au moins une présence enregistrée.", "end", 0, True),
    BaseTask("certificates_issued", "Délivrer les certificats",
             "Au moins un certificat émis et non révoqué.", "end", 7, True),
    BaseTask("sent_national", "Envoyer le dossier validé au responsable national",
             "Remise du dossier (mailto / canaux habituels), à cocher manuellement.", "end", 10, False),
)
BASE_TASKS_BY_KEY = {t.key: t for t in BASE_TASKS}
AUTO_KEYS = frozenset(t.key for t in BASE_TASKS if t.auto)

_SUBMITTED_OR_BEYOND = {
    "submitted", "under_procedure_review", "procedure_approved",
    "under_final_validation", "validator_rejected", "approved",
}
_REVIEWED = {"procedure_approved", "under_final_validation", "validator_rejected", "approved"}

_SIGNALS_SQL = text(
    """
    SELECT e.id::text AS event_id,
           (e.start_date IS NOT NULL AND e.end_date IS NOT NULL
             AND COALESCE(e.country, '') <> '' AND COALESCE(e.responsible_person, '') <> '') AS event_info_complete,
           (COALESCE(e.national_responsible_email, e.metadata_json ->> 'responsible_email', '') <> ''
             OR COALESCE(e.national_responsible_name, '') <> '') AS national_contact_set,
           COALESCE(e.registration_open, false) AS registration_link_open,
           EXISTS (SELECT 1 FROM events.participants p WHERE p.event_id = e.id) AS participants_listed,
           EXISTS (SELECT 1 FROM events.attendance a WHERE a.event_id = e.id) AS attendance_recorded,
           EXISTS (SELECT 1 FROM docgen.issued_certificates c
                   WHERE c.event_id = e.id AND c.revoked_at IS NULL) AS certificates_issued,
           (SELECT 1 FROM docgen.generation_jobs j WHERE j.event_id = e.id AND j.status = 'completed' LIMIT 1)
               IS NOT NULL AS has_package,
           (SELECT j.workflow_status FROM docgen.generation_jobs j
             WHERE j.event_id = e.id AND j.status = 'completed'
             ORDER BY j.completed_at DESC NULLS LAST, j.created_at DESC LIMIT 1) AS workflow_status
    FROM events.events e
    WHERE e.id = ANY(CAST(:ids AS uuid[]))
    """
)


async def load_signals(db: AsyncSession, event_ids: list[UUID]) -> dict[str, dict[str, bool]]:
    """Condition d'auto-complétion de chaque tâche auto, par événement (une requête groupée)."""
    if not event_ids:
        return {}
    rows = (await db.execute(_SIGNALS_SQL, {"ids": [str(i) for i in event_ids]})).mappings().all()
    out: dict[str, dict[str, bool]] = {}
    for row in rows:
        wf = row["workflow_status"]
        out[row["event_id"]] = {
            "event_info_complete": bool(row["event_info_complete"]),
            "national_contact_set": bool(row["national_contact_set"]),
            "registration_link_open": bool(row["registration_link_open"]),
            "participants_listed": bool(row["participants_listed"]),
            "package_generated": bool(row["has_package"]),
            "submitted_review": wf in _SUBMITTED_OR_BEYOND,
            "procedure_review_done": wf in _REVIEWED,
            "final_validation_done": wf == "approved",
            "attendance_recorded": bool(row["attendance_recorded"]),
            "certificates_issued": bool(row["certificates_issued"]),
        }
    return out


def _due_date(event: Event, task: BaseTask) -> date | None:
    ref = event.start_date if task.anchor == "start" else (event.end_date or event.start_date)
    return ref + timedelta(days=task.offset_days) if ref else None


async def sync_event_tasks(db: AsyncSession, event: Event) -> bool:
    """Crée les tâches de base manquantes et applique l'auto-complétion.

    Ne fait pas de commit. Retourne True si quelque chose a changé en base.
    """
    from sqlalchemy import select
    from sqlalchemy.dialects.postgresql import insert

    signals = (await load_signals(db, [event.id])).get(str(event.id), {})
    rows = (await db.execute(select(EventTask).where(EventTask.event_id == event.id))).scalars().all()
    existing = {t.system_key: t for t in rows if t.system_key}
    changed = False

    missing = [t for t in BASE_TASKS if t.key not in existing]
    if missing:
        next_pos: dict[str, int] = {}
        for t in rows:
            next_pos[t.status] = max(next_pos.get(t.status, -1), t.position)
        for base in missing:
            st = "done" if signals.get(base.key) else "todo"
            next_pos[st] = next_pos.get(st, -1) + 1
            await db.execute(
                insert(EventTask)
                .values(
                    event_id=event.id, title=base.title, description=base.description, status=st,
                    position=next_pos[st], due_date=_due_date(event, base), system_key=base.key,
                )
                .on_conflict_do_nothing(index_elements=["event_id", "system_key"],
                                        index_where=text("system_key IS NOT NULL"))
            )
        changed = True
        await db.flush()
        rows = (await db.execute(select(EventTask).where(EventTask.event_id == event.id))).scalars().all()
        existing = {t.system_key: t for t in rows if t.system_key}

    for key in AUTO_KEYS:
        task = existing.get(key)
        if task is None or key not in signals:
            continue
        if signals[key] and task.status != "done":
            task.status = "done"
            changed = True
        elif not signals[key] and task.status == "done":
            task.status = "todo"
            changed = True
    return changed


async def compute_progress(db: AsyncSession, event_ids: list[UUID]) -> dict[str, tuple[int, int]]:
    """(total, done) par événement, sans écriture. Les tâches auto sont lues d'après l'état réel."""
    if not event_ids:
        return {}
    signals = await load_signals(db, event_ids)
    rows = (
        await db.execute(
            text(
                "SELECT event_id::text AS event_id, system_key, status FROM events.event_tasks "
                "WHERE event_id = ANY(CAST(:ids AS uuid[]))"
            ),
            {"ids": [str(i) for i in event_ids]},
        )
    ).mappings().all()
    tasks: dict[str, list[tuple[str | None, str]]] = {}
    for r in rows:
        tasks.setdefault(r["event_id"], []).append((r["system_key"], r["status"]))
    out: dict[str, tuple[int, int]] = {}
    for eid in map(str, event_ids):
        sig = signals.get(eid, {})
        items = tasks.get(eid)
        if not items:  # pas encore de tâches : progression virtuelle
            out[eid] = (len(BASE_TASKS), sum(1 for k in AUTO_KEYS if sig.get(k)))
            continue
        done = sum(1 for key, st in items if (sig.get(key, False) if key in AUTO_KEYS else st == "done"))
        total = len(items)
        # Tâches de base pas encore créées (rattrapage paresseux) : comptées virtuellement.
        present = {key for key, _ in items if key}
        for base in BASE_TASKS:
            if base.key not in present:
                total += 1
                done += 1 if (base.auto and sig.get(base.key)) else 0
        out[eid] = (total, done)
    return out


def percent(total: int, done: int) -> int:
    return round(done * 100 / total) if total else 0
