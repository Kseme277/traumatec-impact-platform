-- Badge numérique envoyé par e-mail : date du dernier envoi (inscription, renvoi ou envoi groupé). Idempotente.
ALTER TABLE events.participants ADD COLUMN IF NOT EXISTS badge_sent_at TIMESTAMPTZ;
