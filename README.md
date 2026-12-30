# Processing Support Platform (PSP)

Plateforme web d'automatisation des paquets documentaires AO Alliance / TRAUMATEC.

**Stack :** Microservices FastAPI · PostgreSQL 16 · Redis/RQ · MinIO · React 19 (design AdminLTE 3.2) · Nginx Gateway · Google Sign-In + identifiant/mot de passe · Docker Compose

## Structure du monorepo

```
traumatec-impact-platform/
├── packages/tip-common/       # Bibliothèque partagée (auth, config, storage S3, métriques)
├── services/
│   ├── identity/              # Auth (identifiant+mot de passe, Google), jeton de session, users, audit, e-mails SMTP (:8001)
│   ├── events/                # Événements, participants, badges QR, présence, tâches, programme, stats, assistant (:8002)
│   ├── catalog/               # Templates, paquets, certificats (jeux), profils            (:8003)
│   ├── docgen/                # Génération (paquet, programme .docx, certificats QR) + worker RQ (:8004)
│   └── _template/             # Squelette nouveau microservice
├── frontend/                  # React 19 + AdminLTE 3.2 (CSS) + Google Identity Services
├── scripts/                   # import_packages.py, seed_demo.py, migrations, déploiement
├── Template/                  # Sources AO Alliance (Word/Excel/PDF)
├── Packages/                  # Paquets syncés Template → OP_S, OP_C… (généré)
├── database/
│   ├── schema.sql             # Init PostgreSQL
│   └── migrations/            # Évolutions SQL idempotentes
├── infra/                     # Nginx, MinIO
├── docs/                      # Configuration, architecture, ADR
└── docker-compose.yml
```

## Démarrage local (complet)

```bash
cp .env.example .env
# Renseigner GOOGLE_CLIENT_ID, SESSION_JWT_SECRET, mots de passe Postgres/MinIO — voir docs/CONFIGURATION.md

docker compose up --build -d

# 1) Migrations SQL (si base déjà créée avant les dernières migrations)
bash scripts/apply_all_migrations.sh

# 2) Sync Template/ → Packages/{TYPE}/ puis import catalog (MinIO + DB)
bash scripts/deploy_templates.sh

# 3) (Optionnel) Importer le plan annuel réel
#    UI : Événements → Importer Projects.xlsx  (fichier Projects.xlsx à la racine)
#    ou télécharger le modèle mis en forme :
#    GET /api/v1/imports/annual-plan/template  → tip-import-evenements.xlsx
```

| URL | Description |
|-----|-------------|
| http://localhost:8080 | Gateway Nginx (frontend + API) |
| http://localhost:8080/signin | Connexion TIP |
| http://localhost:8025 | Mailpit — emails dev |
| http://localhost:9001 | MinIO Console — documents |

> Premier build Docker : ~3 Go. Les builds suivants utilisent le cache.

## Démarrage léger (faible connexion)

```bash
docker compose -f docker-compose.yml -f docker-compose.lite.yml up -d --build \
  postgres redis minio identity events catalog docgen docgen-worker
cd frontend && npm run dev        # le frontend tourne hors Docker et proxifie /api vers les ports 800x
```

Exclus en mode léger : `analytics`, `nginx`. Ports hôte décalés (Postgres 5433, Redis 6380, MinIO 9100/9101).

## Données réelles et de démonstration

```bash
python3 scripts/import_packages.py            # importe les vrais paquets du dossier Packages/ dans le catalogue
python3 scripts/seed_demo.py --apply          # participants, présences, tâches, enseignants de démo (idempotent)
python3 scripts/seed_demo.py --purge          # supprime tout ce que la démo a créé
```

Le compte administrateur par défaut est créé au premier démarrage d'`identity` à partir de
`BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` (voir `.env.example`).

## Fonctionnalités récentes

- Interface AdminLTE 3.2 : mode sombre, plein écran, loader de démarrage, pages d'erreur et notifications (SweetAlert) au même style.
- Connexion : identifiant + mot de passe, « Rester connecté », « Mot de passe oublié », Google Identity (photo de profil reprise).
- Participants : inscription publique `/inscription/:eventId`, badges QR, présence par jour, import CSV/Excel, anti-doublons e-mail/téléphone, export, parcours `/participants/:id`, statistiques par année/pays (carte par villes), menu Participants > Statistiques (`/participants/statistiques`, tableau de bord type Power BI avec filtres croisés et export CSV/Excel), assistant en langage naturel (export PDF/CSV).
- Certificats : QR code + code unique, vérification publique `/verify/:code` et saisie manuelle `/verify`.
- Événements : vue calendrier/tableau, progression, Kanban de tâches (responsable choisi parmi les utilisateurs, priorités colorées, filtres), affiche d'inscription imprimable, programme et présentations ordonnées par jour (intervenants), programme `.docx` joint au paquet.
- Retirés : Clerk, GuideHub, monitoring Prometheus/Grafana, pages Référentiels et Stockage.

## Templates documentaires

| Étape | Commande / UI |
|-------|----------------|
| Sources | Dossier [`Template/`](Template/) |
| Sync vers codes TIP | `python3 scripts/sync_template_to_packages.py` |
| Bootstrap catalog | `docker compose exec catalog python /app/scripts/bootstrap_packages_db.py --force` |
| UI | Documents → Templates → Charger paquets système |

Détail des types : [`Packages/README.md`](Packages/README.md) · Parcours import : [`docs/import-templates-flow.md`](docs/import-templates-flow.md)

## Modèles Excel téléchargeables

| Modèle | Endpoint | Usage |
|--------|----------|--------|
| `tip-import-evenements.xlsx` | `GET /api/v1/imports/annual-plan/template` | Plan annuel (format Projects.xlsx) |
| `tip-import-participants-certificats.xlsx` | `GET /api/v1/participants/import-template` | Liste participants / certificats |

Les fichiers générés ont une mise en forme TIP (bandeau, en-têtes, exemples, listes déroulantes, feuille Aide).

## Dev local (un service Python)

```bash
pip install -e packages/tip-common
pip install -r services/events/requirements.txt
uvicorn app.main:app --app-dir services/events --reload --port 8002
```

Frontend hors Docker :

```bash
cd frontend && cp .env.example .env && npm install && npm run dev
```

## Production EC2

```bash
bash scripts/deploy-ec2.sh
# Après up : sync + bootstrap templates (inclus dans le script)
```

## Greffer un module

| Type | Guide |
|------|-------|
| Microservice Python TIP | [services/README.md](services/README.md) |
| App externe (Guides Next.js) | [docs/ecosystem.md](docs/ecosystem.md) |

## Documentation

- **[Configuration Google, .env et démarrage](docs/CONFIGURATION.md)**
- [Architecture microservices](docs/architecture.md)
- [Schéma base de données](database/README.md)
- [Parcours d'import](docs/import-templates-flow.md)
- [ADR](docs/decisions/)

## Sécurité

Référentiels suivis (OWASP Top 10, ASVS niveau 2, NIST 800-63B), état des mesures, écarts connus et procédures d'urgence : [docs/SECURITE.md](docs/SECURITE.md).
Contrôle automatisé de la plateforme en marche : `python scripts/check_security_live.py`.
