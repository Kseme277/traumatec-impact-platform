"""Garde de périmètre (docgen) : le support administratif n'accède qu'aux certificats de ses événements."""

from __future__ import annotations

from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from tip_common.event_scope import assert_event_access, scopes_events_to_organizer
from tip_common.security import AuthenticatedUser, require_support_or_admin


def _uuid(value: object) -> UUID | None:
    try:
        return UUID(str(value))
    except (TypeError, ValueError):
        return None


async def event_scope_guard(
    request: Request,
    user: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Lit `event_id` ou `generation_id` dans le chemin ; refuse (403) si l'événement n'est pas celui du support."""
    if not scopes_events_to_organizer(user):
        return
    params = request.path_params
    event_id = _uuid(params["event_id"]) if "event_id" in params else None
    if event_id is None and "generation_id" in params:
        gid = _uuid(params["generation_id"])
        if gid:
            event_id = (
                await db.execute(text("SELECT event_id FROM docgen.certificate_generations WHERE id = :g"), {"g": str(gid)})
            ).scalar_one_or_none()
    if event_id is None:
        return
    organizer = (
        await db.execute(text("SELECT organizer_responsible_user_id FROM events.events WHERE id = :e"), {"e": str(event_id)})
    ).first()
    if organizer is not None:
        assert_event_access(user, organizer[0])
