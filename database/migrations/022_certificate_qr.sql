-- Certificats : code de vérification unique (QR) et vérification publique.
CREATE TABLE IF NOT EXISTS docgen.issued_certificates (
    code            VARCHAR(16) PRIMARY KEY,
    generation_id   UUID NOT NULL REFERENCES docgen.certificate_generations(id) ON DELETE CASCADE,
    event_id        UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    full_name       VARCHAR(255) NOT NULL,
    role            VARCHAR(32) NOT NULL DEFAULT 'participant',
    revoked_at      TIMESTAMPTZ,
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_docgen_issued_certificates_generation ON docgen.issued_certificates(generation_id);
