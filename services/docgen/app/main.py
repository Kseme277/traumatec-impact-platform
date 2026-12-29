from app.api.v1 import certificates, docx_edit, generations, preview, storage_gc, workflow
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
        (generations.router, "/generations", ["generations"]),
        (docx_edit.packages_router, "/generations", ["docx-edit"]),
        (workflow.router, "/generations", ["workflow"]),
        (workflow.stats_router, "/workflow", ["workflow"]),
        (certificates.router, "/certificates", ["certificates"]),
        (docx_edit.certificates_router, "/certificates", ["docx-edit"]),
        (preview.router, "/preview", ["preview"]),
        (storage_gc.router, "/generations/admin/storage-gc", ["storage-gc"]),
    ],
    on_startup=on_startup,
)
