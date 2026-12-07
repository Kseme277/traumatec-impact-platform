from functools import lru_cache
from typing import Self
from urllib.parse import urlparse

from tip_common.config import BaseServiceSettings
from pydantic import model_validator


class Settings(BaseServiceSettings):
    service_name: str = "identity"
    port: int = 8001
    db_schema: str = "identity"
    api_v1_prefix: str = "/api"

    clerk_secret_key: str = ""
    clerk_publishable_key: str = ""
    clerk_jwks_url: str = ""
    clerk_issuer: str = ""
    clerk_webhook_secret: str = ""

    app_public_url: str = "http://localhost:5173"
    app_name: str = "Processing Support Platform"

    smtp_enabled: bool = False
    invitation_smtp_fallback: bool = True
    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    smtp_use_tls: bool = False
    smtp_from_email: str = "noreply@traumatec.org"
    smtp_from_name: str = "Processing Support Platform"

    # Admin par défaut — créé au démarrage si absent en base
    bootstrap_admin_email: str = ""
    bootstrap_admin_nom: str = ""
    bootstrap_admin_prenom: str = ""
    bootstrap_admin_clerk_id: str = ""

    # GuideHub / traumatec-guide-evens — voir .env (GUIDES_*)
    guides_bridge_enabled: bool = False
    guides_api_url: str = ""
    guides_web_url: str = ""
    guides_proxy_web_url: str = ""
    guides_company_slug: str = ""
    guides_bridge_email: str = ""
    guides_bridge_password: str = ""

    @model_validator(mode="after")
    def resolve_app_public_url_for_lan(self) -> Self:
        """Liens d'invitation accessibles depuis d'autres machines du réseau."""
        lan = self.lan_host.strip()
        if not lan:
            return self
        host = (urlparse(self.app_public_url).hostname or "").lower()
        if host in ("localhost", "127.0.0.1"):
            self.app_public_url = f"http://{lan}:{self.frontend_port}"
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
