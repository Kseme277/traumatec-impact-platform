-- Connexion Google : remplace clerk_id par google_sub + invitations par jeton.
-- Appliquée aussi automatiquement au démarrage du service identity (db_migrate.py).
ALTER TABLE identity.utilisateurs
    ADD COLUMN IF NOT EXISTS google_sub VARCHAR(64),
    ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512),
    ADD COLUMN IF NOT EXISTS invitation_token_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS invitation_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_identity_utilisateurs_google_sub
    ON identity.utilisateurs (google_sub) WHERE google_sub IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_identity_utilisateurs_invitation_token
    ON identity.utilisateurs (invitation_token_hash) WHERE invitation_token_hash IS NOT NULL;

DROP INDEX IF EXISTS identity.idx_identity_utilisateurs_clerk_id;
ALTER TABLE identity.utilisateurs DROP COLUMN IF EXISTS clerk_id;
