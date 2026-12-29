"""Tâches de préparation d'un événement (tableau Kanban)."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.models.event_task import EventTask
from app.core.config import get_settings
from app.services.event_task_service import sync_event_tasks
from tip_common.redis_cache import invalidate_prefix
from app.schemas.event_task import EventTaskCreate, EventTaskResponse, EventTaskUpdate
from tip_common.event_scope import assert_event_access
from tip_common.security import AuthenticatedUser, get_current_user, require_support_or_admin

router = APIRouter()

STAFF_ROLES = ("administrateur", "support_administratif", "controle_procedure", "validateur")


async def _get_event(db: AsyncSession, event_id: UUID, user: AuthenticatedUser | None = None) -> Event:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    if user is not None:
        # Équipe plateforme (lecture) ; le support est limité aux événements dont il est responsable.
        if not (user.has_any_role(*STAFF_ROLES) or event.organizer_responsible_user_id == user.id):
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Accès réservé à l'équipe ou au responsable de l'événement")
        assert_event_access(user, event.organizer_responsible_user_id)
    return event


async def _get_task(db: AsyncSession, event_id: UUID, task_id: UUID) -> EventTask:
    task = await db.get(EventTask, task_id)
    if task is None or task.event_id != event_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tâche introuvable")
    return task


async def _next_position(db: AsyncSession, event_id: UUID, task_status: str) -> int:
    value = await db.scalar(
        select(func.max(EventTask.position)).where(EventTask.event_id == event_id, EventTask.status == task_status)
    )
    return 0 if value is None else value + 1


async def _invalidate_events_cache() -> None:
    """La progression figure dans la liste des événements (mise en cache)."""
    settings = get_settings()
    if settings.cache_enabled:
        await invalidate_prefix(settings.redis_url, "tip:events:")


def _clean(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


@router.get("/{event_id}/tasks", response_model=list[EventTaskResponse])
async def list_event_tasks(
    event_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[EventTask]:
    event = await _get_event(db, event_id, user)
    # Rattrapage paresseux (création des tâches de base) + auto-complétion d'après les données réelles.
    if await sync_event_tasks(db, event):
        await db.commit()
        await _invalidate_events_cache()
    result = await db.execute(
        select(EventTask).where(EventTask.event_id == event_id).order_by(EventTask.position, EventTask.created_at)
    )
    return list(result.scalars().all())


@router.post("/{event_id}/tasks", response_model=EventTaskResponse, status_code=status.HTTP_201_CREATED)
async def create_event_task(
    event_id: UUID,
    payload: EventTaskCreate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventTask:
    await _get_event(db, event_id, user)
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Titre requis")
    task = EventTask(
        event_id=event_id,
        title=title,
        description=_clean(payload.description),
        status=payload.status,
        position=await _next_position(db, event_id, payload.status),
        due_date=payload.due_date,
        assignee_name=_clean(payload.assignee_name),
        assignee_user_id=payload.assignee_user_id,
        priority=payload.priority,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    await _invalidate_events_cache()
    return task


@router.post("/{event_id}/tasks/defaults", response_model=list[EventTaskResponse], status_code=status.HTTP_201_CREATED)
async def create_default_event_tasks(
    event_id: UUID,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> list[EventTask]:
    """Compatibilité : les tâches de base sont désormais gérées par sync_event_tasks."""
    event = await _get_event(db, event_id, user)
    before = {t.id for t in (await db.execute(select(EventTask).where(EventTask.event_id == event_id))).scalars()}
    await sync_event_tasks(db, event)
    await db.commit()
    await _invalidate_events_cache()
    result = await db.execute(select(EventTask).where(EventTask.event_id == event_id))
    return [t for t in result.scalars().all() if t.id not in before]


@router.patch("/{event_id}/tasks/{task_id}", response_model=EventTaskResponse)
async def update_event_task(
    event_id: UUID,
    task_id: UUID,
    payload: EventTaskUpdate,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> EventTask:
    await _get_event(db, event_id, user)
    task = await _get_task(db, event_id, task_id)
    data = payload.model_dump(exclude_unset=True)
    if "title" in data and task.system_key and (data["title"] or "").strip() != task.title:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Le titre d'une tâche de base n'est pas modifiable")
    if "title" in data:
        title = (data["title"] or "").strip()
        if not title:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Titre requis")
        task.title = title
    if "description" in data:
        task.description = _clean(data["description"])
    if "due_date" in data:
        task.due_date = data["due_date"]
    if "assignee_name" in data:
        task.assignee_name = _clean(data["assignee_name"])
    if "assignee_user_id" in data:
        task.assignee_user_id = data["assignee_user_id"]
        if data["assignee_user_id"] is None and "assignee_name" not in data:
            task.assignee_name = None
    if data.get("priority"):
        task.priority = data["priority"]

    new_status = data.get("status") or task.status
    new_position = data.get("position")
    if new_status != task.status or new_position is not None:
        old_status = task.status
        siblings_result = await db.execute(
            select(EventTask)
            .where(EventTask.event_id == event_id, EventTask.status == new_status, EventTask.id != task.id)
            .order_by(EventTask.position, EventTask.created_at)
        )
        siblings = list(siblings_result.scalars().all())
        index = len(siblings) if new_position is None else min(new_position, len(siblings))
        siblings.insert(index, task)
        task.status = new_status
        for i, item in enumerate(siblings):
            item.position = i
        if old_status != new_status:
            old_result = await db.execute(
                select(EventTask)
                .where(EventTask.event_id == event_id, EventTask.status == old_status, EventTask.id != task.id)
                .order_by(EventTask.position, EventTask.created_at)
            )
            for i, item in enumerate(old_result.scalars().all()):
                item.position = i
    await db.flush()
    # Une tâche auto-complétable reflète l'état réel : on réapplique la règle après le déplacement.
    event = await _get_event(db, event_id)
    await sync_event_tasks(db, event)
    await db.commit()
    await db.refresh(task)
    await _invalidate_events_cache()
    return task


@router.delete("/{event_id}/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event_task(
    event_id: UUID,
    task_id: UUID,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await _get_event(db, event_id, user)
    task = await _get_task(db, event_id, task_id)
    if task.system_key:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Une tâche de base ne peut pas être supprimée")
    await db.delete(task)
    await db.commit()
    await _invalidate_events_cache()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
