"""Programme d'un événement : présentations ordonnées par jour, attribuées aux enseignants."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.models.event_presentation import EventPresentation
from app.models.participant import Participant
from app.schemas.event_presentation import (
    EventPresentationCreate,
    EventPresentationReorder,
    EventPresentationResponse,
    EventPresentationUpdate,
    EventSpeaker,
)
from tip_common.audit import record_audit_event
from tip_common.event_scope import assert_event_access
from tip_common.security import AuthenticatedUser, get_current_user, require_support_or_admin

router = APIRouter()

_ORDER = (EventPresentation.day, EventPresentation.position, EventPresentation.start_time, EventPresentation.created_at)


async def _audit(db: AsyncSession, user: AuthenticatedUser, action: str, event_id: UUID, **payload) -> None:
    await record_audit_event(
        db,
        actor_id=user.id,
        action=action,
        entity_type="event",
        entity_id=str(event_id),
        payload={**payload, "actor_name": f"{user.prenom} {user.nom}".strip()},
    )


async def _get_event(db: AsyncSession, event_id: UUID, user: AuthenticatedUser | None = None) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    if user is not None:
        assert_event_access(user, event.organizer_responsible_user_id)  # support : ses événements seulement
    return event


async def _get_item(db: AsyncSession, event_id: UUID, pid: UUID) -> EventPresentation:
    item = await db.get(EventPresentation, pid)
    if item is None or item.event_id != event_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Présentation introuvable")
    return item


def _clean(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


async def _resolve_speaker(
    db: AsyncSession, event_id: UUID, participant_id: UUID | None, name: str | None
) -> tuple[UUID | None, str | None]:
    """Un intervenant lié doit être un enseignant de l'événement ; son nom est alors dérivé du participant."""
    if participant_id is None:
        return None, _clean(name)
    p = await db.get(Participant, participant_id)
    if p is None or p.event_id != event_id or p.certificate_role != "enseignant":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="L'intervenant doit être un enseignant de cet événement",
        )
    return p.id, p.full_name


def _check_times(start, end) -> None:
    if start and end and end <= start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="L'heure de fin doit suivre l'heure de début"
        )


async def _day_items(db: AsyncSession, event_id: UUID, day, exclude: UUID | None = None) -> list[EventPresentation]:
    q = select(EventPresentation).where(EventPresentation.event_id == event_id, EventPresentation.day == day)
    if exclude:
        q = q.where(EventPresentation.id != exclude)
    result = await db.execute(q.order_by(*_ORDER))
    return list(result.scalars().all())


@router.get("/{event_id}/presentations/speakers", response_model=list[EventSpeaker])
async def list_speakers(
    event_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[EventSpeaker]:
    await _get_event(db, event_id, user)
    result = await db.execute(
        select(Participant)
        .where(Participant.event_id == event_id, Participant.certificate_role == "enseignant")
        .order_by(Participant.full_name)
    )
    return [EventSpeaker(id=p.id, full_name=p.full_name, email=p.email) for p in result.scalars().all()]


@router.get("/{event_id}/presentations", response_model=list[EventPresentationResponse])
async def list_presentations(
    event_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[EventPresentation]:
    await _get_event(db, event_id, user)
    result = await db.execute(select(EventPresentation).where(EventPresentation.event_id == event_id).order_by(*_ORDER))
    return list(result.scalars().all())


@router.post("/{event_id}/presentations", response_model=EventPresentationResponse, status_code=status.HTTP_201_CREATED)
async def create_presentation(
    event_id: UUID,
    payload: EventPresentationCreate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventPresentation:
    await _get_event(db, event_id, user)
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Titre requis")
    _check_times(payload.start_time, payload.end_time)
    sid, sname = await _resolve_speaker(db, event_id, payload.speaker_participant_id, payload.speaker_name)
    last = await db.scalar(
        select(func.max(EventPresentation.position)).where(
            EventPresentation.event_id == event_id, EventPresentation.day == payload.day
        )
    )
    item = EventPresentation(
        event_id=event_id,
        day=payload.day,
        position=0 if last is None else last + 1,
        start_time=payload.start_time,
        end_time=payload.end_time,
        title=title,
        speaker_participant_id=sid,
        speaker_name=sname,
        room=_clean(payload.room),
        notes=_clean(payload.notes),
    )
    db.add(item)
    await _audit(db, user, "programme.create", event_id, title=title)
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{event_id}/presentations/reorder", response_model=list[EventPresentationResponse])
async def reorder_presentations(
    event_id: UUID,
    payload: EventPresentationReorder,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> list[EventPresentation]:
    await _get_event(db, event_id, user)
    items = await _day_items(db, event_id, payload.day)
    by_id = {i.id: i for i in items}
    if len(set(payload.ids)) != len(payload.ids) or set(payload.ids) != set(by_id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La liste doit contenir exactement les présentations du jour",
        )
    for index, pid in enumerate(payload.ids):
        by_id[pid].position = index
    await _audit(db, user, "programme.reorder", event_id, day=payload.day.isoformat())
    await db.commit()
    return await _day_items(db, event_id, payload.day)


@router.patch("/{event_id}/presentations/{pid}", response_model=EventPresentationResponse)
async def update_presentation(
    event_id: UUID,
    pid: UUID,
    payload: EventPresentationUpdate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventPresentation:
    await _get_event(db, event_id, user)
    item = await _get_item(db, event_id, pid)
    data = payload.model_dump(exclude_unset=True)
    if "title" in data:
        title = (data["title"] or "").strip()
        if not title:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Titre requis")
        item.title = title
    if "start_time" in data:
        item.start_time = data["start_time"]
    if "end_time" in data:
        item.end_time = data["end_time"]
    _check_times(item.start_time, item.end_time)
    if "speaker_participant_id" in data or "speaker_name" in data:
        sid = data.get("speaker_participant_id")
        sname = data.get("speaker_name")
        item.speaker_participant_id, item.speaker_name = await _resolve_speaker(db, event_id, sid, sname)
    if "room" in data:
        item.room = _clean(data["room"])
    if "notes" in data:
        item.notes = _clean(data["notes"])

    new_day = data.get("day") or item.day
    new_pos = data.get("position")
    if new_day != item.day or new_pos is not None:
        old_day = item.day
        siblings = await _day_items(db, event_id, new_day, exclude=item.id)
        index = len(siblings) if new_pos is None else min(new_pos, len(siblings))
        siblings.insert(index, item)
        item.day = new_day
        for i, s in enumerate(siblings):
            s.position = i
        if old_day != new_day:
            for i, s in enumerate(await _day_items(db, event_id, old_day, exclude=item.id)):
                s.position = i
    await _audit(db, user, "programme.update", event_id, presentation_id=str(pid))
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{event_id}/presentations/{pid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_presentation(
    event_id: UUID,
    pid: UUID,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await _get_event(db, event_id, user)
    item = await _get_item(db, event_id, pid)
    day = item.day
    await db.delete(item)
    await db.flush()
    for i, s in enumerate(await _day_items(db, event_id, day)):
        s.position = i
    await _audit(db, user, "programme.delete", event_id, presentation_id=str(pid))
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
