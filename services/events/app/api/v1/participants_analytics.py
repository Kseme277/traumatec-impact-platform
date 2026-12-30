"""Analytique participants (vues type Power BI) : agrégats filtrables, options de filtres, liste et export.

Source : ``events.participants`` joint à ``events.events``. Aucun champ n'est inventé :
- pays / ville / type d'activité / date = ceux de l'événement (``country``, ``city``, ``event_type``, ``start_date``) ;
- spécialité = ``profession`` sinon ``registration_meta->>'specialite'`` ;
- genre = colonne ``participants.gender`` (F/M/X) en priorité, sinon ``registration_meta`` (``gender`` / ``genre`` / ``sexe``), sinon vide ;
- présent = au moins un pointage dans ``events.attendance`` ;
- certifié = certificat non révoqué dans ``docgen.issued_certificates`` (même événement, même nom).
Droits : support ou administrateur.
"""

from __future__ import annotations

import csv
import io
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from contextvars import ContextVar

from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from tip_common.event_scope import scopes_events_to_organizer
from tip_common.security import AuthenticatedUser, require_support_or_admin

_SCOPE: ContextVar[int | None] = ContextVar("participants_scope", default=None)


async def _set_scope(user: AuthenticatedUser = Depends(require_support_or_admin)) -> None:
    """Support : les analyses ne portent que sur les événements dont il est responsable (voir _ALL_ROWS)."""
    _SCOPE.set(user.id if scopes_events_to_organizer(user) else None)


router = APIRouter(dependencies=[Depends(_set_scope)])

ROLES = {"participant", "enseignant", "responsable"}
EXPORT_LIMIT = 50000

_ALL_ROWS = """
all_rows AS (
  SELECT p.id, p.event_id, p.full_name, p.email, p.certificate_role AS role, p.created_at,
    COALESCE(NULLIF(btrim(p.profession), ''), NULLIF(btrim(p.registration_meta->>'specialite'), '')) AS specialty,
    CASE
      WHEN p.gender = 'F' THEN 'F'
      WHEN p.gender = 'M' THEN 'M'
      WHEN p.gender = 'X' THEN 'other'
      WHEN lower(btrim(COALESCE(p.registration_meta->>'gender', p.registration_meta->>'genre',
                                p.registration_meta->>'sexe', ''))) IN ('m', 'male', 'homme', 'masculin', 'h') THEN 'M'
      WHEN lower(btrim(COALESCE(p.registration_meta->>'gender', p.registration_meta->>'genre',
                                p.registration_meta->>'sexe', ''))) IN ('f', 'female', 'femme', 'feminin', 'féminin') THEN 'F'
      WHEN btrim(COALESCE(p.registration_meta->>'gender', p.registration_meta->>'genre',
                          p.registration_meta->>'sexe', '')) <> '' THEN 'other'
    END AS gender,
    e.title AS event_title, NULLIF(btrim(e.country), '') AS country, NULLIF(btrim(e.city), '') AS city,
    NULLIF(btrim(e.event_type), '') AS activity,
    EXTRACT(year FROM e.start_date)::int AS yr,
    to_char(e.start_date, 'YYYY-MM') AS mth,
    EXISTS (SELECT 1 FROM events.attendance a WHERE a.participant_id = p.id) AS present,
    EXISTS (SELECT 1 FROM docgen.issued_certificates c
            WHERE c.event_id = p.event_id AND c.revoked_at IS NULL
              AND lower(c.full_name) = lower(p.full_name)) AS certified
  FROM events.participants p
  JOIN events.events e ON e.id = p.event_id
  WHERE (CAST(:organizer_scope AS integer) IS NULL OR e.organizer_responsible_user_id = CAST(:organizer_scope AS integer))
)"""


class Filters:
    def __init__(
        self,
        years: list[int] = Query(default=[]),
        year_from: int | None = Query(None, ge=1900, le=2200),
        year_to: int | None = Query(None, ge=1900, le=2200),
        countries: list[str] = Query(default=[]),
        cities: list[str] = Query(default=[]),
        activity_types: list[str] = Query(default=[]),
        event_ids: list[UUID] = Query(default=[]),
        roles: list[str] = Query(default=[]),
        genders: list[str] = Query(default=[]),
        specialties: list[str] = Query(default=[]),
        attendance: str | None = Query(None, pattern="^(present|absent)$"),
    ) -> None:
        self.years = years
        self.year_from = year_from
        self.year_to = year_to
        self.countries = countries
        self.cities = cities
        self.activity_types = activity_types
        self.event_ids = event_ids
        self.roles = [r for r in roles if r in ROLES]
        self.genders = [g for g in genders if g in {"M", "F", "other"}]
        self.specialties = specialties
        self.attendance = attendance

    def where(self) -> tuple[str, dict[str, Any]]:
        cond: list[str] = []
        params: dict[str, Any] = {}
        if self.years:
            cond.append("yr = ANY(:years)")
            params["years"] = self.years
        if self.year_from is not None:
            cond.append("yr >= :year_from")
            params["year_from"] = self.year_from
        if self.year_to is not None:
            cond.append("yr <= :year_to")
            params["year_to"] = self.year_to
        for col, name, val in (
            ("country", "countries", self.countries),
            ("city", "cities", self.cities),
            ("activity", "activity_types", self.activity_types),
            ("role", "roles", self.roles),
            ("gender", "genders", self.genders),
            ("specialty", "specialties", self.specialties),
        ):
            if val:
                cond.append(f"{col} = ANY(:{name})")
                params[name] = val
        if self.event_ids:
            cond.append("event_id = ANY(:event_ids)")
            params["event_ids"] = list(self.event_ids)
        if self.attendance:
            cond.append("present" if self.attendance == "present" else "NOT present")
        return ("WHERE " + " AND ".join(cond)) if cond else "", params


