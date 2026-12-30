"""Chiffrement des identifiants saisis dans l'interface (clés Moodle, SurveyMonkey…) avant stockage.

Fernet (AES-128-CBC + HMAC) avec une clé dérivée par HKDF-SHA256 d'un secret serveur : `INTEGRATIONS_ENCRYPTION_KEY` s'il est défini,
sinon `SESSION_JWT_SECRET`. Si ce secret change, les valeurs déjà chiffrées ne se déchiffrent plus : il faut alors les ressaisir.
"""

from __future__ import annotations

import base64

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


def _fernet(secret: str) -> Fernet:
    if not secret:
        raise ValueError("Aucun secret serveur pour chiffrer les identifiants (SESSION_JWT_SECRET ou INTEGRATIONS_ENCRYPTION_KEY)")
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"tip-integration-credentials", info=b"fernet-v1").derive(secret.encode("utf-8"))
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_secret(secret: str, plaintext: str) -> str:
    return _fernet(secret).encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(secret: str, token: str) -> str | None:
    """Retourne None si le jeton est illisible (secret serveur modifié, donnée corrompue)."""
    try:
        return _fernet(secret).decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None
