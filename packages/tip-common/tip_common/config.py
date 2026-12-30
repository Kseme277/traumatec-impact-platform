from functools import lru_cache
from pathlib import Path
from typing import Annotated, Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class BaseServiceSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "tip-service"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    debug: bool = False
    host: str = "0.0.0.0"
    port: int = 8000

    database_url: str = "postgresql+asyncpg://tip:tip@localhost:5432/tip"
    db_schema: str = "public"

    redis_url: str = "redis://localhost:6379/0"
    cache_enabled: bool = True
    cache_ttl_seconds: int = 900
    cache_ttl_stats_seconds: int = 600
    cache_ttl_correlation_seconds: int = 1800
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://localhost:8080",
    ]
    # IP LAN du poste TIP (ex. 192.168.1.104) — ajoute :5173 et :8080 aux origines CORS
    lan_host: str = ""
    frontend_port: int = 5173
    nginx_port: int = 8080

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def extend_cors_for_lan_access(self) -> Self:
        host = self.lan_host.strip()
        if not host:
            return self
        origins = list(self.cors_origins)
        for port in (self.frontend_port, self.nginx_port):
            origin = f"http://{host}:{port}"
            if origin not in origins:
                origins.append(origin)
        self.cors_origins = origins
        return self

    # Jeton de session TIP (émis par identity, vérifié par tous les services)
    session_jwt_secret: str = ""
    session_ttl_minutes: int = 720
    # Durée de session quand « Rester connecté » est coché (jours)
    session_remember_days: int = 30

    @model_validator(mode="after")
    def reject_weak_session_secret(self) -> Self:
        """Un secret de session faible ou resté au modèle .env.example permettrait de forger des jetons."""
        secret = self.session_jwt_secret
        if secret and not self.debug and (len(secret) < 32 or secret.upper().startswith("REMPLACEZ")):
            raise ValueError("SESSION_JWT_SECRET trop faible : 32 caractères minimum (openssl rand -hex 48)")
        return self

    storage_root: Path = Path("/app/storage")

    # Stockage documents — MinIO (S3) ou local
    storage_backend: str = "minio"
    minio_endpoint: str = "http://minio:9000"
    minio_access_key: str = ""
    minio_secret_key: str = ""
    minio_bucket: str = "tip-documents"
    minio_region: str = "us-east-1"
    minio_secure: bool = False

    # URLs inter-services (grimage futur de modules)
    identity_service_url: str = "http://identity:8001"
    events_service_url: str = "http://events:8002"
    catalog_service_url: str = "http://catalog:8003"
    docgen_service_url: str = "http://docgen:8004"


@lru_cache
def get_base_settings() -> BaseServiceSettings:
    return BaseServiceSettings()
