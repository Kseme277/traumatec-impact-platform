"""Garde de périmètre : le support administratif n'accède qu'aux événements dont il est responsable organisation.

À poser sur un routeur (`APIRouter(dependencies=[Depends(event_scope_guard)])`) : il lit `event_id` ou `participant_id` dans le chemin
et refuse (403) si l'événement concerné n'est pas celui de l'utilisateur. Sans effet pour l'administrateur et les autres rôles.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.models.participant import Participant
from tip_common.event_scope import assert_event_access, scopes_events_to_organizer
from tip_common.security import AuthenticatedUser, require_support_or_admin


def _uuid(value: object) -> UUID | None:
    try:
        return UUID(str(value))
    except (TypeError, ValueError):
        return None  # la validation de la route renverra l'erreur 422


async def event_scope_guard(
    request: Request,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    if not scopes_events_to_organizer(user):
        return
    params = request.path_params
    event_id = _uuid(params["event_id"]) if "event_id" in params else None
    if event_id is None and "participant_id" in params:
        pid = _uuid(params["participant_id"])
        participant = await db.get(Participant, pid) if pid else None
        event_id = participant.event_id if participant else None
    if event_id is None:
        return
    event = await db.get(Event, event_id)
    if event is not None:
        assert_event_access(user, event.organizer_responsible_user_id)
