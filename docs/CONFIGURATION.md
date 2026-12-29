# Configuration TIP — Google, .env et démarrage

Guide pas à pas pour configurer **Traumatec Impact Platform** en local ou sur VPS.

L'authentification repose sur la **connexion Google** (Google Identity Services, OpenID Connect). TIP émet ensuite son propre jeton de session. Clerk n'est plus utilisé (voir [ADR-011](decisions/011-google-auth-session-jwt.md)).

---

## 1. Prérequis

- Docker Compose v2
- Un compte Google (Google Cloud Console) pour créer l'ID client OAuth
- Un compte e-mail SMTP pour l'envoi des invitations (Gmail / Google Workspace en production, Mailpit en dev) — facultatif : sans SMTP l'admin copie le lien d'invitation
- Node 20+ (dev frontend hors Docker)

---

## 2. Console Google Cloud

1. [console.cloud.google.com](https://console.cloud.google.com) → créer ou choisir un projet.
2. **APIs et services** → **Écran de consentement OAuth** : configurer l'application (nom `Traumatec Impact Platform`).
3. **Identifiants** → **Créer des identifiants** → **ID client OAuth** → type **Application Web**.
4. **Origines JavaScript autorisées** :

```
https://tip-platform.hopto.org
http://localhost:5173
http://localhost:8080
```

Ajouter `http://<LAN_HOST>:5173` si l'application est consultée depuis le réseau local.

5. Aucune **URI de redirection** n'est nécessaire : Google Identity Services renvoie l'`id_token` directement au frontend.
6. Copier l'**ID client** (`xxxx.apps.googleusercontent.com`) dans `GOOGLE_CLIENT_ID` (voir section 3). Il n'y a pas de secret client à renseigner.

### Fonctionnement de la connexion

1. Le frontend affiche le bouton Google et obtient un `id_token`.
2. Il l'envoie à `POST /api/auth/google` (service identity).
3. identity vérifie le jeton : signature RS256 (clés `https://www.googleapis.com/oauth2/v3/certs`), audience = `GOOGLE_CLIENT_ID`, émetteur `accounts.google.com`, `email_verified`.
4. identity retrouve l'utilisateur préalablement créé par un administrateur : par `google_sub`, sinon, à la **première connexion**, par **e-mail exact** (puis enregistre `google_sub` et la photo Google dans `avatar_url`).
5. identity émet le **jeton de session TIP** : JWT HS256, émetteur `tip-identity`, `sub` = id utilisateur, signé avec `SESSION_JWT_SECRET`, durée `SESSION_TTL_MINUTES` (défaut 720 = 12 h).
6. Le frontend stocke le jeton en `sessionStorage` et l'envoie aux services. events, catalog, docgen et analytics le valident avec le même `SESSION_JWT_SECRET` (`SessionTokenVerifier` de `tip-common`).

Il n'y a ni mot de passe, ni réinitialisation, ni inscription : seuls les utilisateurs créés par un administrateur peuvent se connecter.

---

## 3. Fichier `.env` (racine du projet)

```bash
cp .env.example .env
```

Exemple :

```env
# --- PostgreSQL ---
POSTGRES_DB=tip
POSTGRES_USER=tip
POSTGRES_PASSWORD=tip_dev_password
POSTGRES_PORT=5432

# --- Google + session TIP ---
GOOGLE_CLIENT_ID=123456789-xxxx.apps.googleusercontent.com
# Requis, partagé par tous les services : openssl rand -hex 48
SESSION_JWT_SECRET=
SESSION_TTL_MINUTES=720
INVITATION_TTL_HOURS=168

# --- Admin initial (créé au 1er démarrage, sans mot de passe) ---
BOOTSTRAP_ADMIN_EMAIL=admin@traumatec.org
BOOTSTRAP_ADMIN_NOM=Nkoa
BOOTSTRAP_ADMIN_PRENOM=Dominique

# --- Frontend (passé au conteneur frontend) ---
VITE_API_BASE_URL=/api
VITE_GUIDES_URL=http://localhost:3000

# --- Gateway ---
NGINX_PORT=8080
FRONTEND_PORT=5173
CORS_ORIGINS=http://localhost:5173,http://localhost:8080
```

Générer le secret de session :

```bash
openssl rand -hex 48
```

> `GOOGLE_CLIENT_ID` est transmis au backend et, via `docker-compose` / `Dockerfile`, au frontend sous le nom `VITE_GOOGLE_CLIENT_ID` : une seule valeur à renseigner dans le `.env` racine. Voir `.env.example` pour la liste complète des variables.

### Admin initial

Renseigner `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NOM` et `BOOTSTRAP_ADMIN_PRENOM`. Au démarrage, `identity-service` vérifie si l'e-mail existe en base ; sinon il crée l'administrateur **sans mot de passe** et génère un lien d'activation.

- Si SMTP est actif, le lien est envoyé par e-mail.
- Sinon, le **lien d'activation est affiché dans les logs** du conteneur `identity` : `docker compose logs identity | grep accept-invitation`.

L'adresse de l'admin initial doit être **l'adresse du compte Google** qui se connectera.

### 3.1 SMTP (invitations)

TIP envoie les invitations **au nom de Traumatec** par SMTP. Sans SMTP, l'admin copie le lien affiché à la création de l'utilisateur.

**Production — Gmail / Google Workspace** :

```env
SMTP_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USERNAME=noreply@traumatec.org
SMTP_PASSWORD=mot_de_passe_d_application
```

`SMTP_PASSWORD` est un **mot de passe d'application** Google (compte avec validation en deux étapes), pas le mot de passe du compte.

**Développement — [Mailpit](https://github.com/axllent/mailpit)** (inclus dans Docker) :

| Port | Usage |
|------|--------|
| `1025` | SMTP (identity → Mailpit) |
| **http://localhost:8025** | Lire les invitations envoyées |

Pour recevoir les e-mails dans Mailpit, mettre `SMTP_ENABLED=true` (valeur par défaut : `false`, avec `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_USE_TLS=false`).

**Couleurs** : les templates HTML reprennent la palette TailAdmin du site (`brand-500`, `brand-950`, gris…) définie dans `frontend/src/index.css` et dupliquée côté backend dans `services/identity/app/services/brand_tokens.py`. Si vous changez le thème du site, mettez à jour ce fichier.

### 3.2 Parcours d'invitation

1. **Admin** remplit le formulaire → `POST /api/admin/users/create`.
2. **Identity** crée l'utilisateur et génère un **jeton à usage unique**, stocké **haché (SHA-256)** (`invitation_token_hash` + `invitation_expires_at`), durée `INVITATION_TTL_HOURS` (défaut 168 h).
3. **Identity** envoie l'e-mail HTML via SMTP avec le lien `/accept-invitation?token=…` (sans SMTP, le lien est affiché à l'admin).
4. L'invité ouvre le lien : `GET /api/auth/invitation/{token}` valide le jeton.
5. Il clique sur le bouton Google : `POST /api/auth/accept-invitation {token, credential}`. L'**e-mail du compte Google doit être égal à l'e-mail invité**.
6. Le compte est lié (`google_sub`) et l'utilisateur est connecté.

**Renvoyer** une invitation génère un **nouveau jeton** qui remplace l'ancien. Même logique pour l'admin initial.

---

## 4. Fichier `frontend/.env` (dev hors Docker)

```bash
cp frontend/.env.example frontend/.env
```

```env
VITE_GOOGLE_CLIENT_ID=123456789-xxxx.apps.googleusercontent.com
VITE_API_BASE_URL=/api
VITE_API_PROXY_TARGET=http://localhost:8080
VITE_GUIDES_URL=http://localhost:3000
```

---

## 5. Lancer la stack

```bash
docker compose up --build
```

| URL | Usage |
|-----|--------|
| http://localhost:8080 | Gateway (recommandé) |
| http://localhost:5173 | Frontend Vite direct |
| http://localhost:8080/signin | **Page de connexion TIP** (template TailAdmin + bouton Google) |
| http://localhost:8025 | **Mailpit** — e-mails dev (invitations) |
| http://localhost:9001 | **MinIO Console** — documents (templates, générations, uploads) |
| http://localhost:9090 | **Prometheus** — collecte métriques |
| http://localhost:3001 | **Grafana** — dashboard TIP (login = `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD`) |

> **Google en dev** : l'origine de la page doit figurer dans les **origines JavaScript autorisées** (`http://localhost:5173`, `http://localhost:8080`). Évitez **`https://localhost:5173`** : Vite n'a pas de certificat TLS sur ce port. Nginx route `/api/auth/` vers identity et sa CSP autorise `accounts.google.com/gsi`.

### Observabilité (Prometheus + Grafana)

- Chaque microservice FastAPI expose `/metrics` (débit, latence, erreurs HTTP).
- **Prometheus** scrape aussi PostgreSQL, Redis, MinIO et les conteneurs Docker (cAdvisor).
- **Grafana** charge automatiquement le dashboard *Traumatec Impact Platform — Vue d'ensemble* (dossier **Traumatec TIP**).

| Port | Usage |
|------|--------|
| `9090` | Prometheus UI |
| `3001` | Grafana (évite le conflit avec Guides sur `3000`) |
| `8089` | cAdvisor (métriques conteneurs) |

### MinIO (stockage documents)

Les fichiers (templates Word, PDF générés, imports) sont stockés dans **MinIO** (S3-compatible), bucket `tip-documents` :

| Préfixe | Usage |
|---------|--------|
| `templates/` | Modèles catalog |
| `generations/` | Sorties docgen |
| `uploads/` | Fichiers importés (events) |

| Port | Usage |
|------|--------|
| `9000` | API S3 (services Docker) |
| **http://localhost:9001** | Console web (login = `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`) |

Variables `.env` : `STORAGE_BACKEND=minio` (défaut) ou `local` pour revenir au dossier `./storage`.

---

## 6. Parcours utilisateur

### Connexion (`/signin`)

Page TailAdmin avec le **bouton Google** (compte Google dont l'e-mail correspond à un utilisateur créé par l'admin). Pas de mot de passe, pas de réinitialisation, pas d'inscription publique. Les invités activent leur compte via le lien reçu par e-mail → `/accept-invitation`.

### Tableaux de bord (selon rôle)

| Rôle | Dashboard | Menu extra |
|------|-----------|------------|
| **preparateur** | Métriques événements, actions rapides | Événements, Guides |
| **administrateur** | Métriques admin + lien utilisateurs | + Administration |

Les **deux rôles** voient :

- Lien **Guides procédures** (sidebar + carte dashboard) → `VITE_GUIDES_URL`
- Menu profil / déconnexion

### Créer d'autres utilisateurs

Admin connecté → **Administration → Utilisateurs** → formulaire d'invitation. E-mail Traumatec visible dans Mailpit (dev) ou boîte destinataire (prod) ; sans SMTP, copier le lien affiché.

---

## 7. Paquets documentaires (templates)

Les modèles Word/Excel/PDF sources sont dans **`Template/`** (`Paquet_Cours/`, `Paquet_Sem/`).
Ils sont synchronisés vers **`Packages/{TYPE}/`** puis importés dans MinIO par le service **catalog**.

| Étape | Qui | Action |
|-------|-----|--------|
| 1 | Admin | `docker compose up -d` (catalog, docgen, MinIO, Redis) |
| 2 | Admin | `bash scripts/apply_all_migrations.sh` |
| 3 | Admin | `bash scripts/deploy_templates.sh` (sync + bootstrap) |
| 4 | Admin | Ou UI : **Documents → Templates → Charger paquets système** |
| 5 | Préparateur | Importer `Projects.xlsx` / modèle événements, puis participants |
| 6 | Préparateur | **Documents → Génération** → générer le paquet ZIP |

Voir aussi [`Packages/README.md`](../Packages/README.md) et [`docs/import-templates-flow.md`](import-templates-flow.md).

---

## 8. Pont avec Guides (Next.js)

Le pont GuideHub (ticket Redis, handoff) est conservé côté TIP. **Point d'attention** : GuideHub (application externe Next.js) utilise encore sa propre authentification ; il doit migrer vers Google ou accepter le jeton de session TIP (voir [EVOLUTIONS_V3.md §2.5](EVOLUTIONS_V3.md)). Ce travail n'est pas réalisé à ce jour.

---

## 9. Dépannage

| Problème | Solution |
|----------|----------|
| Bouton Google absent / « GOOGLE_CLIENT_ID manquant » | Renseigner `GOOGLE_CLIENT_ID` (backend) et `VITE_GOOGLE_CLIENT_ID` (frontend, `frontend/.env` ou variables Docker) puis reconstruire le frontend |
| identity ne démarre pas / « SESSION_JWT_SECRET manquant » | Définir `SESSION_JWT_SECRET` (`openssl rand -hex 48`), identique pour tous les services |
| Erreur Google « origin_mismatch » ou bouton sans effet | Ajouter l'origine exacte (schéma + hôte + port) aux origines JavaScript autorisées de l'ID client |
| « Aucun compte TIP pour … » | L'e-mail Google n'existe pas dans `identity.utilisateurs` : l'admin doit créer l'utilisateur avec **exactement** cette adresse |
| « Cette invitation est destinée à … » | Le compte Google utilisé n'a pas l'e-mail invité : se reconnecter avec le bon compte Google |
| « Invitation expirée » | Jeton dépassé (`INVITATION_TTL_HOURS`) ou remplacé : l'admin utilise **Renvoyer** |
| « Compte désactivé » | Toggle admin ou `est_actif = false` |
| Bootstrap admin absent | Vérifier les logs `identity` et `BOOTSTRAP_ADMIN_EMAIL` ; le lien d'activation y est affiché |
| Invitation non reçue | Vérifier Mailpit http://localhost:8025 ; logs `identity` ; `SMTP_ENABLED=true` ; en Gmail, mot de passe d'application ; sinon copier le lien affiché |
| Session expirée | Jeton de session échu (`SESSION_TTL_MINUTES`) : se reconnecter |
| Guides ne s'ouvre pas | Définir `VITE_GUIDES_URL` et rebuild frontend |

---

## 10. Variables — référence rapide

| Variable | Service | Description |
|----------|---------|-------------|
| `GOOGLE_CLIENT_ID` | identity | Audience attendue de l'`id_token` Google |
| `VITE_GOOGLE_CLIENT_ID` | frontend | ID client Google (bouton GIS) |
| `SESSION_JWT_SECRET` | tous les services | Secret HS256 du jeton de session (requis, `openssl rand -hex 48`) |
| `SESSION_TTL_MINUTES` | identity | Durée du jeton de session (défaut 720) |
| `INVITATION_TTL_HOURS` | identity | Validité du lien d'invitation (défaut 168) |
| `BOOTSTRAP_ADMIN_EMAIL` / `_NOM` / `_PRENOM` | identity | Admin initial (sans mot de passe) |
| `VITE_GUIDES_URL` | frontend | Lien module Guides |
| `VITE_API_BASE_URL` | frontend | Préfixe API (`/api`) |
| `APP_PUBLIC_URL` | identity | URL publique TIP (liens invitation) |
| `SMTP_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_TLS` | identity | Relais e-mail (Mailpit en dev, Gmail en prod) |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | identity | Identifiants SMTP (mot de passe d'application Gmail) |
| `MAILPIT_UI_PORT` | docker | Interface web Mailpit (8025) |
| `STORAGE_BACKEND` | catalog, events, docgen | `minio` ou `local` |
| `MINIO_*` | catalog, events, docgen | Connexion bucket documents |
| `MINIO_CONSOLE_PORT` | docker | Console MinIO (9001) |
| `PROMETHEUS_PORT` | docker | UI Prometheus (9090) |
| `GRAFANA_PORT` | docker | UI Grafana (3001) |
| `GRAFANA_ADMIN_*` | grafana | Identifiants admin Grafana |
| `CADVISOR_PORT` | docker | Métriques conteneurs (8089) |

Variables supprimées : `CLERK_*`, `VITE_CLERK_*`, `BOOTSTRAP_ADMIN_CLERK_ID`, `CLERK_WEBHOOK_SECRET`, `INVITATION_SMTP_FALLBACK`.
