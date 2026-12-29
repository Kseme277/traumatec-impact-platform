"""Utilitaires de normalisation d'adresses e-mail."""

from __future__ import annotations


def normalize_email(email: str) -> str:
    return email.strip().lower()


def email_local_part(email: str) -> str:
    normalized = normalize_email(email)
    if "@" not in normalized:
        return normalized
    return normalized.split("@", 1)[0]
