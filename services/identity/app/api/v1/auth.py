"""Connexion Google et activation d'invitation."""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.models.utilisateur import Utilisateur
from app.schemas.utilisateur import UtilisateurMeResponse
from app.services.audit_service import record_audit_event
from app.services.google_auth import (
    GoogleAuthError,
    GoogleIdentity,
    GoogleNotConfiguredError,
    verify_google_credential,
)
from app.services.invitations import clear_invitation, hash_token, is_expired
from app.services.user_linking import resolve_utilisateur_for_google
from app.services.user_roles import load_user_roles
from tip_common.roles import primary_role
from tip_common.security import create_session_token

logger = logging.getLogger(__name__)
router = APIRouter()


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=20)


class AcceptInvitationRequest(GoogleLoginRequest):
    token: str = Field(min_length=20, max_length=128)


class InvitationInfo(BaseModel):
    email: str
    prenom: str
    nom: str


class SessionResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UtilisateurMeResponse


def _verify(settings: Settings, credential: str) -> GoogleIdentity:
    try:
        return verify_google_credential(settings, credential)
    except GoogleNotConfiguredError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GoogleAuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


async def _open_session(
    db: AsyncSession, settings: Settings, utilisateur: Utilisateur, *, action: str
) -> SessionResponse:
    if not utilisateur.est_actif:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Compte désactivé. Contactez un administrateur.")

    now = datetime.now(timezone.utc)
    utilisateur.last_access = now
    if utilisateur.activation_date is None:
        utilisateur.activation_date = now

    try:
        token, ttl = create_session_token(settings, user_id=utilisateur.id, email=utilisateur.email)
    except ValueError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentification indisponible (SESSION_JWT_SECRET manquant)",
        ) from exc

    await record_audit_event(
        db,
        actor_id=utilisateur.id,
        action=action,
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"email": utilisateur.email},
    )
    await db.commit()
    await db.refresh(utilisateur)

    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    user = UtilisateurMeResponse.model_validate(utilisateur).model_copy(
        update={"role": primary_role(roles), "roles": roles}
    )
    return SessionResponse(access_token=token, expires_in=ttl, user=user)


@router.post("/google", response_model=SessionResponse)
async def login_with_google(
    payload: GoogleLoginRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionResponse:
    identity = _verify(settings, payload.credential)
    utilisateur = await resolve_utilisateur_for_google(db, identity)
    if utilisateur is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail=(
                f"Aucun compte TIP pour {identity.email}. "
                "Utilisez l'adresse Google de votre invitation ou contactez un administrateur."
            ),
        )
    return await _open_session(db, settings, utilisateur, action="auth.login")


async def _get_invited(db: AsyncSession, token: str) -> Utilisateur:
    result = await db.execute(
        select(Utilisateur).where(Utilisateur.invitation_token_hash == hash_token(token))
    )
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Invitation introuvable ou déjà utilisée")
    if is_expired(utilisateur):
        raise HTTPException(
            status.HTTP_410_GONE,
            detail="Invitation expirée. Demandez à un administrateur de la renvoyer.",
        )
    return utilisateur


@router.get("/invitation/{token}", response_model=InvitationInfo)
async def get_invitation(token: str, db: AsyncSession = Depends(get_db)) -> InvitationInfo:
    utilisateur = await _get_invited(db, token)
    return InvitationInfo(email=utilisateur.email, prenom=utilisateur.prenom, nom=utilisateur.nom)


@router.post("/accept-invitation", response_model=SessionResponse)
async def accept_invitation(
    payload: AcceptInvitationRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionResponse:
    identity = _verify(settings, payload.credential)
    utilisateur = await _get_invited(db, payload.token)

    if identity.email != utilisateur.email:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail=(
                f"Cette invitation est destinée à {utilisateur.email}. "
                f"Connectez-vous avec ce compte Google (vous utilisez {identity.email})."
            ),
        )
    if utilisateur.google_sub and utilisateur.google_sub != identity.sub:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Compte Google non reconnu pour cet utilisateur")

    utilisateur.google_sub = identity.sub
    if identity.picture:
        utilisateur.avatar_url = identity.picture
    clear_invitation(utilisateur)
    return await _open_session(db, settings, utilisateur, action="auth.accept_invitation")
