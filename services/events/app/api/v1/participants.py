import logging
import math
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import extract, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.api.scope_guard import event_scope_guard
from app.core.database import get_db
from app.models.event import Event
from app.models.participant import Attendance, Participant
from app.schemas.registration import ActivityDay, ActivityEvent, ParticipantActivityResponse
from app.schemas.participant import (
    ParticipantDetailResponse,
    ParticipantEventHistoryItem,
    ParticipantImportResult,
    ParticipantListResponse,
    ParticipantSearchItem,
    ParticipantSearchResponse,
    ParticipantResponse,
    ParticipantStatsResponse,
)
from app.services.participant_import import (
    REGISTRATION_COLUMNS_HELP,
    build_participant_import_template_xlsx,
    parse_registration_workbook,
)
from app.services.registration_utils import normalize_email, normalize_phone
from app.services.teacher_sync import sync_teacher_from_import_row
from tip_common.audit import record_audit_event
from tip_common.participant_identity import dedupe_participant_records, participant_identity_key
from tip_common.redis_cache import invalidate_prefix
from tip_common.event_scope import scopes_events_to_organizer
from tip_common.security import AuthenticatedUser, require_support_or_admin
from tip_common.storage import get_object_storage
from tip_common.upload_validation import read_upload_bounded, read_validated_excel

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(event_scope_guard)])

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100


@router.get("/import-template")
async def download_participant_import_template(
    _: AuthenticatedUser = Depends(require_support_or_admin),
) -> Response:
    content = build_participant_import_template_xlsx()
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="tip-import-participants-certificats.xlsx"'},
    )


