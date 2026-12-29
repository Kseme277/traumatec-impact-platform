-- Tâches de base d'un événement : clé système stable (NULL = tâche personnalisée). Idempotente.
ALTER TABLE events.event_tasks ADD COLUMN IF NOT EXISTS system_key VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_event_tasks_system_key
    ON events.event_tasks(event_id, system_key) WHERE system_key IS NOT NULL;
