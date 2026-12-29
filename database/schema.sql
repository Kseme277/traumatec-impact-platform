-- Processing Support Platform — schéma multi-services (PostgreSQL 16)
-- Chaque microservice possède son schéma PostgreSQL pour isolation logique.
-- Voir ADR-008 et docs/architecture.md

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS events;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS docgen;

-- ---------------------------------------------------------------------------
-- identity-service (utilisateurs locaux, connexion Google)
-- ---------------------------------------------------------------------------
CREATE TABLE identity.utilisateurs (
    id                  SERIAL PRIMARY KEY,
    google_sub          VARCHAR(64) UNIQUE,
    avatar_url          VARCHAR(512),
    password_hash       VARCHAR(255),
    reset_token_hash    VARCHAR(64) UNIQUE,
    reset_expires_at    TIMESTAMPTZ,
    invitation_token_hash VARCHAR(64) UNIQUE,
    invitation_expires_at TIMESTAMPTZ,
    username            VARCHAR(64) UNIQUE,
    email               VARCHAR(255) NOT NULL UNIQUE,
    nom                 VARCHAR(128) NOT NULL,
    prenom              VARCHAR(128) NOT NULL,
    phone               VARCHAR(32),
    job_title           VARCHAR(128),
    organisation        VARCHAR(160),
    role                VARCHAR(32) NOT NULL
                        CHECK (role IN ('administrateur', 'preparateur')),
    est_actif           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    activation_date     TIMESTAMPTZ,
    deactivation_date   TIMESTAMPTZ,
    last_access         TIMESTAMPTZ
);

CREATE INDEX idx_identity_utilisateurs_google_sub ON identity.utilisateurs(google_sub);
CREATE INDEX idx_identity_utilisateurs_email ON identity.utilisateurs(email);
CREATE INDEX idx_identity_utilisateurs_role ON identity.utilisateurs(role);

CREATE TABLE identity.audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id        INTEGER REFERENCES identity.utilisateurs(id),
    action          VARCHAR(64) NOT NULL,
    entity_type     VARCHAR(64),
    entity_id       VARCHAR(64),
    payload         JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_identity_audit_created_at ON identity.audit_logs(created_at DESC);

CREATE TABLE identity.audit_export_config (
    id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    interval_hours  INTEGER NOT NULL DEFAULT 24,
    enabled         BOOLEAN NOT NULL DEFAULT true,
    last_run_at     TIMESTAMPTZ,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_id   INTEGER REFERENCES identity.utilisateurs(id)
);

INSERT INTO identity.audit_export_config (id, interval_hours, enabled) VALUES (1, 24, true);