@router.get("/search", response_model=ParticipantSearchResponse)
async def search_participants(
    q: str | None = Query(None, max_length=200),
    role: str | None = Query(None, pattern="^(participant|enseignant|responsable)$"),
    event_id: UUID | None = Query(None),
    country: str | None = Query(None, max_length=128),
    year: int | None = Query(None, ge=1900, le=2200),
    payment_status: str | None = Query(None, pattern="^(not_required|pending|paid)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=MAX_PAGE_SIZE),
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantSearchResponse:
    """Recherche globale paginée (déclarée avant /{participant_id})."""
    filters = []
    if scopes_events_to_organizer(user):  # support : uniquement les événements dont il est responsable
        filters.append(Event.organizer_responsible_user_id == user.id)
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            or_(
                func.lower(Participant.full_name).like(pattern),
                func.lower(func.coalesce(Participant.first_name, "")).like(pattern),
                func.lower(func.coalesce(Participant.last_name, "")).like(pattern),
                func.lower(func.coalesce(Participant.email, "")).like(pattern),
                func.lower(func.coalesce(Participant.phone, "")).like(pattern),
                func.lower(func.coalesce(Participant.hospital, "")).like(pattern),
            )
        )
    if role:
        filters.append(Participant.certificate_role == role)
    if event_id:
        filters.append(Participant.event_id == event_id)
    if country and country.strip():
        filters.append(func.lower(Event.country) == country.strip().lower())
    if year:
        filters.append(extract("year", Event.start_date) == year)
    if payment_status:
        filters.append(Participant.payment_status == payment_status)

    total = (
        await db.execute(
            select(func.count()).select_from(Participant).join(Event, Event.id == Participant.event_id).where(*filters)
        )
    ).scalar_one()
    rows = (
        await db.execute(
            select(Participant, Event)
            .join(Event, Event.id == Participant.event_id)
            .where(*filters)
            .order_by(Participant.full_name.asc(), Participant.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    items = [
        ParticipantSearchItem(
            id=p.id,
            event_id=p.event_id,
            full_name=p.full_name,
            first_name=p.first_name,
            last_name=p.last_name,
            email=p.email,
            phone=p.phone,
            profession=p.profession,
            gender=p.gender,
            institution=p.hospital,
            has_photo=bool(p.photo_key),
            role=p.certificate_role,
            payment_status=p.payment_status,
            badge_code=p.badge_code,
            badge_sent_at=p.badge_sent_at,
            event_title=ev.title,
            event_country=ev.country,
            event_start_date=ev.start_date,
            event_end_date=ev.end_date,
        )
        for p, ev in rows
    ]
    return ParticipantSearchResponse(items=items, total=total, page=page, page_size=page_size)


async def _invalidate_participant_cache() -> None:
    settings = get_settings()
    if settings.cache_enabled:
        await invalidate_prefix(settings.redis_url, "tip:events:participants:")


def _participant_search_filter(query: str):
    pattern = f"%{query.strip().lower()}%"
    return or_(
        func.lower(Participant.full_name).like(pattern),
        func.lower(func.coalesce(Participant.email, "")).like(pattern),
        func.lower(func.coalesce(Participant.hospital, "")).like(pattern),
        func.lower(func.coalesce(Participant.last_name, "")).like(pattern),
        func.lower(func.coalesce(Participant.first_name, "")).like(pattern),
    )


@router.get("/events/{event_id}", response_model=ParticipantListResponse)
async def list_participants(
    event_id: UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    q: str | None = Query(None, max_length=200),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantListResponse:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")

    filters = [Participant.event_id == event_id]
    if q and q.strip():
        filters.append(_participant_search_filter(q))

    total = (
        await db.execute(select(func.count()).select_from(Participant).where(*filters))
    ).scalar_one()

    total_pages = max(1, math.ceil(total / page_size)) if total else 1
    safe_page = min(page, total_pages)
    offset = (safe_page - 1) * page_size

    result = await db.execute(
        select(Participant)
        .where(*filters)
        .order_by(Participant.full_name.asc())
        .offset(offset)
        .limit(page_size)
    )
    items = list(result.scalars().all())
    return ParticipantListResponse(
        items=[ParticipantResponse.model_validate(p, from_attributes=True) for p in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/events/{event_id}/stats", response_model=ParticipantStatsResponse)
async def participant_stats(
    event_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantStatsResponse:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")

    total = (
        await db.execute(
            select(func.count()).select_from(Participant).where(Participant.event_id == event_id)
        )
    ).scalar_one()
    participants_count = (
        await db.execute(
            select(func.count())
            .select_from(Participant)
            .where(Participant.event_id == event_id, Participant.certificate_role == "participant")
        )
    ).scalar_one()
    enseignants_count = (
        await db.execute(
            select(func.count())
            .select_from(Participant)
            .where(Participant.event_id == event_id, Participant.certificate_role == "enseignant")
        )
    ).scalar_one()
    with_email = (
        await db.execute(
            select(func.count())
            .select_from(Participant)
            .where(
                Participant.event_id == event_id,
                Participant.email.is_not(None),
                Participant.email != "",
            )
        )
    ).scalar_one()
    last_imported = (
        await db.execute(
            select(func.max(Participant.imported_at)).where(Participant.event_id == event_id)
        )
    ).scalar_one()

    source_title = None
    certificate_title = None
    if event.certificate_context_json and isinstance(event.certificate_context_json, dict):
        source_title = event.certificate_context_json.get("source_event_title")
        certificate_title = event.certificate_context_json.get("title_formatted")

    return ParticipantStatsResponse(
        total=total,
        participants=participants_count,
        enseignants=enseignants_count,
        with_email=with_email,
        last_imported_at=last_imported,
        source_event_title=source_title,
        certificate_title_formatted=certificate_title,
    )


MAX_PHOTO_BYTES = 3 * 1024 * 1024
_PHOTO_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def _sniff_image(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _photo_save(key: str, data: bytes, content_type: str) -> None:
    settings = get_settings()
    if settings.storage_backend.lower() == "minio":
        get_object_storage(settings).upload_bytes(key, data, content_type=content_type)
        return
    path = settings.storage_root / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def _photo_load(key: str) -> bytes:
    settings = get_settings()
    if settings.storage_backend.lower() == "minio":
        return get_object_storage(settings).download_bytes(key)
    return (settings.storage_root / key).read_bytes()


@router.post("/{participant_id}/photo", response_model=ParticipantResponse)
async def upload_participant_photo(
    participant_id: UUID,
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Participant:
    participant = await db.get(Participant, participant_id)
    if participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant introuvable")
    data = await read_upload_bounded(file, max_bytes=MAX_PHOTO_BYTES)
    content_type = _sniff_image(data)
    if content_type is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image invalide : formats acceptés JPEG, PNG ou WebP",
        )
    key = f"uploads/participants/{participant.event_id}/{participant.id}.{_PHOTO_TYPES[content_type]}"
    try:
        _photo_save(key, data, content_type)
    except Exception:
        logger.exception("Échec de l'enregistrement de la photo du participant %s", participant_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail="Stockage de la photo indisponible"
        ) from None
    participant.photo_key = key
    await db.commit()
    await db.refresh(participant)
    return participant


@router.get("/{participant_id}/photo")
async def get_participant_photo(
    participant_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    participant = await db.get(Participant, participant_id)
    if participant is None or not participant.photo_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo introuvable")
    try:
        data = _photo_load(participant.photo_key)
    except Exception:
        logger.warning("Photo introuvable dans le stockage (participant %s)", participant_id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo introuvable") from None
    return Response(
        content=data,
        media_type=_sniff_image(data) or "application/octet-stream",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/{participant_id}/activity", response_model=ParticipantActivityResponse)
async def participant_activity(
    participant_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantActivityResponse:
    participant = await db.get(Participant, participant_id)
    if participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant introuvable")

    if participant.email_normalized:
        match = Participant.email_normalized == participant.email_normalized
    else:
        match = Participant.id == participant.id
    rows = (
        await db.execute(
            select(Participant, Event)
            .join(Event, Event.id == Participant.event_id)
            .where(match)
            .order_by(Event.start_date.desc().nullslast(), Event.title.asc())
        )
    ).all()

    participant_ids = [p.id for p, _ in rows]
    att_rows = (
        await db.execute(
            select(Attendance.participant_id, Attendance.day, Attendance.checked_in_at)
            .where(Attendance.participant_id.in_(participant_ids))
            .order_by(Attendance.day.asc())
        )
    ).all()
    by_participant: dict[UUID, dict] = {}
    for pid, day, at in att_rows:
        by_participant.setdefault(pid, {})[day] = at

    events: list[ActivityEvent] = []
    for p, ev in rows:
        present = by_participant.get(p.id, {})
        days_list = []
        if ev.start_date:
            end = ev.end_date if ev.end_date and ev.end_date >= ev.start_date else ev.start_date
            days_list = [ev.start_date + timedelta(days=i) for i in range(min((end - ev.start_date).days + 1, 366))]
        all_days = sorted(set(days_list) | set(present))
        days = [ActivityDay(day=d, present=d in present, checked_in_at=present.get(d)) for d in all_days]
        events.append(
            ActivityEvent(
                event_id=ev.id,
                participant_id=p.id,
                title=ev.title,
                project_number=ev.project_number,
                city=ev.city,
                country=ev.country,
                start_date=ev.start_date,
                end_date=ev.end_date,
                role=p.certificate_role,
                payment_status=p.payment_status,
                days=days,
                present_days=len(present),
                total_days=len(all_days),
            )
        )
    return ParticipantActivityResponse(
        participant_id=participant.id,
        full_name=participant.full_name,
        email=participant.email,
        events=events,
    )


@router.get("/{participant_id}", response_model=ParticipantDetailResponse)
async def get_participant_detail(
    participant_id: UUID,
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantDetailResponse:
    participant = await db.get(Participant, participant_id)
    if participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant introuvable")

    identity_key = participant.identity_key or participant_identity_key(
        email=participant.email,
        last_name=participant.last_name,
        first_name=participant.first_name,
        full_name=participant.full_name,
    )

    history_result = await db.execute(
        select(Participant, Event)
        .join(Event, Event.id == Participant.event_id)
        .where(Participant.identity_key == identity_key)
        .order_by(Event.start_date.desc().nullslast(), Participant.full_name.asc())
    )
    history_rows = history_result.all()

    events = [
        ParticipantEventHistoryItem(
            event_id=event.id,
            participant_id=row_participant.id,
            project_number=event.project_number,
            title=event.title,
            start_date=event.start_date,
            end_date=event.end_date,
            city=event.city,
            country=event.country,
            certificate_role=row_participant.certificate_role,
        )
        for row_participant, event in history_rows
    ]

    return ParticipantDetailResponse(
        participant=ParticipantResponse.model_validate(participant, from_attributes=True),
        events_participated_count=len(events),
        events=events,
    )


@router.post("/events/{event_id}/import", response_model=ParticipantImportResult)
async def import_participants(
    event_id: UUID,
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> ParticipantImportResult:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")

    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Format Excel (.xlsx) requis. {REGISTRATION_COLUMNS_HELP}",
        )

    content = await read_validated_excel(file)
    try:
        parsed_rows, warnings, source_event_title = parse_registration_workbook(
            content,
            expected_event={
                "title": event.title,
                "project_number": event.project_number,
                "start_date": event.start_date,
                "end_date": event.end_date,
                "city": event.city,
                "country": event.country,
            },
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    rows, duplicate_in_file_count = dedupe_participant_records(parsed_rows)
    identity_keys = [row["identity_key"] for row in rows]

    known_from_other_events_count = 0
    if identity_keys:
        known_from_other_events_count = (
            await db.execute(
                select(func.count(func.distinct(Participant.identity_key))).where(
                    Participant.identity_key.in_(identity_keys),
                    Participant.event_id != event_id,
                )
            )
        ).scalar_one()

    existing_result = await db.execute(
        select(Participant.identity_key).where(Participant.event_id == event_id)
    )
    existing_in_event_keys = {key for key in existing_result.scalars().all() if key}
    used_norms_result = await db.execute(
        select(Participant.email_normalized, Participant.phone_normalized).where(
            Participant.event_id == event_id
        )
    )
    used_emails: set[str] = set()
    used_phones: set[str] = set()
    for used_email, used_phone in used_norms_result.all():
        if used_email:
            used_emails.add(used_email)
        if used_phone:
            used_phones.add(used_phone)

    enseignants = 0
    participants_count = 0
    already_in_event_count = 0
    imported = 0
    teachers_synced = 0

    for row in rows:
        if row["identity_key"] in existing_in_event_keys:
            already_in_event_count += 1
            continue

        if row["certificate_role"] == "enseignant":
            enseignants += 1
        else:
            participants_count += 1
        email_norm = normalize_email(row.get("email"))
        if email_norm in used_emails:
            email_norm = None  # doublon historique : on évite de violer l'index unique
        elif email_norm:
            used_emails.add(email_norm)
        phone_norm = normalize_phone(row.get("phone"))
        if phone_norm in used_phones:
            phone_norm = None
        elif phone_norm:
            used_phones.add(phone_norm)
        db.add(
            Participant(
                event_id=event_id,
                email_normalized=email_norm,
                phone=(row.get("phone") or None),
                phone_normalized=phone_norm,
                registration_source="import",
                full_name=row["full_name"],
                last_name=row.get("last_name"),
                first_name=row.get("first_name"),
                hospital=row.get("hospital"),
                email=row.get("email"),
                statut=row.get("statut"),
                certificate_role=row["certificate_role"],
                identity_key=row["identity_key"],
                row_number=row.get("row_number"),
                registration_meta=row.get("registration_meta") or None,
            )
        )
        imported += 1
        existing_in_event_keys.add(row["identity_key"])

        if row["certificate_role"] == "enseignant":
            await sync_teacher_from_import_row(db, event_id, row)
            teachers_synced += 1

    if duplicate_in_file_count > 0:
        warnings.append(
            f"{duplicate_in_file_count} doublon(s) ignoré(s) dans le fichier (même e-mail ou même nom)."
        )
    if already_in_event_count > 0:
        warnings.append(
            f"{already_in_event_count} participant(s) déjà inscrit(s) à cet événement — ignoré(s)."
        )
    if known_from_other_events_count > 0:
        warnings.append(
            f"{known_from_other_events_count} participant(s) déjà présent(s) sur d'autres événements "
            "(historique conservé pour le détail participant)."
        )
    if teachers_synced > 0:
        warnings.append(
            f"{teachers_synced} enseignant(s) synchronisé(s) vers le référentiel "
            "(Administration → Référentiels → Enseignants)."
        )

    ctx = dict(event.certificate_context_json or {})
    ctx["source_event_title"] = source_event_title
    ctx["title_formatted"] = None
    ctx["last_import_filename"] = file.filename
    event.certificate_context_json = ctx
    total_in_event = (
        await db.execute(
            select(func.count()).select_from(Participant).where(Participant.event_id == event_id)
        )
    ).scalar_one()
    event.participants_real = total_in_event

    await record_audit_event(
        db,
        actor_id=user.id,
        action="participant.import",
        entity_type="event",
        entity_id=str(event_id),
        payload={
            "count": imported,
            "duplicate_in_file_count": duplicate_in_file_count,
            "already_in_event_count": already_in_event_count,
            "known_from_other_events_count": known_from_other_events_count,
            "filename": file.filename,
            "actor_name": f"{user.prenom} {user.nom}".strip(),
            "enseignants_count": enseignants,
            "participants_count": participants_count,
            "teachers_synced_count": teachers_synced,
            "total_in_event": total_in_event,
        },
    )
    await db.commit()
    await _invalidate_participant_cache()

    return ParticipantImportResult(
        imported_count=imported,
        skipped_count=duplicate_in_file_count + already_in_event_count,
        duplicate_in_file_count=duplicate_in_file_count,
        already_in_event_count=already_in_event_count,
        known_from_other_events_count=known_from_other_events_count,
        enseignants_count=enseignants,
        participants_count=participants_count,
        teachers_synced_count=teachers_synced,
        source_event_title=source_event_title,
        warnings=warnings,
    )