def _cte(f: Filters) -> tuple[str, dict[str, Any]]:
    where, params = f.where()
    return f"WITH {_ALL_ROWS}, base AS (SELECT * FROM all_rows {where})", params


async def _rows(db: AsyncSession, sql: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    res = await db.execute(text(sql), {**params, "organizer_scope": _SCOPE.get()})
    return [dict(r) for r in res.mappings().all()]


@router.get("/analytics")
async def participants_analytics(
    f: Filters = Depends(),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    cte, p = _cte(f)

    async def q(select_sql: str) -> list[dict[str, Any]]:
        return await _rows(db, f"{cte} {select_sql}", p)

    kpi = (
        await q(
            """SELECT count(*) AS registered,
                 count(DISTINCT COALESCE(NULLIF(lower(email), ''), id::text)) AS unique_people,
                 count(*) FILTER (WHERE present) AS present,
                 count(*) FILTER (WHERE role = 'enseignant') AS teachers,
                 count(DISTINCT country) AS countries,
                 count(DISTINCT city) AS cities,
                 count(DISTINCT event_id) AS events,
                 count(*) FILTER (WHERE certified) AS certified,
                 count(*) FILTER (WHERE email IS NOT NULL AND btrim(email) <> '') AS with_email,
                 count(*) FILTER (WHERE email IS NULL OR btrim(email) = '') AS without_email,
                 count(*) FILTER (WHERE role = 'participant') AS participants,
                 count(*) FILTER (WHERE gender = 'F') AS women,
                 count(*) FILTER (WHERE gender = 'M') AS men,
                 count(*) FILTER (WHERE gender = 'other') AS other_gender,
                 count(*) FILTER (WHERE created_at >= date_trunc('month', now())) AS new_this_month
               FROM base"""
        )
    )[0]
    registered = kpi["registered"]
    known_gender = kpi["women"] + kpi["men"] + kpi["other_gender"]
    kpis = {
        **kpi,
        "attendance_rate": round(kpi["present"] / registered * 100, 1) if registered else 0.0,
        "women_rate": round(kpi["women"] / known_gender * 100, 1) if known_gender else 0.0,
    }

    by_month = await q(
        """SELECT mth AS period, count(*) AS total, count(*) FILTER (WHERE present) AS present,
             count(*) FILTER (WHERE role = 'enseignant') AS teachers
           FROM base WHERE mth IS NOT NULL GROUP BY mth ORDER BY mth"""
    )
    by_year = await q(
        """SELECT yr::text AS period, count(*) AS total, count(*) FILTER (WHERE present) AS present,
             count(*) FILTER (WHERE role = 'enseignant') AS teachers
           FROM base WHERE yr IS NOT NULL GROUP BY yr ORDER BY yr"""
    )
    by_country = await q(
        "SELECT country AS label, count(*) AS count FROM base WHERE country IS NOT NULL "
        "GROUP BY country ORDER BY count DESC, country LIMIT 30"
    )
    by_city = await q(
        "SELECT country, city AS label, count(*) AS count FROM base WHERE city IS NOT NULL "
        "GROUP BY country, city ORDER BY count DESC, city LIMIT 50"
    )
    by_role = await q("SELECT role AS label, count(*) AS count FROM base GROUP BY role ORDER BY count DESC")
    by_gender = await q(
        "SELECT gender AS label, count(*) AS count FROM base WHERE gender IS NOT NULL GROUP BY gender ORDER BY count DESC"
    )
    gender_by_role = await q(
        """SELECT role, count(*) FILTER (WHERE gender = 'F') AS f, count(*) FILTER (WHERE gender = 'M') AS m,
             count(*) FILTER (WHERE gender = 'other') AS other
           FROM base WHERE gender IS NOT NULL GROUP BY role ORDER BY role"""
    )
    by_specialty = await q(
        "SELECT specialty AS label, count(*) AS count FROM base WHERE specialty IS NOT NULL "
        "GROUP BY specialty ORDER BY count DESC, specialty LIMIT 15"
    )
    by_activity = await q(
        "SELECT activity AS label, count(*) AS count FROM base WHERE activity IS NOT NULL "
        "GROUP BY activity ORDER BY count DESC, activity LIMIT 15"
    )
    attendance_by_event = await q(
        """SELECT event_id, event_title AS title, count(*) AS registered, count(*) FILTER (WHERE present) AS present,
             round(count(*) FILTER (WHERE present) * 100.0 / count(*), 1)::float AS rate
           FROM base GROUP BY event_id, event_title ORDER BY registered DESC, event_title LIMIT 15"""
    )
    top_events = await q(
        """SELECT event_id, event_title AS title, count(*) AS count
           FROM base GROUP BY event_id, event_title ORDER BY count DESC, event_title LIMIT 10"""
    )
    funnel = [
        {"step": "registered", "count": kpis["registered"]},
        {"step": "present", "count": kpis["present"]},
        {"step": "certified", "count": kpis["certified"]},
    ]
    return {
        "kpis": kpis,
        "timeseries": {"by_month": by_month, "by_year": by_year},
        "by_country": by_country,
        "by_city": by_city,
        "by_role": by_role,
        "by_gender": by_gender,
        "gender_by_role": gender_by_role,
        "by_specialty": by_specialty,
        "by_activity": by_activity,
        "attendance_by_event": attendance_by_event,
        "top_events": top_events,
        "funnel": funnel,
    }


@router.get("/analytics/options")
async def participants_analytics_options(
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    cte = f"WITH {_ALL_ROWS}"

    async def distinct(col: str, limit: int = 500) -> list[str]:
        rows = await _rows(
            db,
            f"{cte} SELECT {col} AS v FROM all_rows WHERE {col} IS NOT NULL GROUP BY {col} ORDER BY {col} LIMIT {limit}",
            {},
        )
        return [r["v"] for r in rows]

    years = [int(y) for y in await distinct("yr")]
    cities = await _rows(
        db,
        f"{cte} SELECT city, country FROM all_rows WHERE city IS NOT NULL GROUP BY city, country ORDER BY city LIMIT 1000",
        {},
    )
    events = await _rows(
        db,
        f"""{cte} SELECT event_id AS id, event_title AS title, max(yr) AS year, count(*) AS count
            FROM all_rows GROUP BY event_id, event_title ORDER BY max(yr) DESC NULLS LAST, event_title LIMIT 1000""",
        {},
    )
    return {
        "years": years,
        "countries": await distinct("country"),
        "cities": cities,
        "activity_types": await distinct("activity"),
        "events": events,
        "roles": sorted(ROLES),
        "genders": await distinct("gender"),
        "specialties": await distinct("specialty"),
    }


_SORTS = {
    "full_name": "lower(full_name)",
    "event": "lower(event_title)",
    "country": "country",
    "city": "city",
    "role": "role",
    "gender": "gender",
    "year": "yr",
    "present": "present",
    "certified": "certified",
    "created_at": "created_at",
}
_COLS = (
    "id, full_name, email, role, event_id, event_title, country, city, activity, specialty, gender, "
    "yr AS year, present, certified, created_at"
)


@router.get("/analytics/list")
async def participants_analytics_list(
    f: Filters = Depends(),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    sort: str = Query("created_at"),
    direction: str = Query("desc", pattern="^(asc|desc)$"),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if sort not in _SORTS:
        raise HTTPException(status_code=422, detail="Tri invalide")
    cte, p = _cte(f)
    total = (await _rows(db, f"{cte} SELECT count(*) AS n FROM base", p))[0]["n"]
    items = await _rows(
        db,
        f"{cte} SELECT {_COLS} FROM base ORDER BY {_SORTS[sort]} {direction} NULLS LAST, id LIMIT :lim OFFSET :off",
        {**p, "lim": page_size, "off": (page - 1) * page_size},
    )
    return {"total": total, "page": page, "page_size": page_size, "items": items}


@router.get("/analytics/export")
async def participants_analytics_export(
    f: Filters = Depends(),
    format: str = Query("csv", pattern="^(csv|xlsx)$"),
    _: AuthenticatedUser = Depends(require_support_or_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    cte, p = _cte(f)
    rows = await _rows(
        db, f"{cte} SELECT {_COLS} FROM base ORDER BY lower(event_title), lower(full_name) LIMIT {EXPORT_LIMIT}", p
    )
    header = ["Nom", "E-mail", "Rôle", "Événement", "Année", "Pays", "Ville", "Activité", "Spécialité", "Genre", "Présent", "Certifié"]

    def line(r: dict[str, Any]) -> list[Any]:
        return [
            r["full_name"], r["email"] or "", r["role"], r["event_title"], r["year"] or "", r["country"] or "",
            r["city"] or "", r["activity"] or "", r["specialty"] or "", r["gender"] or "",
            "oui" if r["present"] else "non", "oui" if r["certified"] else "non",
        ]

    if format == "xlsx":
        from openpyxl import Workbook

        wb = Workbook()
        ws = wb.active
        ws.title = "Participants"
        ws.append(header)
        for r in rows:
            ws.append(line(r))
        buf = io.BytesIO()
        wb.save(buf)
        return Response(
            buf.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="participants-statistiques.xlsx"'},
        )
    out = io.StringIO()
    w = csv.writer(out, delimiter=";")
    w.writerow(header)
    for r in rows:
        w.writerow(line(r))
    return Response(
        ("﻿" + out.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="participants-statistiques.csv"'},
    )
