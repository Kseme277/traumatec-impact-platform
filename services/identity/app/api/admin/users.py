import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.deps.auth import require_admin
from app.models.utilisateur import Utilisateur
from app.schemas.utilisateur import (
    EmailCheckResponse,
    InvitationActionResponse,
    ToggleStatusResponse,
    UtilisateurCreate,
    UtilisateurCreateResponse,
    UtilisateurResponse,
    UtilisateurRolesUpdate,
)
from app.services.audit_service import record_audit_event
from app.services.invitations import issue_invitation
from app.services.email_service import EmailService
from app.services.user_roles import load_user_roles, set_user_roles
from tip_common.email_identity import email_local_part, normalize_email
from tip_common.roles import normalize_roles, primary_role

logger = logging.getLogger(__name__)

router = APIRouter()


async def _deliver_invitation_email(
    settings,
    *,
    to_email: str,
    prenom: str,
    nom: str,
    invitation_url: str,
) -> tuple[bool, str | None]:
    """Envoie l'invitation par e-mail. Sans SMTP, l'administrateur transmet le lien lui-même."""
    if not settings.smtp_enabled:
        return False, (
            "L'envoi d'e-mails n'est pas activé (SMTP_ENABLED). "
            "Copiez le lien d'invitation ci-dessous et transmettez-le à l'utilisateur."
        )
    try:
        sent = await EmailService(settings).send_invitation(
            to_email=to_email,
            prenom=prenom,
            nom=nom,
            invitation_url=invitation_url,
        )
    except Exception:
        logger.exception("Échec envoi invitation à %s", to_email)
        return False, (
            "L'e-mail n'a pas pu être envoyé. "
            "Copiez le lien d'invitation ci-dessous et transmettez-le à l'utilisateur."
        )
    if sent:
        return True, "Vérifiez aussi le dossier Courrier indésirable si le message n'apparaît pas."
    return False, "Copiez le lien d'invitation ci-dessous et transmettez-le à l'utilisateur."


async def _user_response(
    db: AsyncSession,
    utilisateur: Utilisateur,
    *,
    avatar_url: str | None = None,
) -> UtilisateurResponse:
    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    primary = primary_role(roles)
    if avatar_url is None:
        avatar_url = utilisateur.avatar_url
    return UtilisateurResponse(
        id=utilisateur.id,
        username=utilisateur.username,
        email=utilisateur.email,
        nom=utilisateur.nom,
        prenom=utilisateur.prenom,
        phone=utilisateur.phone,
        role=primary,
        roles=roles,
        est_actif=utilisateur.est_actif,
        created_at=utilisateur.created_at,
        activation_date=utilisateur.activation_date,
        deactivation_date=utilisateur.deactivation_date,
        last_access=utilisateur.last_access,
        avatar_url=avatar_url,
    )


