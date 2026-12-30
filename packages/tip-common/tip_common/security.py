"""Authentification par jeton de session TIP + contrôle d'accès (utilisateurs identity)."""

from __future__ import annotations

import time
from datetime import datetime
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from tip_common.config import BaseServiceSettings
from tip_common.roles import (
    can_generate_packages,
    can_review_procedure,
    can_submit_packages,
    can_validate_final,
    can_view_users,
    has_any_role,
    has_role,
    is_admin_roles,
    normalize_roles,
    primary_role,
)

security_scheme = HTTPBearer(auto_error=False)

_engine = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


SESSION_ALGORITHM = "HS256"
SESSION_ISSUER = "tip-identity"


class SessionTokenError(Exception):
    pass


def session_revoked(payload: dict, valid_after: datetime | None) -> bool:
    """Vrai si le jeton a été émis au plus tard à l'instant de la dernière révocation des sessions de l'utilisateur."""
    if valid_after is None:
        return False
    try:
        issued = int(payload.get("iat", 0))
    except (TypeError, ValueError):
        return True
    return issued <= int(valid_after.timestamp())


def create_session_token(
    settings: BaseServiceSettings, *, user_id: int, email: str, remember: bool = False
) -> tuple[str, int]:
    """Émet le jeton de session TIP. Retourne (jeton, durée de validité en secondes)."""
    if not settings.session_jwt_secret:
        raise ValueError("SESSION_JWT_SECRET est requis")
    ttl = (
        max(1, settings.session_remember_days) * 86400
        if remember
        else max(1, settings.session_ttl_minutes) * 60
    )
    now = int(time.time())
    payload = {
        "iss": SESSION_ISSUER,
        "sub": str(user_id),
        "email": email,
        "iat": now,
        "exp": now + ttl,
    }
    return jwt.encode(payload, settings.session_jwt_secret, algorithm=SESSION_ALGORITHM), ttl


class SessionTokenVerifier:
    def __init__(self, settings: BaseServiceSettings):
        if not settings.session_jwt_secret:
            raise ValueError("SESSION_JWT_SECRET est requis")
        self._secret = settings.session_jwt_secret

    def decode_payload(self, token: str) -> dict:
        try:
            payload = jwt.decode(
                token,
                self._secret,
                algorithms=[SESSION_ALGORITHM],
                issuer=SESSION_ISSUER,
                leeway=30,
                options={"require": ["exp", "sub"]},
            )
        except jwt.ExpiredSignatureError as exc:
            raise SessionTokenError("Session expirée. Reconnectez-vous.") from exc
        except jwt.PyJWTError as exc:
            raise SessionTokenError("Jeton de session invalide") from exc
        return payload

    def verify(self, token: str) -> int:
        try:
            return int(self.decode_payload(token)["sub"])
        except (TypeError, ValueError) as exc:
            raise SessionTokenError("Jeton de session invalide") from exc


@dataclass(frozen=True)
class AuthenticatedUser:
    id: int
    email: str
    nom: str
    prenom: str
    role: str
    roles: tuple[str, ...]
    est_actif: bool
    # Jetons émis avant cet instant : refusés (déconnexion, changement / réinitialisation du mot de passe).
    sessions_valid_after: datetime | None = None

    @property
    def is_admin(self) -> bool:
        return is_admin_roles(list(self.roles))

    def has_role(self, role: str) -> bool:
        return has_role(list(self.roles), role)

    def has_any_role(self, *roles: str) -> bool:
        return has_any_role(list(self.roles), *roles)


def _auth_settings() -> BaseServiceSettings:
    return BaseServiceSettings()


def _get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _engine, _session_factory
    if _session_factory is None:
        settings = _auth_settings()
        _engine = create_async_engine(settings.database_url)
        _session_factory = async_sessionmaker(_engine, expire_on_commit=False)
    return _session_factory


