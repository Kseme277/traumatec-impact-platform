"""Création de participants (inscription publique, saisie manuelle, import par bloc) avec anti-doublons."""

from __future__ import annotations

import csv
import io
import logging
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from openpyxl import load_workbook
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.participant import Participant
from app.services.registration_utils import (
    build_full_name,
    is_valid_email,
    is_valid_phone,
    map_role,
    normalize_email,
    normalize_phone,
    strip_accents,
)
from tip_common.participant_identity import participant_identity_key

logger = logging.getLogger(__name__)

MAX_IMPORT_ROWS = 5000


_GENDER_F = {"f", "femme", "feminin", "female", "woman", "mme", "mlle", "madame", "mademoiselle", "mrs", "ms", "miss"}
_GENDER_M = {"m", "h", "homme", "masculin", "male", "man", "mr", "mm", "monsieur", "mister"}
_GENDER_X = {"x", "autre", "other", "non binaire", "nb"}


def normalize_gender(value: str | None) -> str | None:
    """Genre -> 'F' | 'M' | 'X' | None (accepte Genre/Sexe/Civilité : M., Mme, Mlle, Mr, Homme, Female...)."""
    key = strip_accents(str(value or "").strip().lower()).rstrip(".").strip()
    if key in _GENDER_F:
        return "F"
    if key in _GENDER_M:
        return "M"
    if key in _GENDER_X:
        return "X"
    return None  # vide, « Dr », « Pr »... : non déterminable


class DuplicateParticipantError(Exception):
    """E-mail ou téléphone déjà inscrit sur l'événement."""


@dataclass
class NewParticipant:
    last_name: str
    first_name: str
    email: str | None
    phone: str | None
    profession: str | None
    institution: str | None
    certificate_role: str
    source: str  # import | manual | self
    payment_status: str = "not_required"
    gender: str | None = None  # F | M | X


async def find_duplicate(
    db: AsyncSession, event_id: UUID, *, email_norm: str | None, phone_norm: str | None
) -> Participant | None:
    """Participant existant de l'événement avec le même e-mail ou le même téléphone."""
    conditions = []
    if email_norm:
        conditions.append(Participant.email_normalized == email_norm)
        conditions.append(Participant.identity_key == f"email:{email_norm}")
    if phone_norm:
        conditions.append(Participant.phone_normalized == phone_norm)
    if not conditions:
        return None
    from sqlalchemy import or_

    result = await db.execute(
        select(Participant).where(Participant.event_id == event_id, or_(*conditions)).limit(1)
    )
    return result.scalar_one_or_none()


async def create_participant(db: AsyncSession, event_id: UUID, data: NewParticipant) -> Participant:
    """Crée un participant. Lève DuplicateParticipantError si e-mail/téléphone déjà présent."""
    email_norm = normalize_email(data.email)
    phone_norm = normalize_phone(data.phone)
    if await find_duplicate(db, event_id, email_norm=email_norm, phone_norm=phone_norm):
        raise DuplicateParticipantError

    full_name = build_full_name(data.last_name, data.first_name)
    participant = Participant(
        event_id=event_id,
        full_name=full_name,
        last_name=data.last_name.strip() or None,
        first_name=data.first_name.strip() or None,
        hospital=(data.institution or "").strip() or None,
        email=(data.email or "").strip() or None,
        email_normalized=email_norm,
        phone=(data.phone or "").strip() or None,
        phone_normalized=phone_norm,
        profession=(data.profession or "").strip() or None,
        gender=normalize_gender(data.gender),
        certificate_role=data.certificate_role,
        identity_key=participant_identity_key(
            email=email_norm, last_name=data.last_name, first_name=data.first_name, full_name=full_name
        ),
        registration_source=data.source,
        payment_status=data.payment_status,
    )
    try:
        async with db.begin_nested():
            db.add(participant)
            await db.flush()
    except IntegrityError as exc:
        logger.info("Conflit d'unicité à la création d'un participant (event=%s)", event_id)
        raise DuplicateParticipantError from exc
    return participant


# ---------------------------------------------------------------------------
# Import par bloc CSV / Excel
# ---------------------------------------------------------------------------

