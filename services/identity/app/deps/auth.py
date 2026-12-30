import logging

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.models.utilisateur import Utilisateur
from app.services.user_roles import load_user_roles
from tip_common.roles import can_view_users, is_admin_roles
from tip_common.security import SessionTokenError, SessionTokenVerifier, session_revoked

logger = logging.getLogger(__name__)

security_scheme = HTTPBearer(auto_error=False)


def get_token_verifier(settings: Settings = Depends(get_settings)) -> SessionTokenVerifier:
    try:
        return SessionTokenVerifier(settings)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentification indisponible (SESSION_JWT_SECRET manquant)",
        ) from exc


async def get_current_utilisateur(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_scheme),
    db: AsyncSession = Depends(get_db),
    verifier: SessionTokenVerifier = Depends(get_token_verifier),
) -> Utilisateur:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentification requise",
        )

    try:
        payload = verifier.decode_payload(credentials.credentials)
        user_id = int(payload["sub"])
    except (TypeError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Jeton de session invalide") from None
    except SessionTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    result = await db.execute(select(Utilisateur).where(Utilisateur.id == user_id))
    utilisateur = result.scalar_one_or_none()

    if utilisateur is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compte non autorisé sur cette plateforme.",
        )

    if not utilisateur.est_actif:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compte désactivé. Contactez un administrateur.",
        )

    if session_revoked(payload, utilisateur.sessions_valid_after):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session révoquée. Reconnectez-vous.")

    return utilisateur


async def require_admin(
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    db: AsyncSession = Depends(get_db),
) -> Utilisateur:
    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    if not is_admin_roles(roles):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé aux administrateurs",
        )
    return utilisateur


async def require_can_view_users_identity(
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    db: AsyncSession = Depends(get_db),
) -> Utilisateur:
    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    if not can_view_users(roles):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Liste utilisateurs non autorisée",
        )
    return utilisateur