CREATE TABLE identity.audit_export_files (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    storage_key     VARCHAR(512) NOT NULL,
    period_start    TIMESTAMPTZ NOT NULL,
    period_end      TIMESTAMPTZ NOT NULL,
    record_count    INTEGER NOT NULL DEFAULT 0,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_identity_audit_export_files_created ON identity.audit_export_files(created_at DESC);

-- ---------------------------------------------------------------------------
-- catalog-service (templates, jeux certificats, profils)
-- ---------------------------------------------------------------------------
CREATE TABLE catalog.package_templates (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(64) NOT NULL,
    name                VARCHAR(255) NOT NULL,
    document_type       VARCHAR(64) NOT NULL,
    file_path           VARCHAR(512) NOT NULL,
    version             INTEGER NOT NULL DEFAULT 1,
    placeholders        JSONB,
    preparation_themes  JSONB,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_catalog_package_templates_code_version UNIQUE (code, version)
);

CREATE TABLE catalog.certificate_template_sets (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(64) NOT NULL UNIQUE,
    name                VARCHAR(255) NOT NULL,
    preparation_theme   VARCHAR(32) CHECK (preparation_theme IN ('operatory', 'pbo', 'iec')),
    event_type          VARCHAR(64),
    is_default          BOOLEAN NOT NULL DEFAULT FALSE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.certificate_template_steps (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_set_id     UUID NOT NULL REFERENCES catalog.certificate_template_sets(id) ON DELETE CASCADE,
    step_number         INTEGER NOT NULL CHECK (step_number IN (1, 2)),
    name                VARCHAR(255) NOT NULL,
    file_path           VARCHAR(512) NOT NULL,
    placeholders        JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_catalog_cert_steps_set_step UNIQUE (template_set_id, step_number)
);

CREATE TABLE catalog.package_bundles (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_type        VARCHAR(32) NOT NULL,
    version             INTEGER NOT NULL,
    label               VARCHAR(255) NOT NULL,
    source_zip_name     VARCHAR(512),
    zip_path            VARCHAR(512) NOT NULL,
    file_count          INTEGER NOT NULL DEFAULT 0,
    analysis_json       JSONB,
    is_active           BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_by_id      INTEGER,
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_package_bundles_type_version UNIQUE (package_type, version)
);

CREATE INDEX idx_package_bundles_type ON catalog.package_bundles(package_type);
CREATE INDEX idx_package_bundles_active ON catalog.package_bundles(package_type, is_active);

CREATE TABLE catalog.event_profiles (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(255) NOT NULL,
    preparation_theme       VARCHAR(32),
    package_type            VARCHAR(32),
    event_type_label        VARCHAR(64),
    active_bundle_id        UUID REFERENCES catalog.package_bundles(id),
    package_template_ids    JSONB,
    certificate_set_id      UUID REFERENCES catalog.certificate_template_sets(id),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE catalog.system_settings (
    key             VARCHAR(128) PRIMARY KEY,
    value           TEXT NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO catalog.system_settings (key, value) VALUES
    ('zip_name_pattern', '{project_number}_{event_name}_{city}_{country}_{date}'),
    ('storage_gc_enabled', 'true'),
    ('storage_gc_retention_days', '14')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- events-service
-- ---------------------------------------------------------------------------
CREATE TABLE events.annual_imports (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year            INTEGER NOT NULL,
    filename        VARCHAR(255) NOT NULL,
    imported_by_id  INTEGER NOT NULL REFERENCES identity.utilisateurs(id),
    row_count       INTEGER NOT NULL DEFAULT 0,
    error_report    JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events.events (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    annual_import_id        UUID REFERENCES events.annual_imports(id),
    project_number          VARCHAR(64) NOT NULL,
    title                   VARCHAR(512) NOT NULL,
    event_type              VARCHAR(255),
    preparation_theme       VARCHAR(32) CHECK (preparation_theme IN ('operatory', 'pbo', 'iec')),
    country                 VARCHAR(128),
    city                    VARCHAR(128),
    region                  VARCHAR(128),
    responsible_person      VARCHAR(255),
    project_status          VARCHAR(128),
    start_date              DATE,
    end_date                DATE,
    registration_open       BOOLEAN NOT NULL DEFAULT false,
    registration_paid       BOOLEAN NOT NULL DEFAULT false,
    registration_fee        NUMERIC(10, 2),
    registration_currency   VARCHAR(8) NOT NULL DEFAULT 'XAF',
    status                  VARCHAR(32) NOT NULL DEFAULT 'imported'
                            CHECK (status IN ('imported', 'in_progress', 'ready', 'generated', 'error')),
    metadata_json           JSONB,
    budget_json             JSONB,
    certificate_context_json JSONB,
    generation_options_json JSONB,
    certificate_set_id      UUID REFERENCES catalog.certificate_template_sets(id),
    event_profile_id        UUID REFERENCES catalog.event_profiles(id),
    package_template_ids    JSONB,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events.participants (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    full_name           VARCHAR(255) NOT NULL,
    last_name           VARCHAR(128),
    first_name          VARCHAR(128),
    hospital            VARCHAR(255),
    email               VARCHAR(255),
    statut              VARCHAR(128),
    certificate_role    VARCHAR(32) NOT NULL DEFAULT 'participant',  -- participant | enseignant | responsable
    row_number          INTEGER,
    registration_meta   JSONB,
    phone               VARCHAR(32),
    email_normalized    VARCHAR(255),
    phone_normalized    VARCHAR(32),
    profession          VARCHAR(128),
    gender              CHAR(1),  -- F | M | X (nullable)
    photo_key           VARCHAR(512),
    badge_code          VARCHAR(12),
    badge_sent_at       TIMESTAMPTZ,  -- dernier envoi du badge par e-mail
    registration_source VARCHAR(16) NOT NULL DEFAULT 'import',  -- import | manual | self
    payment_status      VARCHAR(16) NOT NULL DEFAULT 'not_required',  -- not_required | pending | paid
    imported_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events.attendance (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    participant_id  UUID NOT NULL REFERENCES events.participants(id) ON DELETE CASCADE,
    day             DATE NOT NULL,
    checked_in_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    checked_in_by   INTEGER REFERENCES identity.utilisateurs(id) ON DELETE SET NULL,
    method          VARCHAR(16) NOT NULL DEFAULT 'scan' CHECK (method IN ('scan', 'manual', 'auto')),
    CONSTRAINT uq_events_attendance_participant_day UNIQUE (participant_id, day)
);

CREATE TABLE events.event_attachments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    attachment_type     VARCHAR(64) NOT NULL,
    file_path           VARCHAR(512) NOT NULL,
    original_filename   VARCHAR(255) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events.event_tasks (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    title         VARCHAR(255) NOT NULL,
    description   TEXT,
    status        VARCHAR(16) NOT NULL DEFAULT 'todo' CHECK (status IN ('backlog', 'todo', 'doing', 'done')),
    position      INTEGER NOT NULL DEFAULT 0,
    due_date      DATE,
    assignee_name VARCHAR(160),
    assignee_user_id INTEGER,   -- utilisateur TIP responsable (identity.utilisateurs.id, sans FK inter-services)
    priority      VARCHAR(16) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    system_key    VARCHAR(64),  -- tâche de base (NULL = personnalisée), unique par événement
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE events.event_presentations (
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

CREATE INDEX idx_events_events_status ON events.events(status);
CREATE INDEX idx_events_events_project_number ON events.events(project_number);
CREATE INDEX idx_events_participants_event_id ON events.participants(event_id);
CREATE INDEX idx_events_participants_certificate_role ON events.participants(event_id, certificate_role);
CREATE UNIQUE INDEX idx_events_participants_badge_code ON events.participants(badge_code) WHERE badge_code IS NOT NULL;
CREATE UNIQUE INDEX idx_events_participants_event_email_norm ON events.participants(event_id, email_normalized) WHERE email_normalized IS NOT NULL;
CREATE UNIQUE INDEX idx_events_participants_event_phone_norm ON events.participants(event_id, phone_normalized) WHERE phone_normalized IS NOT NULL;
CREATE INDEX idx_events_participants_email_norm ON events.participants(email_normalized) WHERE email_normalized IS NOT NULL;
CREATE INDEX idx_events_attendance_event_day ON events.attendance(event_id, day);
CREATE INDEX idx_events_event_tasks_event ON events.event_tasks(event_id, status, position);
CREATE UNIQUE INDEX uq_events_event_tasks_system_key ON events.event_tasks(event_id, system_key) WHERE system_key IS NOT NULL;
CREATE INDEX idx_events_event_presentations_event ON events.event_presentations(event_id, day, position);

-- ---------------------------------------------------------------------------
-- docgen-service
-- ---------------------------------------------------------------------------
CREATE TABLE docgen.generation_jobs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id                UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    requested_by_id         INTEGER NOT NULL REFERENCES identity.utilisateurs(id),
    status                  VARCHAR(32) NOT NULL DEFAULT 'queued'
                            CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    rq_job_id               VARCHAR(128),
    zip_path                VARCHAR(512),
    zip_filename            VARCHAR(512),
    zip_purged_at           TIMESTAMPTZ,
    certificate_count       INTEGER NOT NULL DEFAULT 0,
    template_versions_json  JSONB,
    logs_json               JSONB,
    error_message           TEXT,
    started_at              TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_docgen_jobs_event_id ON docgen.generation_jobs(event_id);
CREATE INDEX idx_docgen_jobs_status ON docgen.generation_jobs(status);

CREATE TABLE docgen.certificate_generations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES events.events(id) ON DELETE CASCADE,
    requested_by_id     INTEGER NOT NULL REFERENCES identity.utilisateurs(id),
    role_filter         VARCHAR(32) NOT NULL DEFAULT 'all',
    certificate_count   INTEGER NOT NULL DEFAULT 0,
    storage_key         VARCHAR(512) NOT NULL,
    filename            VARCHAR(512) NOT NULL,
    preview_storage_key VARCHAR(512),
    preview_filename    VARCHAR(512),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_docgen_certificate_generations_event_id
    ON docgen.certificate_generations(event_id, created_at DESC);

-- QR de vérification des certificats (vérification publique par code)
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
