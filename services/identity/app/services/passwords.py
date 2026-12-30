"""Hachage de mots de passe (scrypt, bibliothèque standard) et jetons de réinitialisation."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from app.core.config import Settings
from app.models.utilisateur import Utilisateur
from app.services.invitations import hash_token

# OWASP Password Storage Cheat Sheet : scrypt N=2^15, r=8, p=3 (≈ 32 Mio de mémoire). Les anciens hachages restent valables
# (paramètres stockés dans la valeur) et sont migrés vers ces paramètres à la prochaine connexion réussie.
_N, _R, _P = 2**15, 8, 3
_MAX_N = 2**18  # borne les paramètres lus en base (évite une consommation mémoire abusive)
_MAXMEM = 256 * 1024 * 1024
MIN_PASSWORD_LENGTH = 12
COMMON_PASSWORDS = frozenset(
    {
        "password", "motdepasse", "azertyuiop", "qwertyuiop", "123456789012", "administrateur", "administrator",
        "traumatec", "aoalliance", "welcome12345", "bienvenue123", "changeme1234", "letmein12345", "passw0rd1234",
    }
)
RESET_TTL_MINUTES = 60


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=_N, r=_R, p=_P, dklen=32, maxmem=_MAXMEM)
    return f"scrypt${_N}${_R}${_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    """Toujours exécuter un calcul complet, même sans mot de passe enregistré (anti timing)."""
    if not stored:
        hashlib.scrypt(b"x", salt=b"0" * 16, n=_N, r=_R, p=_P, dklen=32, maxmem=_MAXMEM)
        return False
    try:
        _, n, r, p, salt_b64, digest_b64 = stored.split("$")
        if int(n) > _MAX_N or int(r) > 32 or int(p) > 16:
            return False
        expected = base64.b64decode(digest_b64)
        digest = hashlib.scrypt(
            password.encode("utf-8"),
            salt=base64.b64decode(salt_b64),
            n=int(n), r=int(r), p=int(p), dklen=len(expected), maxmem=_MAXMEM,
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)


def needs_rehash(stored: str | None) -> bool:
    """Vrai si le hachage a été produit avec des paramètres plus faibles que les paramètres actuels."""
    if not stored:
        return False
    try:
        _, n, r, p, *_ = stored.split("$")
        return (int(n), int(r), int(p)) != (_N, _R, _P)
    except ValueError:
        return True


def validate_password_strength(password: str, *, email: str | None = None) -> str | None:
    """Règles inspirées de NIST SP 800-63B et OWASP ASVS 2.1 : longueur, liste noire, pas de lien avec l'identifiant."""
    if len(password) < MIN_PASSWORD_LENGTH:
        return f"Le mot de passe doit contenir au moins {MIN_PASSWORD_LENGTH} caractères."
    if len(password) > 128:
        return "Le mot de passe est trop long (128 caractères maximum)."
    if password.isdigit() or password.isalpha():
        return "Le mot de passe doit mélanger lettres et chiffres (ou symboles)."
    low = password.lower()
    if low in COMMON_PASSWORDS or len(set(low)) < 5:
        return "Ce mot de passe est trop courant ou trop répétitif."
    if email:
        local = email.split("@", 1)[0].lower()
        if len(local) >= 4 and local in low:
            return "Le mot de passe ne doit pas contenir votre identifiant."
    return None


def issue_reset_token(settings: Settings, utilisateur: Utilisateur) -> str:
    token = secrets.token_urlsafe(32)
    utilisateur.reset_token_hash = hash_token(token)
    utilisateur.reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=RESET_TTL_MINUTES)
    return f"{settings.app_public_url.rstrip('/')}/reset-password?token={token}"


def clear_reset_token(utilisateur: Utilisateur) -> None:
    utilisateur.reset_token_hash = None
    utilisateur.reset_expires_at = None


class AttemptLimiter:
    """Limite en mémoire : max `limit` tentatives par clé sur `window` secondes."""

    def __init__(self, limit: int, window: int) -> None:
        self._limit = limit
        self._window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def blocked(self, key: str) -> bool:
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] > self._window:
            hits.popleft()
        return len(hits) >= self._limit

    def record(self, key: str) -> None:
        self._hits[key].append(time.monotonic())

    def reset(self, key: str) -> None:
        self._hits.pop(key, None)