@router.get("/check-email", response_model=EmailCheckResponse)
async def check_invitation_email(
    email: str,
    _: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> EmailCheckResponse:
    """Vérifie qu'aucun utilisateur TIP n'existe déjà avec cet e-mail."""
    normalized = normalize_email(email)
    result = await db.execute(select(Utilisateur).where(Utilisateur.email == normalized))
    tip_exists = result.scalar_one_or_none() is not None
    return EmailCheckResponse(
        normalized_email=normalized,
        tip_exists=tip_exists,
        can_create=not tip_exists,
        message="Cet email est déjà enregistré dans TIP." if tip_exists else None,
    )


@router.post("/create", response_model=UtilisateurCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_utilisateur(
    payload: UtilisateurCreate,
    admin: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> UtilisateurCreateResponse:
    settings = get_settings()
    normalized_email = normalize_email(str(payload.email))

    existing = await db.execute(select(Utilisateur).where(Utilisateur.email == normalized_email))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un utilisateur avec cet email existe déjà",
        )

    roles = normalize_roles(
        list(payload.roles or []),
        fallback_role=payload.role or "support_administratif",
    )
    primary = primary_role(roles)

    username = (payload.username or email_local_part(normalized_email) or "user").strip().lower()
    base_username = username
    suffix = 1
    while True:
        check = await db.execute(select(Utilisateur).where(Utilisateur.username == username))
        if check.scalar_one_or_none() is None:
            break
        suffix += 1
        username = f"{base_username}{suffix}"

    utilisateur = Utilisateur(
        username=username,
        email=normalized_email,
        nom=payload.nom,
        prenom=payload.prenom,
        phone=payload.phone,
        role=primary,
        est_actif=True,
    )
    invitation_url = issue_invitation(settings, utilisateur)
    db.add(utilisateur)
    await db.flush()
    await set_user_roles(db, utilisateur.id, roles)
    await record_audit_event(
        db,
        actor_id=admin.id,
        action="user.create",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"email": utilisateur.email, "role": utilisateur.role},
    )
    await db.commit()
    await db.refresh(utilisateur)

    invitation_sent, invitation_hint = await _deliver_invitation_email(
        settings,
        to_email=utilisateur.email,
        prenom=utilisateur.prenom,
        nom=utilisateur.nom,
        invitation_url=invitation_url,
    )
    return UtilisateurCreateResponse(
        id=utilisateur.id,
        email=utilisateur.email,
        nom=utilisateur.nom,
        prenom=utilisateur.prenom,
        role=primary,
        roles=roles,
        est_actif=utilisateur.est_actif,
        created_at=utilisateur.created_at,
        invitation_sent=invitation_sent,
        invitation_url=invitation_url,
        invitation_hint=invitation_hint,
    )


@router.get("", response_model=list[UtilisateurResponse])
async def list_utilisateurs(
    _: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[UtilisateurResponse]:
    result = await db.execute(select(Utilisateur).order_by(Utilisateur.created_at.desc()))
    users = list(result.scalars().all())
    return [await _user_response(db, user) for user in users]


@router.patch("/{user_id}/roles", response_model=UtilisateurResponse)
async def update_utilisateur_roles(
    user_id: int,
    payload: UtilisateurRolesUpdate,
    admin: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> UtilisateurResponse:
    if admin.id == user_id and "administrateur" not in normalize_roles(list(payload.roles)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vous ne pouvez pas retirer votre propre rôle administrateur",
        )

    result = await db.execute(select(Utilisateur).where(Utilisateur.id == user_id))
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")

    roles = normalize_roles(list(payload.roles))
    await set_user_roles(db, utilisateur.id, roles)
    utilisateur.role = primary_role(roles)


    await record_audit_event(
        db,
        actor_id=admin.id,
        action="user.update_roles",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"roles": roles},
    )
    await db.commit()
    await db.refresh(utilisateur)
    return await _user_response(db, utilisateur)


@router.patch("/{user_id}/toggle-status", response_model=ToggleStatusResponse)
async def toggle_utilisateur_status(
    user_id: int,
    admin: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ToggleStatusResponse:
    if admin.id == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vous ne pouvez pas désactiver votre propre compte",
        )

    result = await db.execute(select(Utilisateur).where(Utilisateur.id == user_id))
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")

    utilisateur.est_actif = not utilisateur.est_actif
    if utilisateur.est_actif:
        utilisateur.deactivation_date = None
    else:
        utilisateur.deactivation_date = datetime.now(timezone.utc)

    await record_audit_event(
        db,
        actor_id=admin.id,
        action="user.toggle_status",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"est_actif": utilisateur.est_actif},
    )
    await db.commit()
    await db.refresh(utilisateur)

    state = "activé" if utilisateur.est_actif else "désactivé"
    return ToggleStatusResponse(
        id=utilisateur.id,
        est_actif=utilisateur.est_actif,
        message=f"Utilisateur {state} avec succès",
    )


@router.post("/{user_id}/resend-invitation", response_model=InvitationActionResponse)
async def resend_invitation(
    user_id: int,
    admin: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> InvitationActionResponse:
    settings = get_settings()

    result = await db.execute(select(Utilisateur).where(Utilisateur.id == user_id))
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")

    if not utilisateur.est_actif:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Impossible de renvoyer une invitation à un utilisateur désactivé",
        )

    invitation_url = issue_invitation(settings, utilisateur)
    await record_audit_event(
        db,
        actor_id=admin.id,
        action="user.resend_invitation",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"email": utilisateur.email},
    )
    await db.commit()

    invitation_sent, hint = await _deliver_invitation_email(
        settings,
        to_email=utilisateur.email,
        prenom=utilisateur.prenom,
        nom=utilisateur.nom,
        invitation_url=invitation_url,
    )
    message = f"Invitation renvoyée à {utilisateur.email}" if invitation_sent else "Nouveau lien d'invitation généré"
    return InvitationActionResponse(
        id=utilisateur.id,
        est_actif=utilisateur.est_actif,
        message=message,
        invitation_url=invitation_url,
        invitation_sent=invitation_sent,
        invitation_hint=hint,
    )


@router.delete("/{user_id}", response_model=ToggleStatusResponse)
async def delete_utilisateur(
    user_id: int,
    admin: Utilisateur = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ToggleStatusResponse:
    if admin.id == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vous ne pouvez pas supprimer votre propre compte",
        )

    result = await db.execute(select(Utilisateur).where(Utilisateur.id == user_id))
    utilisateur = result.scalar_one_or_none()
    if utilisateur is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Utilisateur introuvable")

    jobs = await db.execute(
        text("SELECT COUNT(*) FROM docgen.generation_jobs WHERE requested_by_id = :id"),
        {"id": user_id},
    )
    if int(jobs.scalar_one()) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cet utilisateur a des générations associées. Désactivez-le plutôt.",
        )

    imports = await db.execute(
        text("SELECT COUNT(*) FROM events.annual_imports WHERE imported_by_id = :id"),
        {"id": user_id},
    )
    if int(imports.scalar_one()) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cet utilisateur a des imports associés. Désactivez-le plutôt.",
        )

    await record_audit_event(
        db,
        actor_id=admin.id,
        action="user.delete",
        entity_type="user",
        entity_id=str(user_id),
        payload={"email": utilisateur.email},
    )
    await db.delete(utilisateur)
    await db.commit()

    return ToggleStatusResponse(
        id=user_id,
        est_actif=False,
        message=f"Utilisateur {utilisateur.prenom} {utilisateur.nom} supprimé",
    )
