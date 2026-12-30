from functools import lru_cache

from tip_common.config import BaseServiceSettings


class Settings(BaseServiceSettings):
    service_name: str = "events"
    port: int = 8002
    db_schema: str = "events"

    # E-mail du badge numérique (mêmes variables que identity / docgen)
    app_public_url: str = "http://localhost:5173"
    smtp_enabled: bool = False
    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    smtp_use_tls: bool = False
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@traumatec.org"
    smtp_from_name: str = "Processing Support Platform"

    # Intégrations externes (facultatives) : sans valeur, le fournisseur apparaît « non configuré » et le suivi reste manuel.
    moodle_url: str = ""
    moodle_token: str = ""
    surveymonkey_token: str = ""
    # Secret de chiffrement des identifiants saisis dans l'interface (défaut : SESSION_JWT_SECRET)
    integrations_encryption_key: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