_COLUMN_ALIASES: dict[str, str] = {
    "nom": "last_name",
    "lastname": "last_name",
    "last_name": "last_name",
    "surname": "last_name",
    "family_name": "last_name",
    "prenom": "first_name",
    "prenoms": "first_name",
    "firstname": "first_name",
    "first_name": "first_name",
    "given_name": "first_name",
    "email": "email",
    "e_mail": "email",
    "mail": "email",
    "courriel": "email",
    "telephone": "phone",
    "tel": "phone",
    "phone": "phone",
    "mobile": "phone",
    "portable": "phone",
    "gsm": "phone",
    "profession": "profession",
    "metier": "profession",
    "job": "profession",
    "genre": "gender",
    "sexe": "gender",
    "gender": "gender",
    "sex": "gender",
    "civilite": "gender",
    "titre": "gender",
    "title": "gender",
    "institution": "institution",
    "etablissement": "institution",
    "organisation": "institution",
    "organization": "institution",
    "hopital": "institution",
    "formation_sanitaire": "institution",
    "role": "role",
    "statut": "role",
    "status": "role",
}


def _normalize_header(value: Any) -> str:
    text = strip_accents(str(value or "").strip().lower())
    return "_".join(text.replace("-", " ").replace("'", " ").split())


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def parse_block_file(content: bytes, filename: str) -> list[dict[str, str]]:
    """Lit un .csv/.xlsx et retourne des lignes {last_name, first_name, ..., _row}."""
    lower = (filename or "").lower()
    if lower.endswith(".csv"):
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = content.decode("latin-1")
        sample = text[:4096]
        try:
            delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
        except csv.Error:
            delimiter = ";" if sample.count(";") > sample.count(",") else ","
        raw_rows = [list(r) for r in csv.reader(io.StringIO(text), delimiter=delimiter)]
    elif lower.endswith(".xlsx"):
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        sheet = workbook.active
        raw_rows = [[_cell(c) for c in row] for row in sheet.iter_rows(values_only=True)]
        workbook.close()
    else:
        raise ValueError("Format non pris en charge : utilisez un fichier .csv ou .xlsx")

    header_index = next((i for i, row in enumerate(raw_rows) if any(_cell(c) for c in row)), None)
    if header_index is None:
        raise ValueError("Le fichier est vide")
    columns = [_COLUMN_ALIASES.get(_normalize_header(h)) for h in raw_rows[header_index]]
    if "last_name" not in columns and "first_name" not in columns:
        raise ValueError(
            "Colonnes introuvables : le fichier doit contenir au moins « nom » et « prénom » "
            "(ainsi que email, téléphone, profession, genre, institution, rôle)."
        )

    parsed: list[dict[str, str]] = []
    for offset, row in enumerate(raw_rows[header_index + 1 :], start=header_index + 2):
        if not any(_cell(c) for c in row):
            continue
        record = {"_row": str(offset)}
        for idx, key in enumerate(columns):
            if key and idx < len(row) and key not in record:
                record[key] = _cell(row[idx])
        parsed.append(record)
    if len(parsed) > MAX_IMPORT_ROWS:
        raise ValueError(f"Trop de lignes (maximum {MAX_IMPORT_ROWS}).")
    return parsed


def validate_block_row(record: dict[str, str]) -> tuple[NewParticipant | None, str | None]:
    last_name = record.get("last_name", "").strip()
    first_name = record.get("first_name", "").strip()
    if not last_name and not first_name:
        return None, "Nom et prénom manquants"
    email = record.get("email", "").strip()
    phone = record.get("phone", "").strip()
    if not email and not phone:
        return None, "E-mail ou téléphone requis"
    if email and not is_valid_email(email):
        return None, "E-mail invalide"
    if phone and not is_valid_phone(phone):
        return None, "Téléphone invalide"
    role = map_role(record.get("role"))
    if role is None:
        return None, f"Rôle inconnu : {record.get('role', '')}"
    return (
        NewParticipant(
            last_name=last_name,
            first_name=first_name,
            email=email or None,
            phone=phone or None,
            profession=record.get("profession") or None,
            gender=normalize_gender(record.get("gender")),
            institution=record.get("institution") or None,
            certificate_role=role,
            source="import",
        ),
        None,
    )


async def refresh_participants_real(db: AsyncSession, event) -> None:
    """Met à jour events.participants_real avec le nombre réel de participants."""
    total = (
        await db.execute(
            select(func.count()).select_from(Participant).where(Participant.event_id == event.id)
        )
    ).scalar_one()
    event.participants_real = total
