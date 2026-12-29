-- Connexion par identifiant + mot de passe (en plus de Google), réinitialisation par e-mail.
-- Appliquée aussi automatiquement au démarrage du service identity (db_migrate.py).
ALTER TABLE identity.utilisateurs
    ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255),
    ADD COLUMN IF NOT EXISTS reset_token_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS reset_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_identity_utilisateurs_reset_token
    ON identity.utilisateurs (reset_token_hash) WHERE reset_token_hash IS NOT NULL;
