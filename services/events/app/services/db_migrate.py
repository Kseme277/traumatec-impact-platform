"""Applique les migrations events manquantes au démarrage."""

from __future__ import annotations

import logging

from sqlalchemy import text

from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)

_MIGRATIONS = (
    """
    ALTER TABLE events.participants ADD COLUMN IF NOT EXISTS badge_sent_at TIMESTAMPTZ;
    """,
    """
    ALTER TABLE events.participants ADD COLUMN IF NOT EXISTS gender CHAR(1);
    """,
    """
CREATE TABLE IF NOT EXISTS events.event_presentations (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id               UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    day                    DATE NOT NULL,
    position               INTEGER NOT NULL DEFAULT 0,
    start_time             TIME,
    end_time               TIME,
    title                  VARCHAR(255) NOT NULL,
    speaker_participant_id UUID REFERENCES events.participants(id) ON DELETE SET NULL,
    speaker_name           VARCHAR(160),
    room                   VARCHAR(120),
    notes                  TEXT,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_event_presentations_event
        ON events.event_presentations(event_id, day, position);
    """,
    """
CREATE TABLE IF NOT EXISTS events.event_tasks (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    title         VARCHAR(255) NOT NULL,
    description   TEXT,
    status        VARCHAR(16) NOT NULL DEFAULT 'todo' CHECK (status IN ('backlog', 'todo', 'doing', 'done')),
    position      INTEGER NOT NULL DEFAULT 0,
    due_date      DATE,
    assignee_name VARCHAR(160),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_event_tasks_event ON events.event_tasks(event_id, status, position);
    """,
    """
    ALTER TABLE events.event_tasks ADD COLUMN IF NOT EXISTS system_key VARCHAR(64);
    """,
    """
    ALTER TABLE events.event_tasks
        ADD COLUMN IF NOT EXISTS assignee_user_id INTEGER,
        ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'normal';
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS uq_events_event_tasks_system_key
        ON events.event_tasks(event_id, system_key) WHERE system_key IS NOT NULL;
    """,
    """
    ALTER TABLE events.participants
        ADD COLUMN IF NOT EXISTS first_name VARCHAR(128),
        ADD COLUMN IF NOT EXISTS last_name VARCHAR(128),
        ADD COLUMN IF NOT EXISTS email VARCHAR(255),
        ADD COLUMN IF NOT EXISTS statut VARCHAR(128),
        ADD COLUMN IF NOT EXISTS certificate_role VARCHAR(32) NOT NULL DEFAULT 'participant',
        ADD COLUMN IF NOT EXISTS registration_meta JSONB,
        ADD COLUMN IF NOT EXISTS imported_at TIMESTAMPTZ NOT NULL DEFAULT now();
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_participants_certificate_role
        ON events.participants(event_id, certificate_role);
    """,
    """
    ALTER TABLE events.participants
        ADD COLUMN IF NOT EXISTS identity_key VARCHAR(160);
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_participants_identity_key
        ON events.participants(identity_key)
        WHERE identity_key IS NOT NULL AND identity_key <> '';
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_event_identity
        ON events.participants(event_id, identity_key)
        WHERE identity_key IS NOT NULL AND identity_key <> '';
    """,
    """
    ALTER TABLE events.events
        ADD COLUMN IF NOT EXISTS national_responsible_name VARCHAR(255),
        ADD COLUMN IF NOT EXISTS national_responsible_email VARCHAR(255),
        ADD COLUMN IF NOT EXISTS national_responsible_phone VARCHAR(32),
        ADD COLUMN IF NOT EXISTS organizer_responsible_user_id INTEGER REFERENCES identity.utilisateurs(id);
    """,
    """
    CREATE TABLE IF NOT EXISTS events.teachers (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        last_name   VARCHAR(128) NOT NULL,
        first_name  VARCHAR(128) NOT NULL,
        email       VARCHAR(255),
        phone       VARCHAR(32),
        is_active   BOOLEAN NOT NULL DEFAULT TRUE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS events.event_teachers (
        event_id    UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
        teacher_id  UUID NOT NULL REFERENCES events.teachers(id) ON DELETE CASCADE,
        PRIMARY KEY (event_id, teacher_id)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS events.national_contacts (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        full_name   VARCHAR(255) NOT NULL,
        email       VARCHAR(255),
        phone       VARCHAR(32),
        country     VARCHAR(128),
        is_active   BOOLEAN NOT NULL DEFAULT TRUE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    """,
    """
    ALTER TABLE events.events
        ADD COLUMN IF NOT EXISTS generation_ready_notified_at TIMESTAMPTZ;
    """,
    """
    ALTER TABLE events.events
        ADD COLUMN IF NOT EXISTS cost_center VARCHAR(255),
        ADD COLUMN IF NOT EXISTS participants_expected INTEGER,
        ADD COLUMN IF NOT EXISTS participants_real INTEGER,
        ADD COLUMN IF NOT EXISTS amount_chf NUMERIC(14, 2),
        ADD COLUMN IF NOT EXISTS payments_done_chf NUMERIC(14, 2),
        ADD COLUMN IF NOT EXISTS percent_paid NUMERIC(8, 4),
        ADD COLUMN IF NOT EXISTS balance_to_pay_chf NUMERIC(14, 2);
    """,
    """
    ALTER TABLE events.events
        ADD COLUMN IF NOT EXISTS registration_open BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS registration_paid BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS registration_fee NUMERIC(10, 2),
        ADD COLUMN IF NOT EXISTS registration_currency VARCHAR(8) NOT NULL DEFAULT 'XAF';
    """,
    """
    ALTER TABLE events.participants
        ADD COLUMN IF NOT EXISTS phone VARCHAR(32),
        ADD COLUMN IF NOT EXISTS email_normalized VARCHAR(255),
        ADD COLUMN IF NOT EXISTS phone_normalized VARCHAR(32),
        ADD COLUMN IF NOT EXISTS profession VARCHAR(128),
        ADD COLUMN IF NOT EXISTS photo_key VARCHAR(512),
        ADD COLUMN IF NOT EXISTS badge_code VARCHAR(12),
        ADD COLUMN IF NOT EXISTS registration_source VARCHAR(16) NOT NULL DEFAULT 'import',
        ADD COLUMN IF NOT EXISTS payment_status VARCHAR(16) NOT NULL DEFAULT 'not_required';
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_badge_code
        ON events.participants(badge_code)
        WHERE badge_code IS NOT NULL;
    """,
    """
    DO $$
    DECLARE
        r RECORD;
        c TEXT;
    BEGIN
        FOR r IN SELECT id FROM events.participants WHERE badge_code IS NULL LOOP
            LOOP
                c := (
                    SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
                    FROM generate_series(1, 10) AS g(i)
                    WHERE r.id IS NOT NULL
                );
                BEGIN
                    UPDATE events.participants SET badge_code = c WHERE id = r.id;
                    EXIT;
                EXCEPTION WHEN unique_violation THEN
                    NULL;
                END;
            END LOOP;
        END LOOP;
    END
    $$;
    """,
    """
    UPDATE events.participants p
    SET email_normalized = d.norm
    FROM (
        SELECT id,
               lower(btrim(email)) AS norm,
               row_number() OVER (
                   PARTITION BY event_id, lower(btrim(email))
                   ORDER BY created_at, id
               ) AS rn
        FROM events.participants
        WHERE email IS NOT NULL AND btrim(email) <> ''
    ) d
    WHERE d.id = p.id AND d.rn = 1 AND p.email_normalized IS NULL;
    """,
    """
    UPDATE events.participants p
    SET phone_normalized = d.norm
    FROM (
        SELECT id,
               regexp_replace(phone, '\\D', '', 'g') AS norm,
               row_number() OVER (
                   PARTITION BY event_id, regexp_replace(phone, '\\D', '', 'g')
                   ORDER BY created_at, id
               ) AS rn
        FROM events.participants
        WHERE phone IS NOT NULL AND regexp_replace(phone, '\\D', '', 'g') <> ''
    ) d
    WHERE d.id = p.id AND d.rn = 1 AND p.phone_normalized IS NULL;
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_event_email_norm
        ON events.participants(event_id, email_normalized)
        WHERE email_normalized IS NOT NULL;
    """,
    """
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_event_phone_norm
        ON events.participants(event_id, phone_normalized)
        WHERE phone_normalized IS NOT NULL;
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_participants_email_norm
        ON events.participants(email_normalized)
        WHERE email_normalized IS NOT NULL;
    """,
    """
    CREATE TABLE IF NOT EXISTS events.attendance (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id        UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
        participant_id  UUID NOT NULL REFERENCES events.participants(id) ON DELETE CASCADE,
        day             DATE NOT NULL,
        checked_in_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        checked_in_by   INTEGER REFERENCES identity.utilisateurs(id) ON DELETE SET NULL,
        method          VARCHAR(16) NOT NULL DEFAULT 'scan' CHECK (method IN ('scan', 'manual', 'auto')),
        CONSTRAINT uq_events_attendance_participant_day UNIQUE (participant_id, day)
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_attendance_event_day
        ON events.attendance(event_id, day);
    """,
    """
    CREATE TABLE IF NOT EXISTS events.event_integrations (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id    UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
        provider    VARCHAR(24) NOT NULL CHECK (provider IN ('moodle', 'surveymonkey')),
        external_id VARCHAR(128),
        url         VARCHAR(512),
        title       VARCHAR(255),
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_events_event_integrations UNIQUE (event_id, provider)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS events.activity_participation (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id        UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
        participant_id  UUID NOT NULL REFERENCES events.participants(id) ON DELETE CASCADE,
        provider        VARCHAR(24) NOT NULL CHECK (provider IN ('moodle', 'surveymonkey')),
        status          VARCHAR(16) NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'started', 'completed')),
        score           NUMERIC(6, 2),
        invited_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        started_at      TIMESTAMPTZ,
        completed_at    TIMESTAMPTZ,
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_events_activity_participation UNIQUE (participant_id, provider)
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_events_activity_participation_event
        ON events.activity_participation(event_id, provider);
    """,
    """
    CREATE TABLE IF NOT EXISTS events.integration_settings (
        provider    VARCHAR(24) PRIMARY KEY,
        enabled     BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by  INTEGER
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS events.integration_credentials (
        provider    VARCHAR(24) NOT NULL,
        name        VARCHAR(48) NOT NULL,
        value_enc   TEXT NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_by  INTEGER,
        PRIMARY KEY (provider, name)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS events.api_keys (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name          VARCHAR(120) NOT NULL,
        key_prefix    VARCHAR(16) NOT NULL,
        key_last4     VARCHAR(4) NOT NULL,
        key_hash      CHAR(64) NOT NULL UNIQUE,
        scopes        TEXT[] NOT NULL DEFAULT ARRAY['participation:write'],
        enabled       BOOLEAN NOT NULL DEFAULT TRUE,
        created_by    INTEGER,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at  TIMESTAMPTZ
    );
    """,
)


