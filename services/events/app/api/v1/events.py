from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select, text
from sqlalchemy.orm import load_only
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.project_status import (
    normalize_project_status,
    project_status_filter_values,
)
from app.core.config import get_settings
from app.core.database import get_db
from app.models.event import Event
from app.services.event_task_service import compute_progress, percent, sync_event_tasks
from app.models.teacher import EventTeacher, Teacher
from app.schemas.event import (
    DashboardFinancialStats,
    DashboardParticipantsStats,
    DashboardStatsResponse,
    EventCreate,
    EventListResponse,
    EventRegistrationUpdate,
    EventResponse,
    EventUpdate,
    InferredEventPackage,
)
from app.schemas.teacher import TeacherResponse
from tip_common.audit import record_audit_event
from tip_common.package_types import describe_inferred_event_package
from tip_common.redis_cache import cached_call, invalidate_prefix
from tip_common.security import AuthenticatedUser, get_current_user, require_admin, require_support_or_admin
from tip_common.event_rules import (
    assert_event_dates_editable,
    filter_update_payload_for_role,
    get_event_workflow_status,
    validate_event_dates,
)
from tip_common.event_readiness import is_event_ready_for_generation
from tip_common.event_scope import assert_event_access, scopes_events_to_organizer
from tip_common.notifications import notify_users_with_role

router = APIRouter()


async def _invalidate_events_cache() -> None:
    settings = get_settings()
    if not settings.cache_enabled:
        return
    await invalidate_prefix(settings.redis_url, "tip:events:")
    await invalidate_prefix(settings.redis_url, "tip:analytics:")


def _event_payload_for_classify(event: Event) -> dict:
    return {
        "preparation_theme": event.preparation_theme,
        "event_type": event.event_type,
        "title": event.title,
        "start_date": event.start_date,
        "end_date": event.end_date,
        "metadata_json": event.metadata_json,
    }


def _apply_latest_package_meta(updates: dict, latest_package: dict | None) -> None:
    if latest_package is None:
        return
    updates["latest_package_workflow"] = latest_package["workflow_status"]
    updates["latest_package_job_id"] = UUID(latest_package["job_id"])
    updates["latest_package_zip_available"] = latest_package["zip_available"]
    updates["latest_package_zip_filename"] = latest_package["zip_filename"]


def _apply_progress(updates: dict, progress: tuple[int, int] | None) -> None:
    if progress is None:
        return
    total, done = progress
    updates.update(tasks_total=total, tasks_done=done, progress_percent=percent(total, done))


def _slim_list_metadata(metadata: dict | None) -> dict | None:
    """Retire le snapshot Excel (très volumineux) des réponses liste."""
    if not metadata:
        return metadata
    if "excel" not in metadata:
        return metadata
    slim = {key: value for key, value in metadata.items() if key != "excel"}
    return slim or None


def _slim_inferred_for_list(inferred: dict | None) -> dict | None:
    """Liste : garder le type/thème, sans package_candidates (payload trop lourd)."""
    if not inferred:
        return None
    return {
        key: value
        for key, value in inferred.items()
        if key != "package_candidates"
    }


def _event_to_response(
    event: Event,
    teachers: list[Teacher] | None = None,
    *,
    latest_package: dict | None = None,
    progress: tuple[int, int] | None = None,
    slim_metadata: bool = False,
    slim_inferred: bool = False,
) -> EventResponse:
    response = EventResponse.model_validate(event)
    if slim_metadata:
        response.metadata_json = _slim_list_metadata(response.metadata_json)
    teacher_items = [TeacherResponse.model_validate(t) for t in (teachers or [])]
    inferred = describe_inferred_event_package(**_event_payload_for_classify(event))
    if slim_inferred:
        inferred = _slim_inferred_for_list(inferred)
    updates: dict = {"teachers": teacher_items}
    _apply_latest_package_meta(updates, latest_package)
    _apply_progress(updates, progress)
    if inferred:
        updates["inferred_package"] = InferredEventPackage.model_validate(inferred)
        return response.model_copy(update=updates)
    return response.model_copy(update=updates)


async def _load_event_teachers(db: AsyncSession, event_id: UUID) -> list[Teacher]:
    result = await db.execute(
        select(Teacher)
        .join(EventTeacher, EventTeacher.teacher_id == Teacher.id)
        .where(EventTeacher.event_id == event_id)
        .order_by(Teacher.last_name, Teacher.first_name)
    )
    return list(result.scalars().all())


