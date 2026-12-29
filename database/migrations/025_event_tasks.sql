-- Tâches de préparation d'un événement (tableau Kanban). Idempotente.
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
CREATE INDEX IF NOT EXISTS idx_events_event_tasks_event ON events.event_tasks(event_id, status, position);
