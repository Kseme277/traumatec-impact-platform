"""Badge numérique public : « Mon badge » (programme, support numérique) à partir du code du badge.

Ne renvoie ni e-mail, ni téléphone, ni données de paiement.
"""

from __future__ import annotations

import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from tip_common.http_security import rate_limit
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.models.event_presentation import EventPresentation
from app.models.participant import Participant
from app.services.badge_image import event_venue, png_to_pdf, render_badge_png

router = APIRouter()

_CODE_RE = re.compile(r"^[A-Za-z0-9]{4,12}$")


class PublicBadgeParticipant(BaseModel):
    full_name: str
    role: str
    institution: str | None = None
    badge_code: str


class PublicBadgeEvent(BaseModel):
    title: str
    start_date: date | None = None
    end_date: date | None = None
    city: str | None = None
    country: str | None = None


class PublicProgramItem(BaseModel):
    day: date
    start_time: str | None = None
    end_time: str | None = None
    title: str
    speaker_name: str | None = None
    room: str | None = None


class PublicSupportLink(BaseModel):
    title: str
    url: str


class PublicBadgeResponse(BaseModel):
    participant: PublicBadgeParticipant
    event: PublicBadgeEvent
    program: list[PublicProgramItem]
    support: list[PublicSupportLink]


async def _load(db: AsyncSession, code: str) -> tuple[Participant, Event]:
    if not _CODE_RE.match(code):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Badge introuvable")
    participant = (
        await db.execute(select(Participant).where(Participant.badge_code == code.upper()))
    ).scalar_one_or_none()
    event = await db.get(Event, participant.event_id) if participant else None
    if participant is None or event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Badge introuvable")
    return participant, event


def _support_links(event: Event) -> list[PublicSupportLink]:
    """Liens du support numérique : metadata_json['digital_support'] = [{title, url}] (http/https uniquement)."""
    raw = (event.metadata_json or {}).get("digital_support")
    links: list[PublicSupportLink] = []
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict):
                url = str(item.get("url") or "").strip()
                if url.lower().startswith(("http://", "https://")):
                    links.append(PublicSupportLink(title=str(item.get("title") or url)[:200], url=url[:1000]))
    return links


@router.get("/badges/{code}", response_model=PublicBadgeResponse, dependencies=[Depends(rate_limit(30, 60))])
async def get_public_badge(code: str, db: AsyncSession = Depends(get_db)) -> PublicBadgeResponse:
    participant, event = await _load(db, code)
    rows = (
        await db.execute(
            select(EventPresentation)
            .where(EventPresentation.event_id == event.id)
            .order_by(
                EventPresentation.day,
                EventPresentation.position,
                EventPresentation.start_time,
                EventPresentation.created_at,
            )
        )
    ).scalars().all()
    return PublicBadgeResponse(
        participant=PublicBadgeParticipant(
            full_name=participant.full_name,
            role=participant.certificate_role,
            institution=participant.hospital,
            badge_code=participant.badge_code or "",
        ),
        event=PublicBadgeEvent(
            title=event.title,
            start_date=event.start_date,
            end_date=event.end_date,
            city=event.city,
            country=event.country,
        ),
        program=[
            PublicProgramItem(
                day=r.day,
                start_time=r.start_time.strftime("%H:%M") if r.start_time else None,
                end_time=r.end_time.strftime("%H:%M") if r.end_time else None,
                title=r.title,
                speaker_name=r.speaker_name,
                room=r.room,
            )
            for r in rows
        ],
        support=_support_links(event),
    )


@router.get("/badges/{code}/badge.png", dependencies=[Depends(rate_limit(20, 60))])
async def get_public_badge_png(code: str, db: AsyncSession = Depends(get_db)) -> Response:
    participant, event = await _load(db, code)
    png = render_badge_png(
        badge_code=participant.badge_code or "",
        full_name=participant.full_name,
        role=participant.certificate_role,
        institution=participant.hospital,
        event_title=event.title,
        start_date=event.start_date,
        end_date=event.end_date,
        city=event.city,
        country=event.country,
        first_name=participant.first_name,
        last_name=participant.last_name,
        venue=event_venue(event),
    )
    return Response(
        content=png,
        media_type="image/png",
        headers={
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": f'inline; filename="badge-{participant.badge_code}.png"',
        },
    )


@router.get("/badges/{code}/badge.pdf", dependencies=[Depends(rate_limit(20, 60))])
async def get_public_badge_pdf(code: str, db: AsyncSession = Depends(get_db)) -> Response:
    participant, event = await _load(db, code)
    png = render_badge_png(
        badge_code=participant.badge_code or "",
        full_name=participant.full_name,
        role=participant.certificate_role,
        institution=participant.hospital,
        event_title=event.title,
        start_date=event.start_date,
        end_date=event.end_date,
        city=event.city,
        country=event.country,
        first_name=participant.first_name,
        last_name=participant.last_name,
        venue=event_venue(event),
    )
    return Response(
        content=png_to_pdf(png),
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, max-age=300",
            "Content-Disposition": f'inline; filename="badge-{participant.badge_code}.pdf"',
        },
    )