async def _sync_event_teachers(db: AsyncSession, event_id: UUID, teacher_ids: list[UUID]) -> None:
    await db.execute(delete(EventTeacher).where(EventTeacher.event_id == event_id))
    for teacher_id in teacher_ids:
        teacher = await db.get(Teacher, teacher_id)
        if teacher is None or not teacher.is_active:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Enseignant introuvable ou inactif : {teacher_id}",
            )
        db.add(EventTeacher(event_id=event_id, teacher_id=teacher_id))


async def _event_to_response_async(event: Event, db: AsyncSession) -> EventResponse:
    """Inférence enrichie (NVIDIA si clé API) pour la fiche événement."""
    from tip_common.nvidia_event_classifier import classify_event_package

    teachers = await _load_event_teachers(db, event.id)
    package_meta = await _load_latest_package_meta(db, [event.id])
    progress = await compute_progress(db, [event.id])
    response = EventResponse.model_validate(event)
    teacher_items = [TeacherResponse.model_validate(t) for t in teachers]
    inferred = await classify_event_package(_event_payload_for_classify(event))
    updates: dict = {"teachers": teacher_items}
    _apply_progress(updates, progress.get(str(event.id)))
    _apply_latest_package_meta(updates, package_meta.get(str(event.id)))
    updates["online_registrations_count"] = int(
        (
            await db.execute(
                text("SELECT count(*) FROM events.participants WHERE event_id = :e AND registration_source = 'public'"),
                {"e": event.id},
            )
        ).scalar_one()
    )
    if inferred:
        updates["inferred_package"] = InferredEventPackage.model_validate(inferred)
    return response.model_copy(update=updates)


def _event_overlaps_year(start: date, end: date, year: int) -> bool:
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    return start <= year_end and end >= year_start


def _to_float(value: Decimal | None) -> float:
    if value is None:
        return 0.0
    return float(value)


def _chart_label(value: str | None, default: str) -> str:
    if value is None:
        return default
    label = str(value).strip()
    if not label or label.lower() in {"nan", "none", "null", "undefined"}:
        return default
    return label


def _top_region_counts(by_region: dict[str, int], limit: int = 12) -> dict[str, int]:
    sorted_items = sorted(by_region.items(), key=lambda item: item[1], reverse=True)
    return dict(sorted_items[:limit])


def _apply_update(event: Event, payload: EventUpdate) -> None:
    data = payload.model_dump(exclude_unset=True)
    data.pop("teacher_ids", None)
    for non_null_key in ("registration_open", "registration_paid", "registration_currency"):
        if non_null_key in data and data[non_null_key] is None:
            data.pop(non_null_key)
    contact_patch: dict[str, str] = {}
    for contact_key in ("responsible_email", "responsible_phone"):
        if contact_key in data:
            value = data.pop(contact_key)
            if value is not None:
                contact_patch[contact_key] = str(value).strip()
    if contact_patch:
        meta = dict(event.metadata_json or {})
        meta.update(contact_patch)
        event.metadata_json = meta
    if "package_type_override" in data:
        override = data.pop("package_type_override")
        meta = dict(event.metadata_json or {})
        if override:
            meta["package_type_override"] = str(override).strip().upper().replace("-", "_")
        else:
            meta.pop("package_type_override", None)
        event.metadata_json = meta
    for key, value in data.items():
        setattr(event, key, value)

    if any(
        key in data
        for key in ("national_responsible_email", "national_responsible_phone", "national_responsible_name")
    ):
        meta = dict(event.metadata_json or {})
        if event.national_responsible_email:
            meta["responsible_email"] = event.national_responsible_email
        if event.national_responsible_phone:
            meta["responsible_phone"] = event.national_responsible_phone
        event.metadata_json = meta


_EVENT_SORT_COLUMNS = {
    "start_date": Event.start_date,
    "title": Event.title,
    "project_number": Event.project_number,
    "country": Event.country,
    "city": Event.city,
    "amount_chf": Event.amount_chf,
    "project_status": Event.project_status,
    "responsible_person": Event.responsible_person,
    "created_at": Event.created_at,
}


def _apply_event_sort(query, sort_by: str | None, sort_dir: str | None):
    column = _EVENT_SORT_COLUMNS.get((sort_by or "start_date").strip(), Event.start_date)
    direction = (sort_dir or "desc").strip().lower()
    if direction == "asc":
        return query.order_by(column.asc().nullslast(), Event.created_at.desc())
    return query.order_by(column.desc().nullslast(), Event.created_at.desc())


