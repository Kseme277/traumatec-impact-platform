"""Endpoints publics (sans authentification) : fiche d'inscription et inscription à un événement."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from uuid import UUID

from tip_common.audit import record_audit_event
from tip_common.http_security import rate_limit
from tip_common.notifications import admin_user_ids, notify_grouped
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.schemas.registration import (
    PublicEventResponse,
    RegistrationPayload,
    RegistrationResponse,
)
from app.services.badge_email import send_badge_email
from app.services.participant_registration import (
    DuplicateParticipantError,
    NewParticipant,
    create_participant,
    refresh_participants_real,
)
from app.services.registration_utils import ROLE_MAP, is_valid_email, is_valid_phone

logger = logging.getLogger(__name__)

router = APIRouter()

RATE_LIMIT_MAX = 10
RATE_LIMIT_WINDOW_SECONDS = 3600
_attempts: dict[str, deque[float]] = defaultdict(deque)


def _client_ip(request: Request) -> str:
    from tip_common.http_security import client_ip

    return client_ip(request)


def _check_rate_limit(ip: str) -> None:
    now = time.monotonic()
    bucket = _attempts[ip]
    while bucket and now - bucket[0] > RATE_LIMIT_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX:
        logger.warning("Limite d'inscriptions atteinte pour une adresse IP")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Trop de tentatives d'inscription. Veuillez réessayer plus tard.",
        )
    bucket.append(now)
    if len(_attempts) > 10_000:  # borne mémoire : purge des IP inactives
        for key in [k for k, v in _attempts.items() if not v or now - v[-1] > RATE_LIMIT_WINDOW_SECONDS]:
            _attempts.pop(key, None)


@router.get("/events/{event_id}", response_model=PublicEventResponse, dependencies=[Depends(rate_limit(60, 60))])
async def get_public_event(event_id: UUID, db: AsyncSession = Depends(get_db)) -> PublicEventResponse:
    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    return PublicEventResponse(
        id=event.id,
        title=event.title,
        city=event.city,
        country=event.country,
        start_date=event.start_date,
        end_date=event.end_date,
        registration_open=event.registration_open,
        registration_paid=event.registration_paid,
        registration_fee=event.registration_fee,
        registration_currency=event.registration_currency,
    )


@router.post(
    "/events/{event_id}/register",
    response_model=RegistrationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register_to_event(
    event_id: UUID,
    payload: RegistrationPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> RegistrationResponse:
    _check_rate_limit(_client_ip(request))

    event = await db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Événement introuvable")
    if not event.registration_open:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Les inscriptions sont fermées pour cet événement",
        )
    if not payload.consent:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le consentement est obligatoire pour s'inscrire",
        )
    if not is_valid_email(payload.email):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Adresse e-mail invalide")
    if not is_valid_phone(payload.phone):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Numéro de téléphone invalide")

    payment_status = "pending" if event.registration_paid else "not_required"
    try:
        participant = await create_participant(
            db,
            event_id,
            NewParticipant(
                last_name=payload.last_name,
                first_name=payload.first_name,
                email=payload.email,
                phone=payload.phone,
                profession=payload.profession,
                gender=payload.gender,
                institution=payload.institution,
                certificate_role=ROLE_MAP[payload.role],
                source="self",
                payment_status=payment_status,
            ),
        )
    except DuplicateParticipantError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Déjà inscrit") from None

    await refresh_participants_real(db, event)
    await record_audit_event(
        db,
        actor_id=None,
        action="participant.self_registered",
        entity_type="event",
        entity_id=str(event_id),
        payload={"participant_id": str(participant.id), "name": participant.full_name, "role": payload.role},
    )
    recipients = await admin_user_ids(db)
    if event.organizer_responsible_user_id:
        recipients.add(event.organizer_responsible_user_id)
    await notify_grouped(
        db,
        user_ids=recipients,
        type="registration.new",
        group_key=str(event_id),
        title=f"Nouvelle inscription : {participant.full_name}",
        body=f"{event.title} — inscription en ligne",
        group_title="{n} nouvelles inscriptions",
        group_body=f"{event.title} — dernière : {participant.full_name}",
        link=f"/evenements/{event_id}?tab=participants",
        extra_payload={"event_id": str(event_id)},
    )
    await db.commit()
    logger.info("Inscription publique enregistrée (event=%s, participant=%s)", event_id, participant.id)

    if participant.email:  # e-mail du badge numérique, après le commit, sans bloquer la réponse
        background_tasks.add_task(send_badge_email, event_id, participant.id)

    message = "Inscription enregistrée. Conservez votre badge pour l'accueil."
    if payment_status == "pending":
        message = "Inscription enregistrée. Le paiement est en attente de confirmation."
    return RegistrationResponse(
        badge_code=participant.badge_code or "", payment_status=payment_status, message=message
    )
