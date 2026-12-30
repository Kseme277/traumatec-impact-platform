"""Gestion des participants d'un événement : saisie, import par bloc, badges QR, présence, export."""

from __future__ import annotations

import asyncio
import csv
import io
import logging
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from openpyxl import Workbook
from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.scope_guard import event_scope_guard
from app.core.database import get_db
from app.models.event import Event
from app.models.participant import Attendance, Participant
from app.schemas.participant import ParticipantResponse
from app.schemas.registration import (
    AttendanceDaySummary,
    AttendanceItem,
    AttendanceListResponse,
    AttendanceParticipant,
    BadgeItem,
    BlockImportError,
    BlockImportResult,
    CheckInPayload,
    CheckInResponse,
    ManualAttendancePayload,
    ParticipantCreatePayload,
    ParticipantUpdatePayload,
    PaymentUpdatePayload,
)
from app.services.participant_registration import (
    DuplicateParticipantError,
    NewParticipant,
    create_participant,
    parse_block_file,
    refresh_participants_real,
    validate_block_row,
)
from app.services.participant_registration import find_duplicate
from app.core.config import get_settings
from app.services.badge_image import event_venue
from app.services.badge_docx import BadgeData, build_badges_docx, resolve_format
from app.services.badge_email import deliver_badge
from app.services.registration_utils import ROLE_MAP, is_valid_email, is_valid_phone, build_full_name, normalize_email, normalize_phone
from tip_common.participant_identity import participant_identity_key
from tip_common.audit import record_audit_event
from tip_common.notifications import admin_user_ids, notify_grouped
from tip_common.security import AuthenticatedUser, require_support_or_admin
from tip_common.upload_validation import read_upload_bounded

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(event_scope_guard)])

MAX_BLOCK_FILE_BYTES = 10 * 1024 * 1024
MAX_EVENT_DAYS = 366


async def _get_event(db: AsyncSession, event_id: UUID) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    return event


async def _get_participant(db: AsyncSession, event_id: UUID, participant_id: UUID) -> Participant:
    participant = await db.get(Participant, participant_id)
    if participant is None or participant.event_id != event_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant introuvable")
    return participant


def _event_days(event: Event) -> list[date]:
    if not event.start_date:
        return [event.end_date] if event.end_date else []
    end = event.end_date or event.start_date
    if end < event.start_date:
        return [event.start_date]
    count = min((end - event.start_date).days + 1, MAX_EVENT_DAYS)
    return [event.start_date + timedelta(days=i) for i in range(count)]


def _assert_day_in_event(event: Event, day: date) -> None:
    days = _event_days(event)
    if days and not (days[0] <= day <= days[-1]):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ce jour est en dehors de la période de l'événement",
        )


def _att_participant(p: Participant) -> AttendanceParticipant:
    return AttendanceParticipant(id=p.id, full_name=p.full_name, role=p.certificate_role, institution=p.hospital)


# ---------------------------------------------------------------------------
# Création / import / paiement
# ---------------------------------------------------------------------------


@router.post(
    "/{event_id}/participants",
    response_model=ParticipantResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_event_participant(
    event_id: UUID,
    payload: ParticipantCreatePayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Participant:
    event = await _get_event(db, event_id)
    email = (payload.email or "").strip()
    phone = (payload.phone or "").strip()
    if not email and not phone:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="E-mail ou téléphone requis")
    if email and not is_valid_email(email):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Adresse e-mail invalide")
    if phone and not is_valid_phone(phone):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Numéro de téléphone invalide")
    try:
        participant = await create_participant(
            db,
            event_id,
            NewParticipant(
                last_name=payload.last_name,
                first_name=payload.first_name,
                email=email or None,
                phone=phone or None,
                profession=payload.profession,
                gender=payload.gender,
                institution=payload.institution,
                certificate_role=ROLE_MAP[payload.role],
                source="manual",
                payment_status=payload.payment_status,
            ),
        )
    except DuplicateParticipantError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Déjà inscrit") from None
    await refresh_participants_real(db, event)
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.create",
        entity_type="event",
        entity_id=str(event_id),
        payload={"participant_id": str(participant.id), "actor_name": f"{user.prenom} {user.nom}".strip()},
    )
    await db.commit()
    await db.refresh(participant)
    return participant