async def _notify_admins_if_event_ready(
    db: AsyncSession,
    event: Event,
    *,
    actor: AuthenticatedUser,
) -> None:
    if event.generation_ready_notified_at is not None:
        return
    payload = {
        "project_number": event.project_number,
        "title": event.title,
        "country": event.country,
        "city": event.city,
        "region": event.region,
        "event_type": event.event_type,
        "preparation_theme": event.preparation_theme,
        "responsible_person": event.responsible_person,
        "national_responsible_name": event.national_responsible_name,
        "national_responsible_email": event.national_responsible_email,
        "national_responsible_phone": event.national_responsible_phone,
        "organizer_responsible_user_id": event.organizer_responsible_user_id,
        "metadata_json": event.metadata_json,
    }
    if not is_event_ready_for_generation(payload):
        return

    organizer_label = f"{actor.prenom} {actor.nom}".strip()
    if event.organizer_responsible_user_id and event.organizer_responsible_user_id != actor.id:
        org = await db.execute(
            text("SELECT prenom, nom FROM identity.utilisateurs WHERE id = :id"),
            {"id": event.organizer_responsible_user_id},
        )
        row = org.one_or_none()
        if row:
            organizer_label = f"{row.prenom} {row.nom}".strip()

    title = f"Événement prêt — {event.project_number}"
    body = (
        f"L'événement « {event.title} » géré par {organizer_label} "
        "est complet et peut être généré."
    )
    await notify_users_with_role(
        db,
        role="administrateur",
        type="event.ready_for_generation",
        title=title,
        body=body,
        link=f"/evenements/{event.id}",
        payload={"event_id": str(event.id), "project_number": event.project_number},
        exclude_user_id=actor.id if actor.is_admin else None,
    )
    event.generation_ready_notified_at = datetime.now(timezone.utc)


async def _load_latest_package_meta(db: AsyncSession, event_ids: list[UUID]) -> dict[str, dict]:
    if not event_ids:
        return {}
    result = await db.execute(
        text(
            """
            SELECT DISTINCT ON (event_id)
                   event_id::text AS event_id,
                   workflow_status,
                   id::text AS job_id,
                   (zip_path IS NOT NULL) AS zip_available,
                   zip_filename
            FROM docgen.generation_jobs
            WHERE event_id = ANY(CAST(:ids AS uuid[]))
              AND status = 'completed'
            ORDER BY event_id, completed_at DESC NULLS LAST, created_at DESC
            """
        ),
        {"ids": [str(event_id) for event_id in event_ids]},
    )
    return {
        row["event_id"]: {
            "workflow_status": row["workflow_status"],
            "job_id": row["job_id"],
            "zip_available": bool(row["zip_available"]),
            "zip_filename": row["zip_filename"],
        }
        for row in result.mappings().all()
    }


DEFAULT_LIST_PAGE_SIZE = 25
MAX_LIST_PAGE_SIZE = 500


