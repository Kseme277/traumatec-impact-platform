-- Programme d'un événement : présentations ordonnées par jour, attribuées aux intervenants. Idempotente.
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
CREATE INDEX IF NOT EXISTS idx_events_event_presentations_event ON events.event_presentations(event_id, day, position);
