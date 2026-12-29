"""Vérification des jetons d'identité Google (OpenID Connect)."""

from __future__ import annotations

from dataclasses import dataclass

import jwt
from jwt import PyJWKClient

from app.core.config import Settings

GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")

_jwks_client: PyJWKClient | None = None


class GoogleAuthError(Exception):
    pass


class GoogleNotConfiguredError(GoogleAuthError):
    pass


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    given_name: str
    family_name: str
    picture: str | None


def _client() -> PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True)
    return _jwks_client


def verify_google_credential(settings: Settings, credential: str) -> GoogleIdentity:
    """Valide signature, audience, émetteur, expiration et e-mail vérifié."""
    if not settings.google_client_id:
        raise GoogleNotConfiguredError("Connexion Google non configurée (GOOGLE_CLIENT_ID manquant)")

    try:
        signing_key = _client().get_signing_key_from_jwt(credential)
        payload = jwt.decode(
            credential,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.google_client_id,
            leeway=30,
            options={"require": ["exp", "sub", "iss", "aud"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise GoogleAuthError("Jeton Google expiré. Reconnectez-vous.") from exc
    except jwt.PyJWTError as exc:
        raise GoogleAuthError("Jeton Google invalide") from exc
    except Exception as exc:  # réseau / récupération des clés
        raise GoogleAuthError("Impossible de valider le jeton Google. Réessayez.") from exc

    if payload.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleAuthError("Émetteur du jeton Google invalide")

    email = str(payload.get("email") or "").strip().lower()
    if not email or payload.get("email_verified") is not True:
        raise GoogleAuthError("L'adresse e-mail du compte Google n'est pas vérifiée")

    return GoogleIdentity(
        sub=str(payload["sub"]),
        email=email,
        given_name=str(payload.get("given_name") or ""),
        family_name=str(payload.get("family_name") or ""),
        picture=payload.get("picture") or None,
    )
