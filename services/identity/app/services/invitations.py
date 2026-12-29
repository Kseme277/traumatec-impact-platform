"""Jetons d'invitation à usage unique (stockés hachés)."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from app.core.config import Settings
from app.models.utilisateur import Utilisateur


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue_invitation(settings: Settings, utilisateur: Utilisateur) -> str:
    """Génère un nouveau jeton (remplace l'éventuel précédent) et retourne l'URL d'activation."""
    token = secrets.token_urlsafe(32)
    utilisateur.invitation_token_hash = hash_token(token)
    utilisateur.invitation_expires_at = datetime.now(timezone.utc) + timedelta(
        hours=settings.invitation_ttl_hours
    )
    return f"{settings.app_public_url.rstrip('/')}/accept-invitation?token={token}"


def clear_invitation(utilisateur: Utilisateur) -> None:
    utilisateur.invitation_token_hash = None
    utilisateur.invitation_expires_at = None


def is_expired(utilisateur: Utilisateur) -> bool:
    expires = utilisateur.invitation_expires_at
    return expires is None or expires < datetime.now(timezone.utc)
