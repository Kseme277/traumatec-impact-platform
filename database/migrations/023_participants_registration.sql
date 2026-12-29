-- Gestion des participants : inscription publique, badges QR, presence par jour, anti-doublons.
-- Idempotente. Securite doublons : email_normalized / phone_normalized ne sont renseignes que pour la
-- premiere ligne de chaque (event_id, valeur) ; les eventuels doublons historiques restent a NULL, donc
-- les index uniques partiels ne peuvent pas echouer. Le controle applicatif (409) double les index.
ALTER TABLE events.events
    ADD COLUMN IF NOT EXISTS registration_open BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS registration_paid BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS registration_fee NUMERIC(10, 2),
    ADD COLUMN IF NOT EXISTS registration_currency VARCHAR(8) NOT NULL DEFAULT 'XAF';

ALTER TABLE events.participants
    ADD COLUMN IF NOT EXISTS phone VARCHAR(32),
    ADD COLUMN IF NOT EXISTS email_normalized VARCHAR(255),
    ADD COLUMN IF NOT EXISTS phone_normalized VARCHAR(32),
    ADD COLUMN IF NOT EXISTS profession VARCHAR(128),
    ADD COLUMN IF NOT EXISTS photo_key VARCHAR(512),
    ADD COLUMN IF NOT EXISTS badge_code VARCHAR(12),
    ADD COLUMN IF NOT EXISTS registration_source VARCHAR(16) NOT NULL DEFAULT 'import',
    ADD COLUMN IF NOT EXISTS payment_status VARCHAR(16) NOT NULL DEFAULT 'not_required';

CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_badge_code
    ON events.participants(badge_code)
    WHERE badge_code IS NOT NULL;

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

UPDATE events.participants p
SET phone_normalized = d.norm
FROM (
    SELECT id,
           regexp_replace(phone, '\D', '', 'g') AS norm,
           row_number() OVER (
               PARTITION BY event_id, regexp_replace(phone, '\D', '', 'g')
               ORDER BY created_at, id
           ) AS rn
    FROM events.participants
    WHERE phone IS NOT NULL AND regexp_replace(phone, '\D', '', 'g') <> ''
) d
WHERE d.id = p.id AND d.rn = 1 AND p.phone_normalized IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_event_email_norm
    ON events.participants(event_id, email_normalized)
    WHERE email_normalized IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_events_participants_event_phone_norm
    ON events.participants(event_id, phone_normalized)
    WHERE phone_normalized IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_events_participants_email_norm
    ON events.participants(email_normalized)
    WHERE email_normalized IS NOT NULL;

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

CREATE INDEX IF NOT EXISTS idx_events_attendance_event_day
    ON events.attendance(event_id, day);
