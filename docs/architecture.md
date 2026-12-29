# Architecture — Traumatec Impact Platform

> **Document de synthèse.** Pour les livrables complets :
> - **[L-02 Cahier d'analyse](CAHIER_D_ANALYSE.md)** — UML analyse (cas d'utilisation, classes, séquences système) — PNG : `diagrams/analyse/`
> - **[L-03 Cahier de conception](CAHIER_DE_CONCEPTION.md)** — composants, classes de conception, déploiement, maquettes — PNG : `diagrams/conception/`
> - **[L-01 Cahier des charges](CAHIER_DES_CHARGES.md)** — besoins métier
> - **[Index diagrammes](diagrams/README.md)** — sources PlantUML et régénération PNG

## Vue d'ensemble (microservices)

```mermaid
flowchart TB
    subgraph client [Navigateur]
        FE[React 19 Frontend — AdminLTE 3.2]
    end

    subgraph gateway [API Gateway]
        NGINX[Nginx :443]
    end

    subgraph services [Microservices FastAPI]
        ID[identity :8001]
        EV[events :8002]
        CA[catalog :8003]
        DG[docgen :8004]
        AN[analytics :8005]
    end

    subgraph async [Async]
        W[docgen-worker RQ]
    end

    subgraph infra [Infrastructure]
        PG[(PostgreSQL 16)]
        REDIS[(Redis 7)]
        MINIO[(MinIO)]
    end

    GOOGLE[Google Identity]

    FE --> NGINX
    NGINX -->|/api/v1/*| ID & EV & CA & DG & AN
    NGINX -->|/*| FE
    FE -->|id_token| GOOGLE
    ID -->|vérifie id_token| GOOGLE
    ID & EV & CA & DG --> PG
    EV -.->|HTTP interne| CA
    DG -.->|HTTP interne| EV
    DG -.->|HTTP interne| CA
    DG --> REDIS
    W --> REDIS
    W --> PG
    W --> MINIO
    CA --> MINIO
    DG --> MINIO
```

## Écosystème Traumatec

**Guides procédures (GuideHub)** = application **Next.js séparée**, **sans aucune intégration avec TIP** (pont d'authentification, proxy Nginx `/gh/` et port 3101 supprimés). TIP peut seulement afficher un lien externe « Documentation » (`VITE_DOCS_URL`, masqué si vide).

## Services retirés

Clerk (remplacé par Google + identifiant/mot de passe), OnlyOffice (édition en ligne retirée ; alternative à choisir, **Collabora** en piste principale), GuideHub (autonome), monitoring Prometheus / Grafana / cAdvisor, pages Référentiels et Stockage du frontend. Stockage consultable via la console MinIO. Un démarrage léger est fourni (`docker-compose.lite.yml`, sans `analytics` ni `nginx`).

```mermaid
flowchart LR
    TIP[TIP React + FastAPI] --> GOOGLE[Google Identity]
```

Détails : [ecosystem.md](ecosystem.md) · [ADR-009](decisions/009-external-apps-nextjs-guides.md) (abandonné) · [ADR-011](decisions/011-google-auth-session-jwt.md)

## Isolation des données (schémas PostgreSQL)

| Schéma | Service | Tables principales |
|--------|---------|-------------------|
| `identity` | identity | utilisateurs, user_roles, audit_logs, audit_export_*, notifications |
| `events` | events | annual_imports, events, participants (badge_code, anti-doublons), attendance, event_tasks, event_presentations, event_attachments, teachers, national_contacts |
| `catalog` | catalog | package_templates, package_bundles, package_activity_categories, package_type_definitions, event_profiles, certificate_template_sets/steps |
| `docgen` | docgen | generation_jobs, package_workflow_steps, package_file_reviews, certificate_generations, issued_certificates (QR + code unique) |

Les clés étrangères cross-schéma restent valides dans une instance PostgreSQL unique (ADR-008).

## Routage API Gateway

| Préfixe URL | Service |
|-------------|---------|
| `/api/v1/auth` (login, google, forgot/reset-password, accept-invitation), `/users`, `/audit`, `/notifications` | identity |
| `/api/v1/events` (dont `/participants`, `/attendance`, `/badges`, `/tasks`, `/presentations`), `/participants` (stats, parcours, photo), `/public` (inscription), `/imports`, `/teachers`, `/national-contacts`, `/assistant` | events |
| `/api/v1/templates`, `/certificate-sets`, `/packages`, `/profiles` | catalog |
| `/api/v1/generations` (dont `/events/{id}/programme`), `/workflow`, `/certificates` (dont `/verify/{code}`, public), `/preview/pdf` (aperçu fidèle docx -> PDF via LibreOffice headless, présent dans l'image docgen) | docgen |
| `/api/v1/analytics` | analytics |

Le frontend n'appelle **jamais** les ports 8001–8005 en production : tout passe par Nginx.

## Package partagé `tip-common`

```
packages/tip-common/tip_common/
├── app_factory.py    # create_service_app()
├── config.py         # BaseServiceSettings + URLs inter-services
├── security.py       # Jeton de session TIP (SessionTokenVerifier), rôles
├── contracts.py      # Contrats Pydantic inter-modules
└── database.py       # SQLAlchemy helpers
```

## Pipeline DocGen

```mermaid
sequenceDiagram
    participant U as Support admin.
    participant GW as Nginx
    participant DG as docgen-service
    participant EV as events-service
    participant Q as Redis/RQ
    participant W as Worker

    U->>GW: POST /api/v1/generations/events/{id}
    GW->>DG: forward
    DG->>EV: GET event + participants (HTTP interne)
    DG->>Q: enqueue run_docgen_job
    DG-->>U: job_id
    Q->>W: run_docgen_job
    W->>W: pipeline 2 étapes certificats + programme .docx + ZIP
    U->>GW: GET /generations/{id}/download
    GW->>DG: forward
```

## Workflow qualité (in-app)

États : `generated` → `submitted` → `under_procedure_review` → `procedure_approved` → `under_final_validation` → `approved`

Voir [REFACTOR_RBAC_WORKFLOW.md](REFACTOR_RBAC_WORKFLOW.md) et [CAHIER_DE_CONCEPTION.md](CAHIER_DE_CONCEPTION.md) §8.

## Décisions documentées

- [ADR-008 — Microservices modulaires](decisions/008-microservices-modular-architecture.md)
- [ADR-011 — Connexion Google et jeton de session TIP](decisions/011-google-auth-session-jwt.md) (remplace [ADR-010](decisions/010-clerk-auth-closed-app.md), historique)
- [ADR-007 — Certificats 2 passes](decisions/007-certificate-two-step-pipeline.md)
- [Écosystème Traumatec](ecosystem.md)

## Étendre le système

| Besoin | Approche |
|--------|----------|
| Nouvelle brique **backend TIP** (Python) | `services/_template/` → [services/README.md](../services/README.md) |
| Nouveau **produit Traumatec** (ex. un autre produit) | **Autre dépôt**, stack libre (Next.js) → [ecosystem.md](ecosystem.md) |

Ne pas greffer Next.js dans le `docker-compose.yml` TIP.
