from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps.auth import get_current_utilisateur
from app.core.database import get_db
from app.models.utilisateur import Utilisateur
from app.schemas.utilisateur import UtilisateurMeResponse, UtilisateurMeUpdate
from app.services.audit_service import record_audit_event
from app.services.user_roles import load_user_roles
from tip_common.roles import primary_role

router = APIRouter()


def _to_me_response(utilisateur: Utilisateur, roles: list[str]) -> UtilisateurMeResponse:
    return UtilisateurMeResponse(
        id=utilisateur.id,
        avatar_url=utilisateur.avatar_url,
        username=utilisateur.username,
        email=utilisateur.email,
        nom=utilisateur.nom,
        prenom=utilisateur.prenom,
        phone=utilisateur.phone,
        job_title=utilisateur.job_title,
        organisation=utilisateur.organisation,
        has_password=bool(utilisateur.password_hash),
        has_google=bool(utilisateur.google_sub),
        role=primary_role(roles),
        roles=roles,
        est_actif=utilisateur.est_actif,
        created_at=utilisateur.created_at,
        activation_date=utilisateur.activation_date,
        deactivation_date=utilisateur.deactivation_date,
        last_access=utilisateur.last_access,
    )


@router.get("/me", response_model=UtilisateurMeResponse)
async def get_me(
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    db: AsyncSession = Depends(get_db),
) -> UtilisateurMeResponse:
    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    return _to_me_response(utilisateur, roles)


@router.patch("/me", response_model=UtilisateurMeResponse)
async def update_me(
    payload: UtilisateurMeUpdate,
    utilisateur: Utilisateur = Depends(get_current_utilisateur),
    db: AsyncSession = Depends(get_db),
) -> Utilisateur:
    utilisateur.nom = payload.nom.strip()
    utilisateur.prenom = payload.prenom.strip()
    # Champs optionnels : une chaîne vide efface la valeur.
    utilisateur.phone = (payload.phone or "").strip() or None
    utilisateur.job_title = (payload.job_title or "").strip() or None
    utilisateur.organisation = (payload.organisation or "").strip() or None
    username = (payload.username or "").strip() or None
    if username is not None and len(username) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Nom d'utilisateur trop court (2 caractères minimum).")
    if username != utilisateur.username:
        if username is not None:
            taken = await db.scalar(
                select(Utilisateur.id).where(Utilisateur.username == username, Utilisateur.id != utilisateur.id)
            )
            if taken:
                raise HTTPException(status.HTTP_409_CONFLICT, detail="Ce nom d'utilisateur est déjà utilisé.")
        utilisateur.username = username

    await record_audit_event(
        db,
        actor_id=utilisateur.id,
        action="profile.update",
        entity_type="user",
        entity_id=str(utilisateur.id),
        payload={"prenom": utilisateur.prenom, "nom": utilisateur.nom, "username": utilisateur.username},
    )
    await db.commit()
    await db.refresh(utilisateur)
    roles = await load_user_roles(db, utilisateur.id, utilisateur.role)
    return _to_me_response(utilisateur, roles)