async def _load_roles_for_user(session: AsyncSession, user_id: int, fallback_role: str) -> tuple[str, ...]:
    result = await session.execute(
        text("SELECT role FROM identity.user_roles WHERE user_id = :user_id ORDER BY role"),
        {"user_id": user_id},
    )
    roles = normalize_roles([row.role for row in result.fetchall()], fallback_role=fallback_role)
    return tuple(roles)


def _row_to_user(row, roles: tuple[str, ...]) -> AuthenticatedUser:
    primary = primary_role(list(roles)) if roles else row.role
    return AuthenticatedUser(
        id=row.id,
        email=row.email,
        nom=row.nom,
        prenom=row.prenom,
        role=primary,
        roles=roles,
        est_actif=row.est_actif,
        sessions_valid_after=getattr(row, "sessions_valid_after", None),
    )


async def _load_user(user_id: int) -> AuthenticatedUser | None:
    session_factory = _get_session_factory()
    async with session_factory() as session:
        result = await session.execute(
            text(
                """
                SELECT id, email, nom, prenom, role, est_actif, sessions_valid_after
                FROM identity.utilisateurs
                WHERE id = :user_id
                """
            ),
            {"user_id": user_id},
        )
        row = result.one_or_none()
        if row is None:
            return None
        roles = await _load_roles_for_user(session, row.id, row.role)
        return _row_to_user(row, roles)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_scheme),
) -> AuthenticatedUser:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentification requise",
        )

    try:
        payload = SessionTokenVerifier(_auth_settings()).decode_payload(credentials.credentials)
        user_id = int(payload["sub"])
    except (TypeError, KeyError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Jeton de session invalide") from None
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentification indisponible (SESSION_JWT_SECRET manquant côté service)",
        ) from exc
    except SessionTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    user = await _load_user(user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compte non autorisé sur cette plateforme",
        )

    if not user.est_actif:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Compte désactivé. Contactez un administrateur.",
        )

    if session_revoked(payload, user.sessions_valid_after):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session révoquée. Reconnectez-vous.")

    await _touch_user_session(user.id)

    return user


async def _touch_user_session(user_id: int) -> None:
    session_factory = _get_session_factory()
    async with session_factory() as session:
        await session.execute(
            text(
                """
                UPDATE identity.utilisateurs
                SET last_access = now(),
                    activation_date = COALESCE(activation_date, now())
                WHERE id = :user_id
                """
            ),
            {"user_id": user_id},
        )
        await session.commit()


async def require_admin(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé aux administrateurs",
        )
    return user


def _require_roles(*required: str, detail: str):
    async def _guard(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        if not user.has_any_role(*required):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)
        return user

    return _guard


require_role = lambda role, detail=None: _require_roles(
    role, detail=detail or f"Accès réservé au rôle {role}"
)

require_support_or_admin = _require_roles(
    "administrateur",
    "support_administratif",
    detail="Accès réservé au support administratif ou aux administrateurs",
)

require_controle = _require_roles(
    "administrateur",
    "controle_procedure",
    detail="Accès réservé au contrôle procédure ou aux administrateurs",
)

require_validateur = _require_roles(
    "administrateur",
    "validateur",
    detail="Accès réservé aux validateurs ou aux administrateurs",
)

async def require_can_generate(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not can_generate_packages(list(user.roles)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Génération réservée au support administratif ou aux administrateurs",
        )
    return user


async def require_can_submit(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not can_submit_packages(list(user.roles)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Soumission réservée au support administratif ou aux administrateurs",
        )
    return user


async def require_can_review_procedure(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not can_review_procedure(list(user.roles)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Contrôle procédure non autorisé",
        )
    return user


async def require_can_validate_final(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not can_validate_final(list(user.roles)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Validation finale non autorisée",
        )
    return user


async def require_can_view_users(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not can_view_users(list(user.roles)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Liste utilisateurs non autorisée",
        )
    return user
