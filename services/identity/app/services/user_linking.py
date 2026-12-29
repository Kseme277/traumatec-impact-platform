"""Association d'une identité Google à un utilisateur TIP."""

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.utilisateur import Utilisateur
from app.services.google_auth import GoogleIdentity

logger = logging.getLogger(__name__)


async def resolve_utilisateur_for_google(
    db: AsyncSession, identity: GoogleIdentity
) -> Utilisateur | None:
    """Retrouve l'utilisateur par identifiant Google, sinon par e-mail exact (première connexion).

    Aucun compte n'est créé ici : l'accès est réservé aux utilisateurs préalablement invités.
    """
    result = await db.execute(select(Utilisateur).where(Utilisateur.google_sub == identity.sub))
    utilisateur = result.scalar_one_or_none()

    if utilisateur is None:
        result = await db.execute(select(Utilisateur).where(Utilisateur.email == identity.email))
        utilisateur = result.scalar_one_or_none()
        if utilisateur is None:
            return None
        if utilisateur.google_sub and utilisateur.google_sub != identity.sub:
            logger.warning("Compte Google différent pour %s — connexion refusée", identity.email)
            return None
        utilisateur.google_sub = identity.sub
        logger.info("Liaison Google ↔ TIP pour %s", identity.email)

    if identity.picture:
        utilisateur.avatar_url = identity.picture
    return utilisateur
