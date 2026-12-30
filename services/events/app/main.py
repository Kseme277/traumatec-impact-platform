from app.api.v1 import (
    api_keys,
    assistant,
    event_participants,
    event_presentations,
    event_tasks,
    events,
    imports,
    integrations,
    national_contacts,
    participants,
    participants_analytics,
    public,
    public_badges,
    stats,
    teachers,
)
from app.core.config import get_settings
from app.services.db_migrate import apply_pending_migrations
from tip_common.app_factory import create_service_app
from tip_common.storage import ensure_document_storage

settings = get_settings()


async def on_startup() -> None:
    ensure_document_storage(settings)
    await apply_pending_migrations()


app = create_service_app(
    settings=settings,
    routers=[
        (assistant.router, "/assistant", ["assistant"]),
        (events.router, "/events", ["events"]),
        (event_participants.router, "/events", ["event-participants"]),
        (event_presentations.router, "/events", ["event-presentations"]),
        (event_tasks.router, "/events", ["event-tasks"]),
        (public.router, "/public", ["public"]),
        (public_badges.router, "/public", ["public-badges"]),
        (imports.router, "/imports", ["imports"]),
        (integrations.providers_router, "/integrations", ["integrations"]),
        (api_keys.router, "/api-keys", ["api-keys"]),
        (integrations.event_router, "/events", ["integrations"]),
        (stats.router, "/participants", ["participants-stats"]),
        (participants_analytics.router, "/participants", ["participants-analytics"]),
        (participants.router, "/participants", ["participants"]),
        (teachers.router, "/teachers", ["teachers"]),
        (national_contacts.router, "/national-contacts", ["national-contacts"]),
    ],
    on_startup=on_startup,
)
