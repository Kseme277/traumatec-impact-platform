"""Connexion Google et activation d'invitation."""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.deps.auth import get_current_utilisateur, security_scheme
from fastapi.security import HTTPAuthorizationCredentials
from app.models.utilisateur import Utilisateur
from app.schemas.utilisateur import UtilisateurMeResponse
from app.services.audit_service import record_audit_event
from app.services.google_auth import (
    GoogleAuthError,
    GoogleIdentity,
    GoogleNotConfiguredError,
    verify_google_credential,
)
from app.services.email_service import EmailService
from app.services.invitations import clear_invitation, hash_token, is_expired
from app.services.passwords import (
    AttemptLimiter,
    clear_reset_token,
    hash_password,
    issue_reset_token,
    needs_rehash,
    validate_password_strength,
    verify_password,
)
from app.services.user_linking import resolve_utilisateur_for_google
from app.services.user_roles import load_user_roles
from tip_common.roles import primary_role
from tip_common.security import SessionTokenVerifier, create_session_token

logger = logging.getLogger(__name__)
router = APIRouter()


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=20)
    remember: bool = False


class AcceptInvitationRequest(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    # Soit un jeton Google, soit un mot de passe à définir
    credential: str | None = Field(default=None, min_length=20)
    password: str | None = Field(default=None, max_length=128)


class PasswordLoginRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=255)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    password: str = Field(max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(max_length=128)


class MessageResponse(BaseModel):
    message: str


# 5 échecs / 15 min par identifiant et par IP ; 5 demandes de réinitialisation / heure par adresse
_login_limiter = AttemptLimiter(limit=5, window=900)
_reset_limiter = AttemptLimiter(limit=5, window=3600)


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
    db: AsyncSession,
    settings: Settings,
    utilisateur: Utilisateur,
    *,
    action: str,
    remember: bool = False,
) -> SessionResponse:
    if not utilisateur.est_actif:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Compte désactivé. Contactez un administrateur.")

    now = datetime.now(timezone.utc)
    utilisateur.last_access = now
    if utilisateur.activation_date is None:
        utilisateur.activation_date = now

    try:
        token, ttl = create_session_token(
            settings, user_id=utilisateur.id, email=utilisateur.email, remember=remember
        )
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
    return await _open_session(
        db, settings, utilisateur, action="auth.login", remember=payload.remember
    )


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
    if bool(payload.credential) == bool(payload.password):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="Choisissez un mot de passe ou connectez-vous avec Google.",
        )
    utilisateur = await _get_invited(db, payload.token)

    if payload.credential:
        identity = _verify(settings, payload.credential)
        if identity.email != utilisateur.email:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Cette invitation est destinée à {utilisateur.email}. "
                    f"Connectez-vous avec ce compte Google (vous utilisez {identity.email})."
                ),
            )
        if utilisateur.google_sub and utilisateur.google_sub != identity.sub:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="Compte Google non reconnu pour cet utilisateur"
            )
        utilisateur.google_sub = identity.sub
        if identity.picture:
            utilisateur.avatar_url = identity.picture
    else:
        problem = validate_password_strength(payload.password or "", email=utilisateur.email)
        if problem:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=problem)
        utilisateur.password_hash = hash_password(payload.password or "")

    clear_invitation(utilisateur)
    return await _open_session(db, settings, utilisateur, action="auth.accept_invitation")


def _client_key(request: Request, identifier: str) -> tuple[str, str]:
    from tip_common.http_security import client_ip

    ip = client_ip(request)
    return f"id:{identifier}", f"ip:{ip}"


