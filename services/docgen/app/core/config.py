from functools import lru_cache
from pathlib import Path

from tip_common.config import BaseServiceSettings


class Settings(BaseServiceSettings):
    service_name: str = "docgen"
    port: int = 8004
    db_schema: str = "docgen"
    rq_queue_name: str = "docgen"
    templates_dir: Path = Path("/app/storage/templates")
    generations_dir: Path = Path("/app/storage/generations")
    uploads_dir: Path = Path("/app/storage/uploads")
    zip_name_pattern: str = "{project_number}_{event_name}_{city}_{country}_{date}"
    docgen_internal_url: str = "http://docgen:8004"
    app_public_url: str = "http://localhost:5173"
    onlyoffice_public_url: str = "http://localhost:9980"
    onlyoffice_internal_url: str = "http://onlyoffice"
    onlyoffice_file_secret: str = "change-me-onlyoffice-file-secret"
    onlyoffice_token_ttl_seconds: int = 7200
    smtp_enabled: bool = False
    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    smtp_use_tls: bool = False
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@traumatec.org"
    smtp_from_name: str = "Processing Support Platform"


@lru_cache
def get_settings() -> Settings:
    return Settings()
