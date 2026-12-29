-- Champs de profil utilisateur : fonction / poste et organisation. Idempotente.
ALTER TABLE identity.utilisateurs
    ADD COLUMN IF NOT EXISTS job_title VARCHAR(128),
    ADD COLUMN IF NOT EXISTS organisation VARCHAR(160);