@router.post("/login", response_model=SessionResponse)
async def login_with_password(
    payload: PasswordLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionResponse:
    identifier = payload.identifier.strip().lower()
    keys = _client_key(request, identifier)
    from tip_common.http_security import client_ip

    if any(_login_limiter.blocked(k) for k in keys):
        await record_audit_event(
            db, actor_id=None, action="auth.login_blocked", entity_type="user", entity_id=identifier,
            payload={"ip": client_ip(request)},
        )
        await db.commit()
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Trop de tentatives. Réessayez dans quelques minutes.",
        )

    result = await db.execute(
        select(Utilisateur).where(
            (func.lower(Utilisateur.email) == identifier) | (func.lower(Utilisateur.username) == identifier)
        )
    )
    utilisateur = result.scalars().first()
    ok = verify_password(payload.password, utilisateur.password_hash if utilisateur else None)
    if not ok or utilisateur is None:
        for k in keys:
            _login_limiter.record(k)
        # Échec tracé (sans le mot de passe) ; un compte réel ciblé alerte les administrateurs (regroupé).
        await record_audit_event(
            db, actor_id=utilisateur.id if utilisateur else None, action="auth.login_failed",
            entity_type="user", entity_id=str(utilisateur.id) if utilisateur else identifier,
            payload={"identifier": identifier, "ip": client_ip(request)},
        )
        if utilisateur is not None:
            from tip_common.notifications import admin_user_ids, notify_grouped

            await notify_grouped(
                db,
                user_ids=await admin_user_ids(db),
                type="security.login_failed",
                group_key=str(utilisateur.id),
                title=f"Connexion par mot de passe refusée : {utilisateur.email}",
                body=f"Tentative avec identifiant et mot de passe (pas via Google) depuis {client_ip(request)}",
                group_title="{n} connexions par mot de passe refusées : " + utilisateur.email,
                group_body=f"Dernier essai depuis {client_ip(request)}",
                link="/admin/audit",
                window_minutes=30,
            )
        await db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Identifiant ou mot de passe incorrect.")

    for k in keys:
        _login_limiter.reset(k)
    if needs_rehash(utilisateur.password_hash):  # migration transparente vers les paramètres scrypt actuels
        utilisateur.password_hash = hash_password(payload.password)
    return await _open_session(
        db, settings, utilisateur, action="auth.login_password", remember=payload.remember
    )


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Réponse identique que l'adresse existe ou non (pas d'énumération de comptes)."""
    generic = MessageResponse(
        message="Si un compte correspond à cette adresse, un e-mail de réinitialisation vient d'être envoyé."
    )
    email = payload.email.strip().lower()
    keys = _client_key(request, email)
    if any(_reset_limiter.blocked(k) for k in keys):
        return generic
    for k in keys:
        _reset_limiter.record(k)

    result = await db.execute(select(Utilisateur).where(func.lower(Utilisateur.email) == email))
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None or not utilisateur.est_actif:
        return generic

    reset_url = issue_reset_token(settings, utilisateur)
    await db.commit()
    if not settings.smtp_enabled:
        logger.warning("SMTP désactivé — lien de réinitialisation pour %s : %s", email, reset_url)
        return generic
    try:
        await EmailService(settings).send_password_reset(
            to_email=utilisateur.email, prenom=utilisateur.prenom, reset_url=reset_url
        )
    except Exception:
        logger.exception("Échec envoi e-mail de réinitialisation à %s", email)
    return generic


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    result = await db.execute(
        select(Utilisateur).where(Utilisateur.reset_token_hash == hash_token(payload.token))
    )
    utilisateur = result.scalar_one_or_none()
    expires = utilisateur.reset_expires_at if utilisateur else None
    if utilisateur is None or expires is None or expires < datetime.now(timezone.utc):
        raise HTTPException(
            status.HTTP_410_GONE, detail="Lien de réinitialisation invalide ou expiré. Refaites une demande."
        )
    problem = validate_password_strength(payload.password, email=utilisateur.email)
    if problem:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=problem)

    utilisateur.password_hash = hash_password(payload.password)
    utilisateur.sessions_valid_after = datetime.now(timezone.utc)  # toutes les sessions ouvertes sont révoquées
    clear_reset_token(utilisateur)
    await record_audit_event(
        db,
        actor_id=utilisateur.id,
        action="auth.reset_password",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"email": utilisateur.email},
    )
    await db.commit()
    return MessageResponse(message="Mot de passe mis à jour. Vous pouvez vous connecter.")


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    payload: ChangePasswordRequest,
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    credentials: HTTPAuthorizationCredentials | None = Depends(security_scheme),
    settings: Settings = Depends(get_settings),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    # Un compte sans mot de passe (Google uniquement) peut en définir un sans mot de passe actuel.
    if utilisateur.password_hash and not verify_password(
        payload.current_password or "", utilisateur.password_hash
    ):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Mot de passe actuel incorrect.")
    problem = validate_password_strength(payload.new_password, email=utilisateur.email)
    if problem:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=problem)
    utilisateur.password_hash = hash_password(payload.new_password)
    # Les autres sessions (émises avant celle-ci) sont révoquées ; la session courante reste valable.
    try:
        issued = int(SessionTokenVerifier(settings).decode_payload(credentials.credentials)["iat"]) if credentials else 0
    except Exception:  # noqa: BLE001
        issued = 0
    # (iat - 1 s : la comparaison est « au plus tard » ; la session courante, émise à l'instant iat, reste valable)
    utilisateur.sessions_valid_after = datetime.fromtimestamp((issued or datetime.now(timezone.utc).timestamp()) - 1, tz=timezone.utc)
    await record_audit_event(
        db,
        actor_id=utilisateur.id,
        action="auth.change_password",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={},
    )
    await db.commit()
    return MessageResponse(message="Mot de passe modifié.")


@router.post("/logout", response_model=MessageResponse)
async def logout(
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Déconnexion côté serveur : les jetons émis jusqu'à maintenant (tous appareils) cessent d'être acceptés."""
    utilisateur.sessions_valid_after = datetime.now(timezone.utc)
    await record_audit_event(
        db, actor_id=utilisateur.id, action="auth.logout", entity_type="user", entity_id=str(utilisateur.id), payload={}
    )
    await db.commit()
    return MessageResponse(message="Déconnecté.")
