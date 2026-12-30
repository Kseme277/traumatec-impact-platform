"""Notifications in-app (table identity.notifications)."""

from __future__ import annotations

import json
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tip_common.roles import normalize_roles


async def create_notification(
    db: AsyncSession,
    *,
    user_id: int,
    type: str,
    title: str,
    body: str,
    link: str | None = None,
    payload: dict[str, Any] | None = None,
) -> UUID:
    result = await db.execute(
        text(
            """
            INSERT INTO identity.notifications (user_id, type, title, body, link, payload_json)
            VALUES (:user_id, :type, :title, :body, :link, CAST(:payload AS jsonb))
            RETURNING id
            """
        ),
        {
            "user_id": user_id,
            "type": type,
            "title": title,
            "body": body,
            "link": link,
            "payload": json.dumps(payload or {}),
        },
    )
    return result.scalar_one()


async def notify_users_with_role(
    db: AsyncSession,
    *,
    role: str,
    type: str,
    title: str,
    body: str,
    link: str | None = None,
    payload: dict[str, Any] | None = None,
    exclude_user_id: int | None = None,
) -> int:
    role = normalize_roles([role])[0]
    result = await db.execute(
        text(
            """
            SELECT DISTINCT u.id
            FROM identity.utilisateurs u
            JOIN identity.user_roles ur ON ur.user_id = u.id
            WHERE ur.role = :role AND u.est_actif = TRUE
            """
        ),
        {"role": role},
    )
    user_ids = [row.id for row in result.fetchall() if row.id != exclude_user_id]
    for uid in user_ids:
        await create_notification(
            db,
            user_id=uid,
            type=type,
            title=title,
            body=body,
            link=link,
            payload=payload,
        )
    return len(user_ids)


async def notify_grouped(
    db: AsyncSession,
    *,
    user_ids: set[int] | list[int],
    type: str,
    group_key: str,
    title: str,
    body: str,
    group_title: str,
    group_body: str,
    link: str | None = None,
    window_minutes: int = 10,
    extra_payload: dict[str, Any] | None = None,
) -> None:
    """Crée une notification, ou met à jour la non lue du même groupe (même type + `group_key`, fenêtre glissante).

    Évite d'inonder la cloche quand une action se répète (pointages, inscriptions). `group_title` peut contenir {n}.
    """
    for uid in set(user_ids):
        row = (
            await db.execute(
                text(
                    """
                    SELECT id, COALESCE((payload_json->>'count')::int, 1) AS n FROM identity.notifications
                    WHERE user_id = :u AND type = :t AND read_at IS NULL
                      AND payload_json->>'group_key' = :g
                      AND created_at > now() - make_interval(mins => :w)
                    ORDER BY created_at DESC LIMIT 1
                    """
                ),
                {"u": uid, "t": type, "g": group_key, "w": window_minutes},
            )
        ).first()
        if row is None:
            await create_notification(
                db,
                user_id=uid,
                type=type,
                title=title,
                body=body,
                link=link,
                payload={**(extra_payload or {}), "group_key": group_key, "count": 1},
            )
        else:
            n = int(row.n) + 1
            await db.execute(
                text(
                    """
                    UPDATE identity.notifications
                    SET title = :title, body = :body, created_at = now(),
                        payload_json = jsonb_set(COALESCE(payload_json, '{}'::jsonb), '{count}', to_jsonb(CAST(:n AS int)))
                    WHERE id = :id
                    """
                ),
                {"id": row.id, "n": n, "title": group_title.replace("{n}", str(n)), "body": group_body},
            )


async def admin_user_ids(db: AsyncSession) -> set[int]:
    rows = await db.execute(
        text(
            """
            SELECT DISTINCT u.id FROM identity.utilisateurs u
            JOIN identity.user_roles ur ON ur.user_id = u.id
            WHERE ur.role = 'administrateur' AND u.est_actif = TRUE
            """
        )
    )
    return {r[0] for r in rows.all()}
