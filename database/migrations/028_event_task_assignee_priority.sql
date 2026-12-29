-- Kanban : responsable choisi parmi les utilisateurs (id conservé, nom affiché gardé) + priorité. Idempotente.
ALTER TABLE events.event_tasks ADD COLUMN IF NOT EXISTS assignee_user_id INTEGER;
ALTER TABLE events.event_tasks ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'normal';
DO $$ BEGIN
    ALTER TABLE events.event_tasks ADD CONSTRAINT chk_event_tasks_priority CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
