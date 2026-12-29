"""Utilitaires inscription participants : normalisation, code badge, rôles."""

from __future__ import annotations

import re
import secrets
import unicodedata

BADGE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sans 0/O/1/I
BADGE_LENGTH = 10

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")

# Rôle d'inscription -> certificate_role
ROLE_MAP: dict[str, str] = {
    "apprenant": "participant",
    "participant": "participant",
    "enseignant": "enseignant",
    "responsable": "responsable",
}
_ROLE_SYNONYMS: dict[str, str] = {
    "etudiant": "participant",
    "student": "participant",
    "learner": "participant",
    "teacher": "enseignant",
    "formateur": "enseignant",
    "instructor": "enseignant",
    "trainer": "enseignant",
    "manager": "responsable",
    "organisateur": "responsable",
}
VALID_CERTIFICATE_ROLES = ("participant", "enseignant", "responsable")


def generate_badge_code() -> str:
    return "".join(secrets.choice(BADGE_ALPHABET) for _ in range(BADGE_LENGTH))


def strip_accents(value: str) -> str:
    text = unicodedata.normalize("NFKD", value)
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def normalize_email(value: str | None) -> str | None:
    cleaned = (value or "").strip().lower()
    return cleaned or None


def is_valid_email(value: str | None) -> bool:
    cleaned = (value or "").strip()
    return bool(cleaned) and len(cleaned) <= 255 and bool(_EMAIL_RE.match(cleaned))


def normalize_phone(value: str | None) -> str | None:
    """Chiffres uniquement (indicatif conservé) ; '+' et '00' initiaux retirés."""
    raw = (value or "").strip()
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    if raw.startswith("00") or digits.startswith("00"):
        digits = digits[2:]
    return digits or None


def is_valid_phone(value: str | None) -> bool:
    digits = normalize_phone(value)
    return bool(digits) and 8 <= len(digits) <= 15


def map_role(value: str | None, *, default: str = "participant") -> str | None:
    """Convertit un rôle saisi (FR/EN) en certificate_role ; None si inconnu."""
    token = strip_accents((value or "").strip().lower())
    if not token:
        return default
    return ROLE_MAP.get(token) or _ROLE_SYNONYMS.get(token)


def build_full_name(last_name: str, first_name: str) -> str:
    parts = [p for p in ((last_name or "").strip(), (first_name or "").strip()) if p]
    return " ".join(parts) if parts else "Participant"
