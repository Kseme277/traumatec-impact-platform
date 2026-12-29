import logging

from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.models.utilisateur import Utilisateur
from app.services.email_service import EmailService
from app.services.passwords import hash_password
from app.services.invitations import issue_invitation
from app.services.user_roles import load_user_roles, set_user_roles

logger = logging.getLogger(__name__)


async def bootstrap_default_admin() -> None:
    """Crée l'administrateur initial depuis les variables d'environnement (connexion via Google)."""
    settings = get_settings()

    if not settings.bootstrap_admin_email:
        logger.info("Bootstrap admin ignoré : BOOTSTRAP_ADMIN_EMAIL non défini")
        return

    email = settings.bootstrap_admin_email.strip().lower()
    role = "administrateur"

    async with AsyncSessionLocal() as db:
        existing = await db.execute(select(Utilisateur).where(Utilisateur.email == email))
        existing_user = existing.scalar_one_or_none()

        if existing_user:
            roles = await load_user_roles(db, existing_user.id, existing_user.role)
            if role not in roles:
                await set_user_roles(db, existing_user.id, [*roles, role])
                await db.commit()
            if settings.bootstrap_admin_password and not existing_user.password_hash:
                existing_user.password_hash = hash_password(settings.bootstrap_admin_password)
                await db.commit()
                logger.info("Bootstrap admin : mot de passe initial défini pour %s", email)
            logger.info("Bootstrap admin : %s déjà présent en base", email)
            return

        utilisateur = Utilisateur(
            email=email,
            nom=settings.bootstrap_admin_nom or "Admin",
            prenom=settings.bootstrap_admin_prenom or "TIP",
            role=role,
            est_actif=True,
        )
        if settings.bootstrap_admin_password:
            utilisateur.password_hash = hash_password(settings.bootstrap_admin_password)
        invitation_url = issue_invitation(settings, utilisateur)
        db.add(utilisateur)
        await db.flush()
        await set_user_roles(db, utilisateur.id, [role])
        await db.commit()

    logger.info("Administrateur bootstrap créé : %s", email)
    logger.info("Lien d'activation (ou connexion Google directe avec cet e-mail) : %s", invitation_url)
    if settings.smtp_enabled:
        try:
            await EmailService(settings).send_invitation(
                to_email=email,
                prenom=settings.bootstrap_admin_prenom or "TIP",
                nom=settings.bootstrap_admin_nom or "Admin",
                invitation_url=invitation_url,
            )
        except Exception:
            logger.exception("Envoi de l'invitation bootstrap impossible")
