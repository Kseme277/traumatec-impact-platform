"""Statistiques globales des participants (tableau de bord administrateur / support).

Définitions :
- Filtres ``year`` / ``country`` : année de la date de début de l'événement et pays de l'événement.
- ``by_month`` : mois de la DATE DE DÉBUT de l'événement (``events.start_date``) de l'année
  ``months_year`` (année demandée, sinon année courante, sinon dernière année ayant des événements).
  Les participants dont l'événement n'a pas de date de début n'y figurent pas.
- ``attendance`` : ``expected`` = somme, pour chaque événement filtré déjà commencé, de
  (participants inscrits x jours d'événement terminés) ; un jour est « terminé » s'il est
  strictement antérieur à aujourd'hui (UTC) et compris entre start_date et end_date.
  ``present`` = pointages (table attendance) sur ces mêmes jours ; ``rate`` = present / expected x 100
  (0 si expected = 0).
- ``unique_people`` : personnes distinctes par ``email_normalized``, sinon par id de participant.
- ``events_open`` : événements dont le statut projet normalisé vaut « Open ».
- ``upcoming`` / ``recent_registrations`` : ``upcoming`` ignore le filtre année (événements à venir),
  les deux respectent le filtre pays.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import String, cast, extract, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.event import Event
from app.models.participant import Attendance, Participant
from app.services.project_status import normalize_project_status
from tip_common.security import AuthenticatedUser, get_current_user, require_support_or_admin

router = APIRouter()


class RoleCount(BaseModel):
    role: str
    count: int


class CountryCount(BaseModel):
    country: str
    count: int


class MonthCount(BaseModel):
    month: str
    participants: int
    enseignants: int


class TopEvent(BaseModel):
    event_id: UUID
    title: str
    count: int


class AttendanceStats(BaseModel):
    present: int
    expected: int
    rate: float


class PaymentStats(BaseModel):
    paid: int
    pending: int
    not_required: int


class UpcomingEvent(BaseModel):
    event_id: UUID
    title: str
    start_date: date
    city: str | None = None
    days_left: int


class RecentRegistration(BaseModel):
    participant_id: UUID
    full_name: str
    role: str
    event_title: str
    created_at: datetime


class CityCount(BaseModel):
    country: str
    city: str
    count: int


class YearCount(BaseModel):
    year: int
    events: int
    participants: int


class GlobalParticipantStats(BaseModel):
    total: int
    unique_people: int
    by_role: list[RoleCount]
    by_country: list[CountryCount]
    by_city: list[CityCount] = []
    available_years: list[YearCount] = []
    months_year: int
    by_month: list[MonthCount]
    top_events: list[TopEvent]
    attendance: AttendanceStats
    payment: PaymentStats
    events_total: int
    events_open: int
    upcoming: list[UpcomingEvent]
    recent_registrations: list[RecentRegistration]


def _event_scope(user: AuthenticatedUser):
    """Périmètre du tableau de bord selon le rôle : admin = tout ; support = ses événements (responsable
    organisation) ; contrôle / validation = événements ayant un paquet documentaire dans le workflow."""
    if user.is_admin:
        return None
    conds = []
    if "support_administratif" in user.roles:
        conds.append(Event.organizer_responsible_user_id == user.id)
    if "controle_procedure" in user.roles or "validateur" in user.roles:
        conds.append(text("events.events.id IN (SELECT event_id FROM docgen.generation_jobs WHERE status = 'completed')"))
    if not conds:
        return Event.id.is_(None)  # aucun rôle reconnu : rien
    return or_(*conds) if len(conds) > 1 else conds[0]


@router.get("/stats", response_model=GlobalParticipantStats)
async def global_participant_stats(
    year: int | None = Query(None, ge=1900, le=2200),
    country: str | None = Query(None, max_length=128),
    user: AuthenticatedUser = Depends(get_current_user),  # tableau de bord de tous les rôles
    db: AsyncSession = Depends(get_db),
) -> GlobalParticipantStats:
    today = datetime.now(timezone.utc).date()
    country_f = country.strip().lower() if country and country.strip() else None

    ev_filters = []
    scope = _event_scope(user)
    if scope is not None:
        ev_filters.append(scope)
    if country_f:
        ev_filters.append(func.lower(Event.country) == country_f)
    filters = list(ev_filters)
    if year:
        filters.append(extract("year", Event.start_date) == year)

    base_part = select(Participant).join(Event, Event.id == Participant.event_id).where(*filters)

    # Événements filtrés
    events = (
        await db.execute(
            select(Event.id, Event.project_status, Event.start_date, Event.end_date).where(*filters)
        )
    ).all()
    events_total = len(events)
    events_open = sum(1 for e in events if normalize_project_status(e.project_status) == "Open")

    # Total / personnes uniques
    person_key = func.coalesce(func.nullif(Participant.email_normalized, ""), cast(Participant.id, String))
    total, unique_people = (
        await db.execute(
            select(func.count(Participant.id), func.count(func.distinct(person_key)))
            .select_from(Participant)
            .join(Event, Event.id == Participant.event_id)
            .where(*filters)
        )
    ).one()

    by_role = [
        RoleCount(role=r or "participant", count=c)
        for r, c in (
            await db.execute(
                select(Participant.certificate_role, func.count(Participant.id))
                .join(Event, Event.id == Participant.event_id)
                .where(*filters)
                .group_by(Participant.certificate_role)
                .order_by(func.count(Participant.id).desc())
            )
        ).all()
    ]

    by_country = [
        CountryCount(country=c, count=n)
        for c, n in (
            await db.execute(
                select(Event.country, func.count(Participant.id).label("n"))
                .select_from(Participant)
                .join(Event, Event.id == Participant.event_id)
                .where(*filters, Event.country.is_not(None), Event.country != "")
                .group_by(Event.country)
                .order_by(func.count(Participant.id).desc(), Event.country.asc())
                .limit(10)
            )
        ).all()
    ]

    year_rows = (
        await db.execute(
            select(
                func.extract("year", Event.start_date).label("y"),
                func.count(func.distinct(Event.id)).label("ev"),
                func.count(Participant.id).label("pc"),
            )
            .select_from(Event)
            .outerjoin(Participant, Participant.event_id == Event.id)
            .where(*ev_filters, Event.start_date.is_not(None))
            .group_by("y")
            .order_by(func.extract("year", Event.start_date).desc())
        )
    ).all()
    available_years = [YearCount(year=int(y), events=ev, participants=pc) for y, ev, pc in year_rows]

    by_city = [
        CityCount(country=c or "", city=v, count=n)
        for c, v, n in (
            await db.execute(
                select(Event.country, Event.city, func.count(Participant.id).label("n"))
                .select_from(Participant)
                .join(Event, Event.id == Participant.event_id)
                .where(*filters, Event.city.is_not(None), Event.city != "")
                .group_by(Event.country, Event.city)
                .order_by(func.count(Participant.id).desc())
                .limit(50)
            )
        ).all()
    ]

    # Mois (date de début de l'événement)
    months_year = year or today.year
    if not year:
        has_current = (
            await db.execute(
                select(func.count(Event.id)).where(*ev_filters, extract("year", Event.start_date) == months_year)
            )
        ).scalar_one()
        if not has_current:
            latest = (
                await db.execute(select(func.max(extract("year", Event.start_date))).where(*ev_filters))
            ).scalar_one()
            if latest:
                months_year = int(latest)
    month_expr = extract("month", Event.start_date)
    month_rows = (
        await db.execute(
            select(month_expr, Participant.certificate_role, func.count(Participant.id))
            .select_from(Participant)
            .join(Event, Event.id == Participant.event_id)
            .where(*ev_filters, extract("year", Event.start_date) == months_year)
            .group_by(month_expr, Participant.certificate_role)
        )
    ).all()
    months = {m: {"participants": 0, "enseignants": 0} for m in range(1, 13)}
    for m, role, n in month_rows:
        bucket = months[int(m)]
        if role == "enseignant":
            bucket["enseignants"] += n
        else:
            bucket["participants"] += n
    by_month = [
        MonthCount(month=f"{months_year}-{m:02d}", **v) for m, v in months.items()
    ]

    top_events = [
        TopEvent(event_id=eid, title=title, count=n)
        for eid, title, n in (
            await db.execute(
                select(Event.id, Event.title, func.count(Participant.id).label("n"))
                .select_from(Participant)
                .join(Event, Event.id == Participant.event_id)
                .where(*filters)
                .group_by(Event.id, Event.title)
                .order_by(func.count(Participant.id).desc(), Event.title.asc())
                .limit(5)
            )
        ).all()
    ]

    # Présence
    cutoff = today - timedelta(days=1)  # dernier jour « terminé »
    expected = 0
    present = 0
    finished = {
        e.id: (e.start_date, min(e.end_date or e.start_date, cutoff))
        for e in events
        if e.start_date is not None and e.start_date <= cutoff
    }
    if finished:
        per_event = dict(
            (
                await db.execute(
                    select(Participant.event_id, func.count(Participant.id))
                    .where(Participant.event_id.in_(list(finished)))
                    .group_by(Participant.event_id)
                )
            ).all()
        )
        for eid, (start, last) in finished.items():
            days = max((last - start).days + 1, 0)
            expected += per_event.get(eid, 0) * days
        # Pointages restreints aux jours terminés de chaque événement
        att_rows = (
            await db.execute(
                select(Attendance.event_id, Attendance.day, func.count(Attendance.id))
                .where(Attendance.event_id.in_(list(finished)))
                .group_by(Attendance.event_id, Attendance.day)
            )
        ).all()
        for eid, day, n in att_rows:
            start, last = finished[eid]
            if start <= day <= last:
                present += n
    rate = round(min(present / expected * 100, 100.0), 1) if expected else 0.0

    pay_rows = dict(
        (
            await db.execute(
                select(Participant.payment_status, func.count(Participant.id))
                .join(Event, Event.id == Participant.event_id)
                .where(*filters)
                .group_by(Participant.payment_status)
            )
        ).all()
    )

    upcoming_rows = (
        await db.execute(
            select(Event.id, Event.title, Event.start_date, Event.city)
            .where(*ev_filters, Event.start_date.is_not(None), Event.start_date >= today)
            .order_by(Event.start_date.asc(), Event.title.asc())
            .limit(5)
        )
    ).all()
    upcoming = [
        UpcomingEvent(event_id=i, title=t, start_date=s, city=c, days_left=(s - today).days)
        for i, t, s, c in upcoming_rows
    ]

    recent_rows = (
        await db.execute(
            select(Participant.id, Participant.full_name, Participant.certificate_role, Event.title, Participant.created_at)
            .join(Event, Event.id == Participant.event_id)
            .where(*filters)
            .order_by(Participant.created_at.desc(), Participant.id.desc())
            .limit(6)
        )
    ).all()
    recent = [
        RecentRegistration(participant_id=i, full_name=n, role=r or "participant", event_title=t, created_at=c)
        for i, n, r, t, c in recent_rows
    ]

    return GlobalParticipantStats(
        total=total,
        unique_people=unique_people,
        by_role=by_role,
        by_country=by_country,
        by_city=by_city,
        available_years=available_years,
        months_year=months_year,
        by_month=by_month,
        top_events=top_events,
        attendance=AttendanceStats(present=present, expected=expected, rate=rate),
        payment=PaymentStats(
            paid=pay_rows.get("paid", 0),
            pending=pay_rows.get("pending", 0),
            not_required=pay_rows.get("not_required", 0),
        ),
        events_total=events_total,
        events_open=events_open,
        upcoming=upcoming,
        recent_registrations=recent,
    )