@router.post("/{event_id}/participants/import", response_model=BlockImportResult)
async def import_participants_block(
    event_id: UUID,
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> BlockImportResult:
    event = await _get_event(db, event_id)
    name = (file.filename or "").lower()
    if not name.endswith((".csv", ".xlsx")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format non pris en charge : fichier .csv ou .xlsx requis",
        )
    content = await read_upload_bounded(file, max_bytes=MAX_BLOCK_FILE_BYTES)
    try:
        records = parse_block_file(content, file.filename or "")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:  # fichier corrompu
        logger.warning("Lecture du fichier d'import impossible : %s", type(exc).__name__)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Fichier illisible ou corrompu") from exc

    created = 0
    skipped = 0
    errors: list[BlockImportError] = []
    for record in records:
        row_no = int(record["_row"])
        data, error = validate_block_row(record)
        if data is None:
            errors.append(BlockImportError(row=row_no, reason=error or "Ligne invalide"))
            continue
        try:
            await create_participant(db, event_id, data)
            created += 1
        except DuplicateParticipantError:
            skipped += 1

    if created:
        await refresh_participants_real(db, event)
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.import_block",
        entity_type="event",
        entity_id=str(event_id),
        payload={
            "created": created,
            "skipped_duplicates": skipped,
            "errors": len(errors),
            "filename": file.filename,
            "actor_name": f"{user.prenom} {user.nom}".strip(),
        },
    )
    await db.commit()
    return BlockImportResult(created=created, skipped_duplicates=skipped, errors=errors)


@router.patch("/{event_id}/participants/{participant_id}", response_model=ParticipantResponse)
async def update_event_participant(
    event_id: UUID,
    participant_id: UUID,
    payload: ParticipantUpdatePayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Participant:
    participant = await _get_participant(db, event_id, participant_id)
    email = (payload.email or "").strip()
    phone = (payload.phone or "").strip()
    if not email and not phone:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="E-mail ou téléphone requis")
    if email and not is_valid_email(email):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Adresse e-mail invalide")
    if phone and not is_valid_phone(phone):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Numéro de téléphone invalide")
    email_norm = normalize_email(email or None)
    phone_norm = normalize_phone(phone or None)
    dup = await find_duplicate(db, event_id, email_norm=email_norm, phone_norm=phone_norm)
    if dup is not None and dup.id != participant.id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Déjà inscrit")
    full_name = build_full_name(payload.last_name, payload.first_name)
    participant.last_name = payload.last_name.strip() or None
    participant.first_name = payload.first_name.strip() or None
    participant.full_name = full_name
    participant.email = email or None
    participant.email_normalized = email_norm
    participant.phone = phone or None
    participant.phone_normalized = phone_norm
    participant.profession = (payload.profession or "").strip() or None
    participant.gender = payload.gender
    participant.hospital = (payload.institution or "").strip() or None
    participant.certificate_role = ROLE_MAP[payload.role]
    participant.identity_key = participant_identity_key(
        email=email_norm, last_name=payload.last_name, first_name=payload.first_name, full_name=full_name
    )
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.update",
        entity_type="event",
        entity_id=str(event_id),
        payload={"participant_id": str(participant_id), "actor_name": f"{user.prenom} {user.nom}".strip()},
    )
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Déjà inscrit") from None
    await db.refresh(participant)
    return participant


@router.patch("/{event_id}/participants/{participant_id}/payment", response_model=ParticipantResponse)
async def update_participant_payment(
    event_id: UUID,
    participant_id: UUID,
    payload: PaymentUpdatePayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Participant:
    participant = await _get_participant(db, event_id, participant_id)
    participant.payment_status = payload.payment_status
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.payment_update",
        entity_type="event",
        entity_id=str(event_id),
        payload={"participant_id": str(participant_id), "payment_status": payload.payment_status},
    )
    await db.commit()
    await db.refresh(participant)
    return participant


