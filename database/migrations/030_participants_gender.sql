-- Genre du participant (F = femme, M = homme, X = autre) ; nullable, renseigné à la saisie, à l'import ou par scripts/seed_gender.py. Idempotente.
ALTER TABLE events.participants ADD COLUMN IF NOT EXISTS gender CHAR(1);
