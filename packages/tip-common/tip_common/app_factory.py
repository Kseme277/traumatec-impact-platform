from collections.abc import Callable
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from tip_common.config import BaseServiceSettings
from tip_common.http_security import SecurityHeadersMiddleware


def create_service_app(
    settings: BaseServiceSettings,
    routers: list[tuple[APIRouter, str, list[str] | None]],
    on_startup: Callable | None = None,
) -> FastAPI:
    lifespan = None
    if on_startup:

        @asynccontextmanager
        async def _lifespan(_: FastAPI):
            await on_startup()
            yield

        lifespan = _lifespan

    app = FastAPI(
        title=f"TIP — {settings.service_name}",
        version=settings.app_version,
        openapi_url=f"{settings.api_v1_prefix}/openapi.json",
        docs_url=f"{settings.api_v1_prefix}/docs",
        redoc_url=f"{settings.api_v1_prefix}/redoc",
        redirect_slashes=False,
        lifespan=lifespan,
    )

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for router, prefix, tags in routers:
        app.include_router(router, prefix=f"{settings.api_v1_prefix}{prefix}", tags=tags or [])

    @app.get("/health", tags=["health"])
    async def health_check() -> dict[str, str]:
        return {"status": "ok", "service": settings.service_name}

    return app