# ---------------------------------------------------------------------------
# Badges
# ---------------------------------------------------------------------------


@router.get("/{event_id}/participants/{participant_id}/badge.png")
async def participant_badge_png(
    event_id: UUID,
    participant_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    participant = await _get_participant(db, event_id, participant_id)
    if not participant.badge_code:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun code badge pour ce participant")
    event = await _get_event(db, event_id)
    from app.services.badge_email import render_participant_png

    png = await asyncio.to_thread(render_participant_png, event, participant)
    return Response(
        content=png,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=300"},
    )


DOCX_MEDIA = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _load_photo(key: str | None) -> bytes | None:
    if not key:
        return None
    from app.api.v1.participants import _photo_load

    try:
        return _photo_load(key)
    except Exception:
        logger.warning("Photo de badge illisible (%s)", key)
        return None


def _render_badges(event: Event, participants: list[Participant], fmt: str, layout: str = "sheet") -> bytes:
    venue = event_venue(event)
    data = [
        BadgeData(
            full_name=p.full_name,
            role=p.certificate_role,
            institution=p.hospital,
            badge_code=p.badge_code or "",
            first_name=p.first_name,
            last_name=p.last_name,
        )
        for p in participants
    ]
    return build_badges_docx(event, data, fmt, layout, venue)


def _docx_response(content: bytes, filename: str) -> Response:
    return Response(
        content=content,
        media_type=DOCX_MEDIA,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{event_id}/badges.docx")
async def badges_docx(
    event_id: UUID,
    participant_ids: str | None = Query(None, description="UUID séparés par des virgules"),
    role: str | None = Query(None, pattern="^(participant|apprenant|enseignant|responsable)$"),
    size: str | None = Query(None, pattern="^(cr80|large|a6)$", description="cr80 (54x85 mm) ou large (95x135 mm)"),
    layout: str = Query("sheet", pattern="^(card|sheet)$", description="card : 1 badge par page à la taille du badge ; sheet : planche A4"),
    format: str | None = Query(None, pattern="^(cr80|large|a6)$", description="Alias historique de size"),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Badges Word (.docx) : ``layout=card`` = une page par badge (taille nette, marges 0) ; ``layout=sheet`` = planche A4."""
    event = await _get_event(db, event_id)
    query = select(Participant).where(Participant.event_id == event_id, Participant.badge_code.is_not(None))
    if role:
        query = query.where(Participant.certificate_role == ROLE_MAP[role])
    if participant_ids:
        try:
            ids = [UUID(x.strip()) for x in participant_ids.split(",") if x.strip()]
        except ValueError:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="participant_ids invalide") from None
        if len(ids) > 2000:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Trop de participants")
        query = query.where(Participant.id.in_(ids))
    participants = list((await db.execute(query.order_by(Participant.certificate_role.desc(), Participant.full_name.asc()))).scalars().all())
    if not participants:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun badge à générer")
    content = await asyncio.to_thread(_render_badges, event, participants, resolve_format(size or format), layout)
    suffix = "carte" if layout == "card" else "planche"
    return _docx_response(content, f"badges-{suffix}-{event.project_number}.docx")


@router.get("/{event_id}/participants/{participant_id}/badge.docx")
async def participant_badge_docx(
    event_id: UUID,
    participant_id: UUID,
    size: str | None = Query(None, pattern="^(cr80|large|a6)$"),
    layout: str = Query("card", pattern="^(card|sheet)$"),
    format: str | None = Query(None, pattern="^(cr80|large|a6)$"),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    event = await _get_event(db, event_id)
    participant = await _get_participant(db, event_id, participant_id)
    if not participant.badge_code:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun code badge pour ce participant")
    content = await asyncio.to_thread(_render_badges, event, [participant], resolve_format(size or format or "large"), layout)
    return _docx_response(content, f"badge-{participant.badge_code}.docx")


# ---------------------------------------------------------------------------
# Envoi des badges par e-mail
# ---------------------------------------------------------------------------

MAX_BADGE_SEND = 500
SEND_BATCH = 10  # pause plus longue toutes les N envois pour ménager le serveur SMTP


class BadgeSendPayload(BaseModel):
    participant_ids: list[UUID] | None = Field(default=None, max_length=MAX_BADGE_SEND)
    role: str | None = Field(default=None, pattern="^(participant|apprenant|enseignant|responsable)$")


class BadgeSendFailure(BaseModel):
    participant_id: UUID
    full_name: str
    error: str


class BadgeSendResult(BaseModel):
    sent: int = 0
    failed: int = 0
    skipped_no_email: int = 0
    total: int = 0
    failures: list[BadgeSendFailure] = []


def _require_smtp():
    settings = get_settings()
    if not settings.smtp_enabled:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="L'envoi d'e-mails (SMTP) n'est pas activé")
    return settings


@router.post("/{event_id}/participants/{participant_id}/badge/send", response_model=BadgeSendResult)
async def send_participant_badge(
    event_id: UUID,
    participant_id: UUID,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> BadgeSendResult:
    """(Ré)envoie le badge d'un participant à son adresse e-mail."""
    event = await _get_event(db, event_id)
    participant = await _get_participant(db, event_id, participant_id)
    if not participant.badge_code:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun code badge pour ce participant")
    if not participant.email:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ce participant n'a pas d'adresse e-mail")
    settings = _require_smtp()
    try:
        await deliver_badge(settings, event, participant)
    except Exception as exc:
        logger.exception("Échec de l'envoi du badge (participant=%s)", participant_id)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Envoi impossible : {type(exc).__name__}") from None
    participant.badge_sent_at = datetime.now(timezone.utc)
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.badge_send",
        entity_type="event",
        entity_id=str(event_id),
        payload={"participant_id": str(participant_id), "actor_name": f"{user.prenom} {user.nom}".strip()},
    )
    await db.commit()
    return BadgeSendResult(sent=1, total=1)


@router.post("/{event_id}/badges/send", response_model=BadgeSendResult)
async def send_badges(
    event_id: UUID,
    payload: BadgeSendPayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> BadgeSendResult:
    """Envoi groupé : badges PNG + lien /mon-badge/:code. Sans ``participant_ids`` : tous les participants de l'événement.
    Les participants sans e-mail sont ignorés ; les envois sont espacés (pause par lot)."""
    event = await _get_event(db, event_id)
    settings = _require_smtp()
    query = select(Participant).where(Participant.event_id == event_id, Participant.badge_code.is_not(None))
    if payload.role:
        query = query.where(Participant.certificate_role == ROLE_MAP[payload.role])
    if payload.participant_ids:
        query = query.where(Participant.id.in_(payload.participant_ids))
    participants = list((await db.execute(query.order_by(Participant.full_name.asc()))).scalars().all())
    if not participants:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Aucun badge à envoyer")
    if len(participants) > MAX_BADGE_SEND:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Maximum {MAX_BADGE_SEND} badges par envoi")

    result = BadgeSendResult(total=len(participants))
    attempted = 0
    for participant in participants:
        if not participant.email:
            result.skipped_no_email += 1
            continue
        if attempted:
            await asyncio.sleep(1.0 if attempted % SEND_BATCH == 0 else 0.15)
        attempted += 1
        try:
            await deliver_badge(settings, event, participant)
        except Exception as exc:
            logger.exception("Échec de l'envoi du badge (participant=%s)", participant.id)
            result.failed += 1
            result.failures.append(BadgeSendFailure(participant_id=participant.id, full_name=participant.full_name, error=type(exc).__name__))
            continue
        participant.badge_sent_at = datetime.now(timezone.utc)
        result.sent += 1
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.badge_send_bulk",
        entity_type="event",
        entity_id=str(event_id),
        payload={
            "sent": result.sent,
            "failed": result.failed,
            "skipped_no_email": result.skipped_no_email,
            "actor_name": f"{user.prenom} {user.nom}".strip(),
        },
    )
    await db.commit()
    return result


@router.get("/{event_id}/badges", response_model=list[BadgeItem])
async def list_badges(
    event_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> list[BadgeItem]:
    await _get_event(db, event_id)
    result = await db.execute(
        select(Participant)
        .where(Participant.event_id == event_id, Participant.badge_code.is_not(None))
        .order_by(Participant.full_name.asc())
    )
    return [
        BadgeItem(
            participant_id=p.id,
            full_name=p.full_name,
            role=p.certificate_role,
            institution=p.hospital,
            badge_code=p.badge_code or "",
            has_email=bool(p.email),
            badge_sent_at=p.badge_sent_at,
        )
        for p in result.scalars().all()
    ]


# ---------------------------------------------------------------------------
# Présence
# ---------------------------------------------------------------------------


async def _notify_checkin(
    db: AsyncSession,
    event: Event,
    participant: Participant,
    actor: AuthenticatedUser,
    *,
    day: date,
    method: str,
) -> None:
    """Notification in-app (cloche + page Notifications) quand un participant est pointé présent.

    Destinataires : administrateurs, responsable de l'événement et agent qui pointe. Pour ne pas inonder la cloche pendant
    l'accueil, les pointages d'un même événement sont regroupés tant que la notification n'est pas lue (fenêtre de 10 min).
    """
    recipients = await admin_user_ids(db)
    if event.organizer_responsible_user_id:
        recipients.add(event.organizer_responsible_user_id)
    recipients.add(actor.id)  # l'agent voit aussi la trace dans sa cloche (test seul, ou plusieurs postes)

    agent = f"{actor.prenom} {actor.nom}".strip() or actor.email
    how = "à la main" if method != "scan" else "par scan"
    await notify_grouped(
        db,
        user_ids=recipients,
        type="attendance.checkin",
        group_key=str(event.id),
        title=f"{participant.full_name} est présent",
        body=f"{event.title} — pointé {how} par {agent}",
        group_title="{n} présents pointés",
        group_body=f"{event.title} — dernier : {participant.full_name} ({agent})",
        link=f"/evenements/{event.id}/presence",
        extra_payload={"event_id": str(event.id), "day": day.isoformat()},
    )


@router.post("/{event_id}/attendance/check-in", response_model=CheckInResponse)
async def check_in(
    event_id: UUID,
    payload: CheckInPayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> CheckInResponse:
    event = await _get_event(db, event_id)
    code = payload.badge_code.strip().upper()
    result = await db.execute(
        select(Participant).where(Participant.event_id == event_id, Participant.badge_code == code)
    )
    participant = result.scalar_one_or_none()
    if participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Badge inconnu pour cet événement")

    day = payload.day or datetime.now(timezone.utc).date()
    _assert_day_in_event(event, day)

    inserted = await db.execute(
        pg_insert(Attendance)
        .values(event_id=event_id, participant_id=participant.id, day=day, checked_in_by=user.id, method="scan")
        .on_conflict_do_nothing(constraint="uq_events_attendance_participant_day")
        .returning(Attendance.id)
    )
    already = inserted.scalar_one_or_none() is None
    if not already:
        await _notify_checkin(db, event, participant, user, day=day, method="scan")
        await record_audit_event(
            db,
            actor_id=user.id,
            action="attendance.check_in",
            entity_type="event",
            entity_id=str(event_id),
            payload={"participant_id": str(participant.id), "day": day.isoformat(), "method": "scan", "actor_name": f"{user.prenom} {user.nom}".strip()},
        )
    await db.commit()
    return CheckInResponse(participant=_att_participant(participant), day=day, already_checked_in=already)


@router.post("/{event_id}/attendance/manual")
async def manual_attendance(
    event_id: UUID,
    payload: ManualAttendancePayload,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    event = await _get_event(db, event_id)
    participant = await _get_participant(db, event_id, payload.participant_id)
    _assert_day_in_event(event, payload.day)
    if payload.present:
        inserted = await db.execute(
            pg_insert(Attendance)
            .values(
                event_id=event_id,
                participant_id=participant.id,
                day=payload.day,
                checked_in_by=user.id,
                method="manual",
            )
            .on_conflict_do_nothing(constraint="uq_events_attendance_participant_day")
            .returning(Attendance.id)
        )
        if inserted.scalar_one_or_none() is not None:
            await _notify_checkin(db, event, participant, user, day=payload.day, method="manual")
            await record_audit_event(
                db,
                actor_id=user.id,
                action="attendance.check_in",
                entity_type="event",
                entity_id=str(event_id),
                payload={"participant_id": str(participant.id), "day": payload.day.isoformat(), "method": "manual", "actor_name": f"{user.prenom} {user.nom}".strip()},
            )
    else:
        await db.execute(
            delete(Attendance).where(
                Attendance.participant_id == participant.id, Attendance.day == payload.day
            )
        )
    await db.commit()
    return {"participant_id": str(participant.id), "day": payload.day.isoformat(), "present": payload.present}


@router.get("/{event_id}/attendance", response_model=AttendanceListResponse)
async def list_attendance(
    event_id: UUID,
    day: date | None = Query(None),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> AttendanceListResponse:
    event = await _get_event(db, event_id)
    days = _event_days(event)
    summary: list[AttendanceDaySummary] = []
    effective_day = day

    if day is None:
        total = (
            await db.execute(
                select(func.count()).select_from(Participant).where(Participant.event_id == event_id)
            )
        ).scalar_one()
        counts = dict(
            (
                await db.execute(
                    select(Attendance.day, func.count())
                    .where(Attendance.event_id == event_id)
                    .group_by(Attendance.day)
                )
            ).all()
        )
        extra_days = sorted(d for d in counts if d not in days)
        all_days = days + extra_days
        summary = [AttendanceDaySummary(day=d, total=total, present=counts.get(d, 0)) for d in all_days]
        today = datetime.now(timezone.utc).date()
        effective_day = today if today in all_days else (all_days[0] if all_days else None)
        days = all_days

    present_map: dict[UUID, datetime] = {}
    if effective_day is not None:
        rows = await db.execute(
            select(Attendance.participant_id, Attendance.checked_in_at).where(
                Attendance.event_id == event_id, Attendance.day == effective_day
            )
        )
        present_map = {pid: at for pid, at in rows.all()}

    participants = (
        await db.execute(
            select(Participant).where(Participant.event_id == event_id).order_by(Participant.full_name.asc())
        )
    ).scalars().all()
    items = [
        AttendanceItem(
            participant_id=p.id,
            full_name=p.full_name,
            role=p.certificate_role,
            institution=p.hospital,
            present=p.id in present_map,
            checked_in_at=present_map.get(p.id),
        )
        for p in participants
    ]
    return AttendanceListResponse(day=effective_day, days=days, summary=summary, items=items)


@router.get("/{event_id}/attendance/roster")
async def attendance_roster(
    event_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Liste complète d'un événement : participant, badge, paiement, jours de présence, certificat émis."""
    event = await _get_event(db, event_id)
    has_certs = (await db.execute(text("SELECT to_regclass('docgen.issued_certificates') IS NOT NULL"))).scalar_one()
    cert_join = (
        "LEFT JOIN LATERAL (SELECT c.code, c.revoked_at FROM docgen.issued_certificates c "
        "WHERE c.event_id = p.event_id AND lower(c.full_name) = lower(p.full_name) "
        "ORDER BY c.issued_at DESC LIMIT 1) cert ON TRUE"
        if has_certs
        else "LEFT JOIN LATERAL (SELECT NULL::text AS code, NULL::timestamptz AS revoked_at) cert ON TRUE"
    )
    rows = (
        await db.execute(
            text(
                f"""
                SELECT p.id, p.full_name, p.certificate_role AS role, p.hospital AS institution, p.email, p.phone,
                       p.gender, p.payment_status, p.badge_code, p.badge_sent_at,
                       COALESCE(att.days, 0) AS days_present, att.last_at,
                       cert.code AS certificate_code, (cert.revoked_at IS NOT NULL) AS certificate_revoked
                FROM events.participants p
                LEFT JOIN (SELECT participant_id, COUNT(*) AS days, MAX(checked_in_at) AS last_at
                           FROM events.attendance WHERE event_id = :e GROUP BY participant_id) att
                       ON att.participant_id = p.id
                {cert_join}
                WHERE p.event_id = :e
                ORDER BY p.full_name
                """
            ),
            {"e": event_id},
        )
    ).mappings().all()
    return {
        "days_count": len(_event_days(event)),
        "items": [
            {
                **{k: (str(v) if k == "id" else v) for k, v in dict(r).items() if k not in {"badge_sent_at", "last_at"}},
                "badge_sent_at": r["badge_sent_at"].isoformat() if r["badge_sent_at"] else None,
                "last_checkin": r["last_at"].isoformat() if r["last_at"] else None,
            }
            for r in rows
        ],
    }


@router.get("/{event_id}/attendance/stats")
async def attendance_stats(
    event_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Métriques d'un événement : inscrits, présents par jour / rôle / institution, qui a pointé, rythme d'arrivée."""
    event = await _get_event(db, event_id)
    p = {"e": event_id}

    async def rows(sql: str) -> list[dict]:
        return [dict(r) for r in (await db.execute(text(sql), p)).mappings().all()]

    total = (await rows("SELECT COUNT(*) AS n FROM events.participants WHERE event_id = :e"))[0]["n"]
    days = _event_days(event)
    per_day = {r["day"]: r["n"] for r in await rows(
        "SELECT day, COUNT(*) AS n FROM events.attendance WHERE event_id = :e GROUP BY day")}
    sessions = {r["day"]: r["n"] for r in await rows(
        "SELECT day, COUNT(*) AS n FROM events.event_presentations WHERE event_id = :e GROUP BY day")}
    all_days = sorted(set(days) | set(per_day))
    by_day = [
        {
            "day": d.isoformat(),
            "present": per_day.get(d, 0),
            "total": total,
            "rate": round(100 * per_day.get(d, 0) / total, 1) if total else 0.0,
            "sessions": sessions.get(d, 0),
        }
        for d in all_days
    ]

    unique = (await rows(
        "SELECT COUNT(DISTINCT participant_id) AS n FROM events.attendance WHERE event_id = :e"))[0]["n"]
    n_days = max(len(days), 1)
    all_days_present = (await rows(
        "SELECT COUNT(*) AS n FROM (SELECT participant_id FROM events.attendance WHERE event_id = :e "
        "GROUP BY participant_id HAVING COUNT(DISTINCT day) >= " + str(n_days) + ") t"))[0]["n"]

    by_role = await rows(
        """SELECT p.certificate_role AS key, COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM events.attendance a WHERE a.participant_id = p.id)) AS present
           FROM events.participants p WHERE p.event_id = :e GROUP BY p.certificate_role ORDER BY total DESC""")
    by_gender = await rows(
        """SELECT COALESCE(NULLIF(p.gender, ''), '?') AS key, COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM events.attendance a WHERE a.participant_id = p.id)) AS present
           FROM events.participants p WHERE p.event_id = :e GROUP BY 1 ORDER BY total DESC""")
    by_institution = await rows(
        """SELECT COALESCE(NULLIF(TRIM(p.hospital), ''), '—') AS key, COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM events.attendance a WHERE a.participant_id = p.id)) AS present
           FROM events.participants p WHERE p.event_id = :e GROUP BY 1 ORDER BY total DESC, key LIMIT 8""")
    payment = {r["key"]: r["n"] for r in await rows(
        "SELECT payment_status AS key, COUNT(*) AS n FROM events.participants WHERE event_id = :e GROUP BY 1")}
    methods = {r["key"]: r["n"] for r in await rows(
        "SELECT method AS key, COUNT(*) AS n FROM events.attendance WHERE event_id = :e GROUP BY 1")}
    scanners = await rows(
        """SELECT a.checked_in_by AS user_id,
                  COALESCE(NULLIF(TRIM(CONCAT(u.prenom, ' ', u.nom)), ''), 'Inconnu') AS name,
                  COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE a.method = 'scan') AS scans,
                  COUNT(*) FILTER (WHERE a.method <> 'scan') AS manual,
                  MAX(a.checked_in_at) AS last_at
           FROM events.attendance a LEFT JOIN identity.utilisateurs u ON u.id = a.checked_in_by
           WHERE a.event_id = :e GROUP BY a.checked_in_by, u.prenom, u.nom ORDER BY total DESC""")
    hourly = await rows(
        """SELECT EXTRACT(HOUR FROM checked_in_at AT TIME ZONE 'UTC')::int AS hour, COUNT(*) AS n
           FROM events.attendance WHERE event_id = :e GROUP BY 1 ORDER BY 1""")
    bounds = (await rows(
        "SELECT MIN(checked_in_at) AS first_at, MAX(checked_in_at) AS last_at FROM events.attendance WHERE event_id = :e"))[0]

    return {
        "total": total,
        "present_unique": unique,
        "present_all_days": all_days_present,
        "days_count": len(days),
        "rate": round(100 * unique / total, 1) if total else 0.0,
        "by_day": by_day,
        "by_role": by_role,
        "by_gender": by_gender,
        "by_institution": by_institution,
        "payment": payment,
        "methods": methods,
        "scanners": [
            {**r, "last_at": r["last_at"].isoformat() if r["last_at"] else None} for r in scanners
        ],
        "hourly": hourly,
        "first_checkin": bounds["first_at"].isoformat() if bounds["first_at"] else None,
        "last_checkin": bounds["last_at"].isoformat() if bounds["last_at"] else None,
        "sessions_total": sum(sessions.values()),
    }


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

_EXPORT_HEADERS = ["Nom", "Prénom", "E-mail", "Téléphone", "Profession", "Genre", "Institution", "Rôle", "Paiement", "Code badge"]


def _safe_cell(value: str | None) -> str:
    """Neutralise l'injection de formules dans Excel/CSV."""
    text = value or ""
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/{event_id}/participants/export")
async def export_participants(
    event_id: UUID,
    format: str = Query("csv", pattern="^(csv|xlsx)$"),
    role: str | None = Query(None, pattern="^(participant|apprenant|enseignant|responsable)$"),
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await _get_event(db, event_id)
    query = select(Participant).where(Participant.event_id == event_id)
    if role:
        query = query.where(Participant.certificate_role == ROLE_MAP[role])
    participants = (await db.execute(query.order_by(Participant.full_name.asc()))).scalars().all()
    # Export de données personnelles : toujours tracé (qui, quel événement, combien de personnes).
    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.export",
        entity_type="event",
        entity_id=str(event_id),
        payload={"format": format, "role": role, "count": len(participants), "actor_name": f"{user.prenom} {user.nom}".strip()},
    )
    await db.commit()

    rows = [
        [
            _safe_cell(p.last_name or p.full_name),
            _safe_cell(p.first_name),
            _safe_cell(p.email),
            _safe_cell(p.phone),
            _safe_cell(p.profession),
            p.gender or "",
            _safe_cell(p.hospital),
            p.certificate_role,
            p.payment_status,
            p.badge_code or "",
        ]
        for p in participants
    ]
    stem = "enseignants" if role == "enseignant" else "participants"
    if format == "xlsx":
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = stem.capitalize()
        sheet.append(_EXPORT_HEADERS)
        for row in rows:
            sheet.append(row)
        buffer = io.BytesIO()
        workbook.save(buffer)
        return Response(
            content=buffer.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{stem}.xlsx"'},
        )
    out = io.StringIO()
    writer = csv.writer(out, delimiter=";")
    writer.writerow(_EXPORT_HEADERS)
    writer.writerows(rows)
    return Response(
        content=("﻿" + out.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{stem}.csv"'},
    )