async def _backfill_participant_identity_keys(session) -> None:
    from sqlalchemy import select

    from app.models.participant import Participant
    from tip_common.participant_identity import participant_identity_key

    result = await session.execute(
        select(Participant).where(
            (Participant.identity_key.is_(None)) | (Participant.identity_key == "")
        )
    )
    participants = list(result.scalars().all())
    if not participants:
        return

    for participant in participants:
        participant.identity_key = participant_identity_key(
            email=participant.email,
            last_name=participant.last_name,
            first_name=participant.first_name,
            full_name=participant.full_name,
        )

    seen: set[tuple] = set()
    duplicates: list = []
    for participant in participants:
        key = (participant.event_id, participant.identity_key)
        if key in seen:
            duplicates.append(participant)
        else:
            seen.add(key)

    for duplicate in duplicates:
        await session.delete(duplicate)

    if participants or duplicates:
        logger.info(
            "Backfill identity_key : %s mis à jour, %s doublon(s) supprimé(s)",
            len(participants) - len(duplicates),
            len(duplicates),
        )


async def _backfill_national_contacts(session) -> None:
    from sqlalchemy import select

    from app.models.event import Event
    from app.models.national_contact import NationalContact

    result = await session.execute(
        select(Event.responsible_person, Event.country, Event.metadata_json).where(
            Event.responsible_person.isnot(None),
            Event.responsible_person != "",
        )
    )
    seen: set[str] = set()
    existing = await session.execute(select(NationalContact.full_name))
    for (name,) in existing.fetchall():
        seen.add(name.strip().lower())

    created = 0
    for row in result.fetchall():
        name = (row.responsible_person or "").strip()
        if not name or name.lower() in seen:
            continue
        meta = row.metadata_json or {}
        email = meta.get("responsible_email") if isinstance(meta, dict) else None
        phone = meta.get("responsible_phone") if isinstance(meta, dict) else None
        session.add(
            NationalContact(
                full_name=name,
                email=str(email).strip() if email else None,
                phone=str(phone).strip() if phone else None,
                country=row.country,
            )
        )
        seen.add(name.lower())
        created += 1

    if created:
        logger.info("Backfill national_contacts : %s contact(s) créé(s)", created)


async def apply_pending_migrations() -> None:
    async with AsyncSessionLocal() as session:
        for sql in _MIGRATIONS:
            await session.execute(text(sql))
        await _backfill_participant_identity_keys(session)
        await _backfill_national_contacts(session)
        await session.commit()
    logger.info("Migrations events à jour")