async def _list_events_impl(
    db: AsyncSession,
    *,
    q: str | None,
    status_filter: str | None,
    project_status: str | None,
    event_type: str | None,
    preparation_theme: str | None,
    country: str | None,
    sort_by: str | None,
    sort_dir: str | None,
    upcoming: bool | None,
    page: int,
    page_size: int,
    organizer_user_id: int | None = None,
) -> EventListResponse:
    query = _apply_event_sort(select(Event), sort_by, sort_dir)
    count_query = select(func.count()).select_from(Event)

    filters = []
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Event.title.ilike(pattern),
                Event.project_number.ilike(pattern),
                Event.city.ilike(pattern),
                Event.country.ilike(pattern),
                Event.responsible_person.ilike(pattern),
                Event.region.ilike(pattern),
                Event.event_type.ilike(pattern),
                Event.preparation_theme.ilike(pattern),
            )
        )
    if status_filter:
        filters.append(Event.status == status_filter)
    if project_status:
        values = project_status_filter_values(project_status)
        filters.append(Event.project_status.in_(values))
    if event_type:
        filters.append(Event.event_type.ilike(f"%{event_type.strip()}%"))
    if preparation_theme:
        filters.append(Event.preparation_theme == preparation_theme.strip().lower())
    if country:
        filters.append(Event.country.ilike(f"%{country.strip()}%"))
    if upcoming:
        today = date.today()
        filters.append(func.coalesce(Event.end_date, Event.start_date) >= today)
    if organizer_user_id is not None:
        filters.append(Event.organizer_responsible_user_id == organizer_user_id)

    if filters:
        query = query.where(*filters)
        count_query = count_query.where(*filters)

    total = (await db.execute(count_query)).scalar_one()
    offset = (page - 1) * page_size
    result = await db.execute(query.offset(offset).limit(page_size))
    items = result.scalars().all()
    package_meta = await _load_latest_package_meta(db, [event.id for event in items])
    progress_by_event = await compute_progress(db, [event.id for event in items])
    return EventListResponse(
        items=[
            _event_to_response(
                event,
                latest_package=package_meta.get(str(event.id)),
                progress=progress_by_event.get(str(event.id)),
                slim_metadata=True,
                slim_inferred=True,
            )
            for event in items
        ],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/", response_model=EventListResponse)
async def list_events(
    q: str | None = Query(default=None, description="Recherche texte"),
    status_filter: str | None = Query(default=None, alias="status"),
    project_status: str | None = Query(default=None, description="Statut AO Alliance (Open, Closed, Cancelled)"),
    event_type: str | None = Query(default=None),
    preparation_theme: str | None = Query(
        default=None,
        description="Thème TIP (operatory, pbo, iec)",
    ),
    country: str | None = Query(default=None),
    sort_by: str | None = Query(default="start_date", description="Colonne de tri"),
    sort_dir: str | None = Query(default="desc", description="asc ou desc"),
    upcoming: bool | None = Query(
        default=None,
        description="Si true, uniquement les événements dont la date de fin (ou début) n'est pas passée",
    ),
    page: int = Query(default=1, ge=1, description="Page (1-indexée)"),
    page_size: int = Query(
        default=DEFAULT_LIST_PAGE_SIZE,
        ge=1,
        le=MAX_LIST_PAGE_SIZE,
        description="Taille de page (max 500)",
    ),
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventListResponse:
    settings = get_settings()
    organizer_scope = user.id if scopes_events_to_organizer(user) else None
    key_parts = {
        "q": q,
        "status": status_filter,
        "project_status": project_status,
        "event_type": event_type,
        "preparation_theme": preparation_theme,
        "country": country,
        "sort_by": sort_by,
        "sort_dir": sort_dir,
        "upcoming": upcoming,
        "page": page,
        "page_size": page_size,
        "organizer": organizer_scope,
        "v": 4,
    }
    return await cached_call(
        redis_url=settings.redis_url,
        namespace="events:list",
        key_parts=key_parts,
        ttl_seconds=settings.cache_ttl_seconds,
        enabled=settings.cache_enabled,
        factory=lambda: _list_events_impl(
            db,
            q=q,
            status_filter=status_filter,
            project_status=project_status,
            event_type=event_type,
            preparation_theme=preparation_theme,
            country=country,
            sort_by=sort_by,
            sort_dir=sort_dir,
            upcoming=upcoming,
            page=page,
            page_size=page_size,
            organizer_user_id=organizer_scope,
        ),
        serialize=lambda response: response.model_dump(mode="json"),
        deserialize=lambda data: EventListResponse.model_validate(data),
    )


async def _dashboard_stats_impl(
    db: AsyncSession,
    *,
    organizer_user_id: int | None = None,
) -> DashboardStatsResponse:
    query = select(Event).options(
        load_only(
            Event.id,
            Event.title,
            Event.project_number,
            Event.event_type,
            Event.status,
            Event.project_status,
            Event.country,
            Event.city,
            Event.region,
            Event.responsible_person,
            Event.start_date,
            Event.end_date,
            Event.amount_chf,
            Event.payments_done_chf,
            Event.balance_to_pay_chf,
            Event.percent_paid,
            Event.participants_expected,
            Event.participants_real,
        )
    )
    if organizer_user_id is not None:
        query = query.where(Event.organizer_responsible_user_id == organizer_user_id)
    result = await db.execute(query)
    events = result.scalars().all()

    by_status: dict[str, int] = {}
    by_type: dict[str, int] = {}
    by_country: dict[str, int] = {}
    by_project_status: dict[str, int] = {}
    by_region: dict[str, int] = {}
    calendar: list[dict] = []
    current_year = datetime.now(timezone.utc).year

    open_count = 0
    closed_count = 0
    cancelled_count = 0

    total_amount = Decimal(0)
    total_payments = Decimal(0)
    total_balance = Decimal(0)
    events_with_amount = 0
    percent_paid_values: list[float] = []

    participants_expected = 0
    participants_real = 0
    events_with_participants = 0

    for event in events:
        by_status[event.status] = by_status.get(event.status, 0) + 1
        type_label = _chart_label(event.event_type, "Non renseigné")
        by_type[type_label] = by_type.get(type_label, 0) + 1
        if event.country:
            by_country[event.country] = by_country.get(event.country, 0) + 1

        normalized_ps = normalize_project_status(event.project_status)
        status_key = normalized_ps or "Unknown"
        by_project_status[status_key] = by_project_status.get(status_key, 0) + 1

        region_label = _chart_label(event.region, "Non renseigné")
        by_region[region_label] = by_region.get(region_label, 0) + 1

        if event.amount_chf is not None:
            total_amount += event.amount_chf
            events_with_amount += 1
        if event.payments_done_chf is not None:
            total_payments += event.payments_done_chf
        if event.balance_to_pay_chf is not None:
            total_balance += event.balance_to_pay_chf
        if event.percent_paid is not None:
            percent_paid_values.append(float(event.percent_paid))

        if event.participants_expected is not None or event.participants_real is not None:
            events_with_participants += 1
        if event.participants_expected is not None:
            participants_expected += event.participants_expected
        if event.participants_real is not None:
            participants_real += event.participants_real
        if normalized_ps == "Open":
            open_count += 1
        elif normalized_ps == "Closed":
            closed_count += 1
        elif normalized_ps == "Cancelled":
            cancelled_count += 1

        if event.start_date:
            end_date = event.end_date or event.start_date
            if normalized_ps == "Open" and _event_overlaps_year(event.start_date, end_date, current_year):
                calendar.append(
                    {
                        "id": str(event.id),
                        "title": event.title,
                        "project_number": event.project_number,
                        "event_type": event.event_type,
                        "start": event.start_date.isoformat(),
                        "end": end_date.isoformat(),
                        "status": event.status,
                        "responsible_person": event.responsible_person,
                        "city": event.city,
                        "country": event.country,
                        "region": event.region,
                        "project_status": event.project_status,
                    }
                )

    active = open_count
    closed = closed_count + cancelled_count

    avg_percent_paid: float | None = None
    if percent_paid_values:
        avg_percent_paid = round(sum(percent_paid_values) / len(percent_paid_values), 1)

    return DashboardStatsResponse(
        total=len(events),
        active=active,
        closed=closed,
        open_count=open_count,
        closed_count=closed_count,
        cancelled_count=cancelled_count,
        by_status=by_status,
        by_type=by_type,
        by_country=by_country,
        by_project_status=by_project_status,
        by_region=_top_region_counts(by_region),
        financial=DashboardFinancialStats(
            total_amount_chf=_to_float(total_amount),
            total_payments_chf=_to_float(total_payments),
            total_balance_chf=_to_float(total_balance),
            events_with_amount=events_with_amount,
            avg_percent_paid=avg_percent_paid,
        ),
        participants=DashboardParticipantsStats(
            expected_total=participants_expected,
            real_total=participants_real,
            events_with_participants=events_with_participants,
        ),
        calendar=calendar,
        calendar_year=current_year,
    )


@router.get("/stats", response_model=DashboardStatsResponse)
async def dashboard_stats(
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DashboardStatsResponse:
    settings = get_settings()
    current_year = datetime.now(timezone.utc).year
    organizer_scope = user.id if scopes_events_to_organizer(user) else None
    return await cached_call(
        redis_url=settings.redis_url,
        namespace="events:stats",
        key_parts={"year": current_year, "organizer": organizer_scope, "v": 2},
        ttl_seconds=settings.cache_ttl_stats_seconds,
        enabled=settings.cache_enabled,
        factory=lambda: _dashboard_stats_impl(db, organizer_user_id=organizer_scope),
        serialize=lambda response: response.model_dump(mode="json"),
        deserialize=lambda data: DashboardStatsResponse.model_validate(data),
    )


@router.post("/", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
async def create_event(
    payload: EventCreate,
    user: AuthenticatedUser = Depends(require_admin),  # la création d'un événement est réservée aux administrateurs
    db: AsyncSession = Depends(get_db),
) -> Event:
    data = payload.model_dump()
    if scopes_events_to_organizer(user):
        organizer_id = data.get("organizer_responsible_user_id")
        if organizer_id is not None and organizer_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Vous ne pouvez créer un événement que pour votre propre périmètre.",
            )
        data["organizer_responsible_user_id"] = user.id
    contact_patch: dict[str, str] = {}
    for contact_key in ("responsible_email", "responsible_phone"):
        if contact_key in data:
            value = data.pop(contact_key)
            if value:
                contact_patch[contact_key] = str(value).strip()
    if contact_patch:
        meta = dict(data.get("metadata_json") or {})
        meta.update(contact_patch)
        data["metadata_json"] = meta
    event = Event(**data)
    db.add(event)
    await db.flush()
    await sync_event_tasks(db, event)  # tâches de base du nouvel événement
    await record_audit_event(
        db,
        actor_id=user.id,
        action="event.create",
        entity_type="event",
        entity_id=str(event.id),
        payload={"project_number": event.project_number, "title": event.title},
    )
    await db.commit()
    await db.refresh(event)
    await _invalidate_events_cache()
    return event


@router.get("/{event_id}", response_model=EventResponse)
async def get_event(
    event_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventResponse:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    assert_event_access(user, event.organizer_responsible_user_id)
    return await _event_to_response_async(event, db)


@router.patch("/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: UUID,
    payload: EventUpdate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventResponse:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    assert_event_access(user, event.organizer_responsible_user_id)

    wf_status = await get_event_workflow_status(db, event_id)
    raw = payload.model_dump(exclude_unset=True)
    filtered = filter_update_payload_for_role(raw, roles=list(user.roles), workflow_status=wf_status)

    start = filtered.get("start_date", event.start_date)
    end = filtered.get("end_date", event.end_date)
    validate_event_dates(start_date=start, end_date=end)
    if "start_date" in filtered or "end_date" in filtered:
        assert_event_dates_editable(end_date=end or event.end_date, workflow_status=wf_status)

    teacher_ids = filtered.pop("teacher_ids", None)
    _apply_update(event, EventUpdate(**filtered))
    if teacher_ids is not None:
        await _sync_event_teachers(db, event_id, teacher_ids)
    event.updated_at = datetime.now(timezone.utc)
    await record_audit_event(
        db,
        actor_id=user.id,
        action="event.update",
        entity_type="event",
        entity_id=str(event.id),
        payload={"project_number": event.project_number},
    )
    await _notify_admins_if_event_ready(db, event, actor=user)
    await db.commit()
    await db.refresh(event)
    await _invalidate_events_cache()
    return await _event_to_response_async(event, db)


@router.patch("/{event_id}/registration", response_model=EventResponse)
async def update_event_registration(
    event_id: UUID,
    payload: EventRegistrationUpdate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventResponse:
    """Ouvre/ferme les inscriptions en ligne et règle le tarif (non bloqué par le verrou de workflow)."""
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    assert_event_access(user, event.organizer_responsible_user_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("registration_open") is not None:
        event.registration_open = bool(data["registration_open"])
    if data.get("registration_paid") is not None:
        event.registration_paid = bool(data["registration_paid"])
    if "registration_fee" in data:
        if data["registration_fee"] is not None and data["registration_fee"] < 0:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Montant invalide")
        event.registration_fee = data["registration_fee"]
    if data.get("registration_currency"):
        event.registration_currency = str(data["registration_currency"]).strip().upper()[:8]
    event.updated_at = datetime.now(timezone.utc)
    await record_audit_event(
        db, actor_id=user.id, action="event.registration", entity_type="event", entity_id=str(event.id),
        payload={"registration_open": event.registration_open, "registration_paid": event.registration_paid},
    )
    await sync_event_tasks(db, event)
    await db.commit()
    await db.refresh(event)
    await _invalidate_events_cache()
    return await _event_to_response_async(event, db)


@router.post("/{event_id}/close", response_model=EventResponse)
async def close_event(
    event_id: UUID,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    assert_event_access(user, event.organizer_responsible_user_id)
    event.status = "generated"
    event.updated_at = datetime.now(timezone.utc)
    await record_audit_event(
        db,
        actor_id=user.id,
        action="event.close",
        entity_type="event",
        entity_id=str(event.id),
        payload={"project_number": event.project_number},
    )
    await db.commit()
    await db.refresh(event)
    await _invalidate_events_cache()
    return event


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: UUID,
    user: AuthenticatedUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    await record_audit_event(
        db,
        actor_id=user.id,
        action="event.delete",
        entity_type="event",
        entity_id=str(event.id),
        payload={"project_number": event.project_number, "title": event.title},
    )
    await db.delete(event)
    await db.commit()
    await _invalidate_events_cache()
