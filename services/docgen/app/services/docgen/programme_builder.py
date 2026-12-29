"""Présentations ordonnées d'un événement (chargement et regroupement par jour).

Le rendu dans le fichier programme du paquet est fait par programme_table_fill.py.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def load_presentations(session: AsyncSession, event_id: Any) -> list[dict[str, Any]]:
    result = await session.execute(
        text(
            """
            SELECT p.day, p.position, p.start_time, p.end_time, p.title, p.room, p.notes,
                   COALESCE(pt.full_name, p.speaker_name) AS speaker
            FROM events.event_presentations p
            LEFT JOIN events.participants pt ON pt.id = p.speaker_participant_id
            WHERE p.event_id = :id
            ORDER BY p.day, p.position, p.start_time NULLS LAST, p.created_at
            """
        ),
        {"id": str(event_id)},
    )
    return [
        {
            "day": r.day.isoformat(),
            "position": r.position,
            "start_time": r.start_time.strftime("%H:%M") if r.start_time else "",
            "end_time": r.end_time.strftime("%H:%M") if r.end_time else "",
            "title": r.title,
            "speaker": r.speaker or "",
            "room": r.room or "",
            "notes": r.notes or "",
        }
        for r in result.all()
    ]


def group_by_day(presentations: list[dict[str, Any]]) -> list[tuple[str, list[dict[str, Any]]]]:
    days: dict[str, list[dict[str, Any]]] = {}
    for p in presentations:
        days.setdefault(p["day"], []).append(p)
    return [(d, sorted(items, key=lambda x: x["position"])) for d, items in sorted(days.items())]
