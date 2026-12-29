# Évolutions TIP — version 3

**Application :** Traumatec Impact Platform (TIP)
**Date :** décembre 2026
**Branche de référence :** `staging`
**Documents mis à jour par cette évolution :** [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) (L-01), [CAHIER_D_ANALYSE.md](CAHIER_D_ANALYSE.md) (L-02), [CAHIER_DE_CONCEPTION.md](CAHIER_DE_CONCEPTION.md) (L-03)

Ce document décrit ce qui change par rapport à la version 2 du cahier des charges. Tout ce qui n'y figure pas reste inchangé.

## Sommaire

1. [Résumé des changements](#1-résumé-des-changements)
2. [Authentification : retrait de Clerk, passage à Google](#2-authentification--retrait-de-clerk-passage-à-google)
3. [Invitations par e-mail](#3-invitations-par-e-mail)
4. [Cours et programmes](#4-cours-et-programmes)
5. [Inscriptions](#5-inscriptions)
6. [Édition de documents en ligne](#6-édition-de-documents-en-ligne)
7. [Paiements (évolution à court terme)](#7-paiements-évolution-à-court-terme)
8. [Revue du frontend](#8-revue-du-frontend)
9. [Écarts relevés dans les cahiers existants](#9-écarts-relevés-dans-les-cahiers-existants)
10. [Nouveaux besoins fonctionnels](#10-nouveaux-besoins-fonctionnels)
11. [Points à confirmer](#11-points-à-confirmer)
12. [État d'avancement (décembre 2026)](#12-état-davancement-décembre-2026)

---

## 1. Résumé des changements

| Domaine | Avant (v2) | Après (v3) |
|---|---|---|
| Authentification | Clerk (JWT/JWKS), application fermée | Identifiant + mot de passe (« rester connecté », « mot de passe oublié ») et Google (OpenID Connect), jeton de session TIP |
| Invitations | Clerk envoie l'invitation, copie SMTP en secours | E-mail envoyé par TIP via Google (SMTP ou API Gmail) |
| Cours et séminaires | Génération du paquet par événement | Listes participants/enseignants par jour d'activité, programme par intervenant |
| Inscriptions | Pas de portail public, participants importés par Excel | Inscription autonome, badge, support numérique et programme accessibles |
| Édition en ligne | ONLYOFFICE uniquement, problèmes de chargement | OnlyOffice rétabli (page d'édition unique, sans édition par blocs ni aperçu PDF) |
| Paiements | Hors périmètre | Cours gratuits ou payants, certificat téléchargeable après paiement |

---

## 2. Authentification : retrait de Clerk, passage à Google

### 2.1 Décision

Clerk est retiré de la plateforme. La connexion se fait avec un compte Google. Cette décision remplace l'[ADR 010](decisions/010-clerk-auth-closed-app.md), qui devra être marquée « remplacée » et suivie d'un nouvel ADR.

### 2.2 Principe retenu

1. Le frontend affiche le bouton « Se connecter avec Google » (Google Identity Services).
2. Google renvoie un jeton d'identité (`id_token`) au frontend.
3. Le frontend l'envoie au service `identity`, qui le vérifie : signature, `iss` (`accounts.google.com`), `aud` (identifiant client de TIP), expiration, et `email_verified = true`.
4. Le service `identity` retrouve l'utilisateur par son identifiant Google (`sub`), ou par son e-mail à la première connexion.
5. Le service `identity` émet ensuite **son propre jeton de session** (JWT court, signé, avec rôles). Les autres services (`events`, `catalog`, `docgen`, `analytics`) vérifient ce jeton comme ils vérifiaient celui de Clerk.

Le point 5 est une recommandation : les services ne dépendent pas directement de Google, et le changement reste limité à `identity` et au paquet `tip-common`.

### 2.3 Accès réservé ou ouvert

| Population | Règle |
|---|---|
| Personnel (administrateur, support administratif, contrôle procédure, validateur) | Compte créé par invitation uniquement. Un compte Google non invité est refusé. |
| Participants | Compte créé par l'inscription autonome (voir section 5). |

### 2.4 Périmètre technique à modifier

**Backend**

| Élément | Fichier |
|---|---|
| Client et vérification des jetons Clerk | `services/identity/app/services/clerk_client.py`, `clerk_token.py` |
| Webhook Clerk | `services/identity/app/api/webhooks/clerk.py` |
| Liaison utilisateur | `services/identity/app/services/user_linking.py`, `bootstrap.py` |
| Dépendance d'authentification | `services/identity/app/deps/auth.py` |
| Sécurité partagée | `packages/tip-common/tip_common/security.py`, `config.py`, `email_identity.py` |
| Base de données | colonne `identity.utilisateurs.clerk_id` → `google_sub` (migration SQL) |
| Variables d'environnement | `CLERK_*` supprimées, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, clés de signature de session ajoutées |

**Frontend** (détail en section 8)

`ClerkRootProvider.tsx`, `SignInForm.tsx`, `AcceptInvitationForm.tsx`, `clerkErrors.ts`, `config/clerk.ts`, `main.tsx`, `vite.config.ts`, `Dockerfile`, `package.json` (`@clerk/clerk-react`).

**Infrastructure**

`infra/nginx/snippets/clerk-proxy.conf` et ses inclusions dans `nginx.conf` et `nginx.prod.conf`, variables `VITE_CLERK_*` dans `docker-compose*.yml` et `.env.example`, `docs/CONFIGURATION.md`.

### 2.5 Conséquences à traiter

- **Pont GuideHub.** Supprimé : GuideHub héberge sa propre documentation et n'est plus intégré à TIP (plus de ticket Redis, de proxy `/gh/` ni de port 3101). Seul un lien externe optionnel `VITE_DOCS_URL` subsiste. Le monitoring (Prometheus, Grafana, cAdvisor, exporters) est également supprimé : la console MinIO suffit pour le stockage.
- **Mots de passe.** Retour de la connexion par identifiant + mot de passe en complément de Google (scrypt, « Rester connecté », `/forgot-password`, `/reset-password`, changement de mot de passe authentifié).
- **Comptes existants.** Chaque utilisateur actuel doit disposer d'un compte Google lié à l'e-mail enregistré dans TIP. La liaison se fait à la première connexion, par e-mail vérifié.
- **Administrateur initial.** `BOOTSTRAP_ADMIN_CLERK_ID` est remplacé par un e-mail d'administrateur initial.

---

## 3. Invitations par e-mail

### 3.1 Avant

Clerk envoyait l'invitation. TIP envoyait une copie par SMTP si `INVITATION_SMTP_FALLBACK=true`. Le code d'envoi existe déjà (`email_service.py`, `email_templates.py`, `aiosmtplib`).

### 3.2 Après

TIP envoie lui-même toutes les invitations, via Google :

| Option | Quand la choisir |
|---|---|
| SMTP Google Workspace (mot de passe d'application) | Solution simple, suffisante pour de petits volumes |
| API Gmail (OAuth, compte de service) | Plus robuste, nécessite Google Workspace |

Fonctionnement :

1. L'administrateur crée l'utilisateur avec son e-mail et ses rôles.
2. TIP génère un **jeton d'invitation à usage unique**, stocké haché, avec une durée de validité (par exemple 7 jours).
3. L'e-mail contient le lien `/accept-invitation?token=…`.
4. L'invité ouvre le lien et se connecte avec Google. TIP vérifie que l'e-mail Google correspond à l'e-mail invité, puis active le compte.
5. L'administrateur peut renvoyer ou révoquer une invitation.

Les e-mails de notification et de confirmation d'inscription utilisent le même canal.

> Les invitations ne fonctionnent que si l'invité possède un compte Google. Voir le point 1 de la section 11.

---

## 4. Cours et programmes

*Correspond à la section « 3. Cours et programmes » de la liste modifiée.*

- Générer, pour chaque cours, la liste des participants et celle des enseignants.
- Générer ces listes en fonction des jours d'activité.
- Attribuer les présentations aux intervenants pendant le cours ou le séminaire, afin de générer le programme.

**Impact sur le modèle de données (à concevoir) :** une notion de **jour d'activité** rattachée à l'événement, la présence d'un participant ou d'un enseignant par jour, et une **séance** (jour, créneau, titre, intervenant) qui alimente le programme.

---

## 5. Inscriptions

*Correspond à la section « 4. Inscriptions » de la liste modifiée.*

- Permettre au participant de s'inscrire lui-même.
- Donner au participant inscrit l'accès à son badge, au support numérique et au programme.

**Conséquences :**

- Le portail public, exclu dans la v2 (« application fermée »), entre dans le périmètre.
- Les participants se connectent avec Google (section 2.3). Ils ont un rôle distinct des quatre rôles du personnel, limité à leurs propres inscriptions.
- Le modèle de participants, aujourd'hui alimenté par import Excel, accepte aussi les inscriptions autonomes. Les deux sources doivent coexister sans doublon (clé : e-mail et événement).
- Les pages publiques (liste des cours, inscription) et l'espace participant (badge, support, programme) sont à créer.

---

## 6. Édition de documents en ligne

*Correspond à la section « 8. Édition de documents en ligne » de la liste modifiée.*

**Décision (révisée) : OnlyOffice rétabli.** (Historique : il avait été retiré puis réintégré.) L'intégration ONLYOFFICE (service Document Server, routes d'édition et de prévisualisation, proxy Nginx) a été entièrement supprimée. La correction d'un fichier se fait désormais par **téléchargement, modification hors ligne, puis re-téléversement** (remplacement du fichier template, ou du fichier d'un paquet généré tant qu'il est modifiable). Une alternative d'édition en ligne reste à choisir : **Collabora Online** est la piste principale (à valider selon la charge serveur, BNF-15).

---

## 7. Paiements (évolution à court terme)

*Correspond à la section « 9. Évolutions dans un futur proche : paiements » de la liste modifiée.*

- Indiquer si l'inscription à un cours est gratuite ou payante.
- Intégrer un kit de paiement pour les cours payants.
- En cas de paiement, permettre l'authentification du certificat et son téléchargement à plusieurs reprises.

**Reste dans la version actuelle :** la génération des certificats et leur vérification par QR code. Seul ce qui dépend du paiement passe dans cette évolution. Voir le point 2 de la section 11.

---

## 8. Revue du frontend

Relevé établi à partir de `frontend/src` (routes de `App.tsx`, dossiers `features/`, `pages/`, `config/`).

### 8.1 Constats

| # | Constat | Action |
|---|---|---|
| F-01 | Clerk est lié à de nombreux fichiers (voir section 2.4) | Remplacer par un contexte d'authentification TIP (`AuthContext`) |
| F-02 | ~~Pages de démonstration TailAdmin routées~~ | Résolu : routes retirées d'`App.tsx`, design migré vers AdminLTE 3.2 |
| F-03 | Doublons de routes : `/profile` et `/profil`, redirections `/signin`, `/connexion`, `/signup` vers `/` | Garder une seule route par page |
| F-04 | ~~`/admin` redirigeait vers GuideHub~~ | Résolu : redirection et pont GuideHub supprimés |
| F-05 | Les dossiers `features/generations` et `features/landing` sont vides | Supprimer ou utiliser (`landing` pour le portail public) |
| F-06 | Le dossier `pages/` mélange pages métier et gabarit TailAdmin | Ranger par fonctionnalité, comme `features/` |
| F-07 | ~~`STRUCTURE.md` périmé~~ | Résolu : réécrit (plus de `/admin/referentiels` hors types de paquets, ni `/admin/stockage`) |
| F-08 | Routes publiques : `/inscription/:eventId`, `/verify`, `/verify/:code`, `/forgot-password`, `/reset-password` livrées ; espace participant non livré | Espace participant restant à faire |
| F-09 | Le découpage manuel des paquets JavaScript a déjà causé un écran blanc (commit `60e5a25`) | Ne pas le réintroduire sans test de démarrage |
| F-10 | Le chargement d'OnlyOffice était un point de lenteur connu | Résolu : édition en ligne retirée (section 6) |

### 8.2 Routes cibles

| Zone | Routes | Accès |
|---|---|---|
| Publique | `/` (connexion), `/inscription/:eventId`, `/verify`, `/verify/:code`, `/forgot-password`, `/reset-password`, `/accept-invitation` (livrées) ; `/cours`, `/cours/:id` (à faire) | Tous |
| Participant (à faire) | `/mon-espace`, `/mon-espace/badge`, `/mon-espace/programme`, `/mon-espace/supports`, `/mon-espace/certificats` | Participant connecté |
| Personnel | `/dashboard`, `/evenements/*`, `/certificats`, `/documents/*`, `/workflow/*`, `/notifications`, `/profil`, `/utilisateurs` | Selon rôle (inchangé) |
| Administration | `/admin/utilisateurs`, `/admin/referentiels/types-paquets`, `/admin/audit` (les pages Référentiels responsables/enseignants et Stockage sont supprimées) | Administrateur |

### 8.3 Pages à créer

- Portail public : liste des cours, fiche cours (gratuit ou payant), formulaire d'inscription.
- Espace participant : badge, programme, supports numériques, certificats.
- Gestion des jours d'activité et des séances dans la fiche événement.
- Listes participants/enseignants par jour (affichage et export).

---

## 9. Écarts relevés dans les cahiers existants

Relecture de [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) à faire passer à la v3.

| Passage | Problème | Correction |
|---|---|---|
| Section 2.4 « Inclus » : authentification Clerk, application fermée | Remplacé | Google, accès fermé pour le personnel, ouvert pour les participants |
| Section 2.4 « Exclus » : portail d'inscription public | Entre dans le périmètre | Déplacer vers « Inclus » |
| Section 2.4 « Exclus » : QR Code | Les certificats avec QR code restent dans la version actuelle | À confirmer (section 11), puis retirer des exclusions |
| BF-01, BNF-04 : Clerk JWT | Remplacé | Google + jeton de session TIP |
| BF-30, section 6.4.2 : édition ONLYOFFICE | Retirée | Reformuler : correction par téléchargement/téléversement |
| Section 7.1 : « proxy Clerk » sur Nginx | Supprimé | Retirer de la description et du schéma |
| Section 7.2 : lignes « Sécurité Clerk » et « Édition documents » | Obsolètes | Mettre à jour la matrice |
| Section 9.2 : Clerk dans les logiciels | Obsolète | Remplacer par Google Identity Services |
| Section 6.7 : droits d'accès | Pas de rôle participant | Ajouter la colonne Participant |
| Annexes : ADR Clerk | Remplacé | Ajouter le nouvel ADR, marquer l'ADR 010 comme remplacé |
| [CAHIER_D_ANALYSE.md](CAHIER_D_ANALYSE.md), séquences 5.1 « Authentification » et 5.5 « Inviter un utilisateur » | Décrivent Clerk | Refaire les deux diagrammes (`docs/diagrams/analyse/`) |
| [CAHIER_DE_CONCEPTION.md](CAHIER_DE_CONCEPTION.md), diagrammes de composants et de déploiement | Contiennent Clerk | Mettre à jour `components.puml` et `deployment.puml` |
| `docs/decisions/004-firebase-auth.md` | Ancienne décision encore présente | Vérifier qu'elle est marquée comme abandonnée |

---

## 10. Nouveaux besoins fonctionnels

Suite de la numérotation BF-01 à BF-30 du cahier des charges.

| ID | Besoin | Priorité |
|---|---|---|
| BF-31 | Connexion avec un compte Google | Critique |
| BF-32 | Invitation du personnel par e-mail envoyé par TIP (jeton à usage unique, renvoi, révocation) | Critique |
| BF-33 | Gestion de jours d'activité par événement | Élevée |
| BF-34 | Liste des participants et des enseignants par cours et par jour d'activité | Élevée |
| BF-35 | Attribution des présentations aux intervenants et génération du programme | Élevée |
| BF-36 | Inscription autonome d'un participant | Critique |
| BF-37 | Espace participant : badge, support numérique, programme | Élevée |
| BF-38 | Solution alternative d'édition en ligne des documents | Élevée |
| BF-39 | Indication gratuit ou payant par cours | Moyenne (évolution) |
| BF-40 | Paiement des cours payants | Moyenne (évolution) |
| BF-41 | Téléchargement répété du certificat après paiement, avec authentification | Moyenne (évolution) |

| ID | Exigence non fonctionnelle | Critère |
|---|---|---|
| BNF-13 | Sécurité de l'inscription publique | Limitation du nombre de requêtes, validation de l'e-mail Google |
| BNF-14 | Protection des données des participants | Un participant ne voit que ses propres données |
| BNF-15 | Chargement de l'éditeur de documents | Éditeur utilisable sur le serveur de production (2 vCPU, 4 Go) |

---

## 11. Points à confirmer

1. **Participants sans compte Google.** Avec « Google normal », un participant sans compte Google ne peut pas s'inscrire ni être invité. Est-ce acceptable pour le public visé ? Sinon, prévoir une connexion par lien envoyé par e-mail pour les participants.
2. ~~**Certificats et QR code.**~~ Tranché : QR code et code unique livrés (`docgen.issued_certificates`, vérification publique `/verify/:code`) ; seul le paiement reste en évolution.
3. **Google Workspace ou Gmail personnel.** Les invitations et notifications partent-elles d'un compte Google Workspace de l'organisation ? Cela détermine le choix entre SMTP et API Gmail, et les quotas d'envoi.
4. ~~**GuideHub.**~~ Sans objet : GuideHub n'est plus intégré à TIP.
5. **Comptes existants.** Tous les utilisateurs actuels ont-ils un compte Google correspondant à l'e-mail enregistré dans TIP ?
6. **Fournisseur de paiement.** À choisir selon les pays des participants (Cameroun et pays partenaires), les moyens de paiement locaux et les frais.

---

## 12. État d'avancement (décembre 2026)

Relevé établi dans le code (`services/*/app/api/v1`, migrations 020 à 030, `frontend/src/App.tsx`).

| Domaine | Livré | Référence |
|---|---|---|
| Interface | Design AdminLTE 3.2, mode sombre, plein écran, loader de démarrage, pages d'erreur AdminLTE, SweetAlert2 | [ADR-014](decisions/014-adminlte-frontend-et-retraits.md) |
| Authentification | Identifiant + mot de passe, « rester connecté » (`SESSION_REMEMBER_DAYS`), mot de passe oublié, Google Identity, photo Google, admin par défaut (`BOOTSTRAP_ADMIN_PASSWORD`) | [ADR-011](decisions/011-google-auth-session-jwt.md), migrations 020, 021 |
| Participants | Inscription publique, badges sans QR (numéro lisible), présence par jour (saisie du numéro, recherche du nom), import CSV/Excel, anti-doublons e-mail/téléphone, export, parcours, statistiques année/pays (carte par villes), **menu Participants > Statistiques** (`/participants/statistiques`, tableau de bord type Power BI : filtres croisés année/pays/ville/activité/événement/rôle/genre/spécialité/présence, cross-filtering au clic, carte, entonnoir inscrits/présents/certifiés, tableau et export CSV/Excel ; API `GET /api/v1/participants/analytics[/options|/list|/export]`, support/admin), assistant (PDF/CSV) | [ADR-015](decisions/015-participants-badges-certificats-qr.md), migrations 015, 017, 023, 024, 029 ; **badge redessiné « style salon » (fond beige à formes abstraites, titre lisible, dates, nom en grand, bandeau coloré selon le rôle, sans QR code ni photo) ; badges Word « 1 badge par page » à la taille nette (CR80 / grand) ou planche A4** (`badges.docx?layout=card\|sheet&size=cr80\|large`), **impression PDF de `/mon-badge/:code` à la taille du badge**, **envoi des badges par e-mail** (fiche participant et envoi groupé, audit, `badge_sent_at`) |
| Certificats | QR + code unique, vérification publique et manuelle, liste sur la fiche participant | migration 022 |
| Événements | Vue calendrier/tableau, progression, Kanban (`events.event_tasks` : responsable choisi parmi les utilisateurs avec recherche + avatar, priorité Basse/Normale/Haute/Urgente avec cartes colorées, filtres par responsable et priorité), carte « Inscription en ligne » refondue et affiche d'inscription imprimable (aperçu + impression, sans tarif), programme et présentations par jour (`events.event_presentations`), programme `.docx` joint au paquet | migrations 025, 026, 028 |
| Éditeur de documents | Édition en place façon Word : les paragraphes du rendu `docx-preview` (corps, tableaux, en-têtes/pieds) sont alignés sur les blocs de l'API `text-blocks` (LCS sur texte normalisé, `features/documents/alignBlocks.ts`), `contenteditable` en texte brut, surlignage des paragraphes modifiés, synchronisation page ↔ panneau « Contenu modifiable ». Barre d'outils : zoom −/+/%, « Ajuster à la largeur » (défaut), « Page entière », indicateur « Page x / n », plein écran (Échap, panneau repliable). Les blocs non repérés (zones flottantes des certificats) restent modifiables via le panneau ; seul le texte est envoyé, la mise en forme est préservée côté serveur. **Aperçu fidèle (PDF)** : `docx-preview` rendant mal les zones de texte flottantes des certificats, un sélecteur de vue propose « Aperçu fidèle (PDF) » (défaut pour les certificats ou si `docx-preview` échoue) et « Édition directe ». Le `.docx` enregistré est converti par LibreOffice headless côté docgen (`POST /api/v1/preview/pdf`, 15 Mo max, 60 s, 2 conversions simultanées, cache LRU par sha256) et affiché dans le lecteur PDF du navigateur ; l'aperçu se met à jour après « Enregistrer » ou « Actualiser l'aperçu » ; repli automatique sur l'édition directe si le service renvoie 503/504. | `pages/DocumentEditorPage.tsx`, `features/documents/inlineDocEditing.ts`, `npm run test:align` |
| Catalogue | Vrais paquets de `Packages/` via `scripts/import_packages.py` | |
| Genre et couleurs des statistiques | Colonne `events.participants.gender` (`F`/`M`/`X`, nullable ; migration 030), champ « Genre » facultatif (saisie, édition, inscription publique), import CSV/Excel (colonnes Genre/Sexe/Gender/Civilité : M., Mme, Mlle, Mr, Homme, Femme, Dr ignoré), export, fiche participant ; analytique : colonne `gender` en priorité puis `registration_meta`, cartes Femmes/Hommes/% femmes, donut genre et barres genre × rôle, filtre genre (`GET /participants/analytics` : `women`, `men`, `women_rate`, `gender_by_role`). Cartes de statistiques recolorées en couleurs pleines AdminLTE à sens fixe (bleu info = totaux, vert = présents, jaune = en attente, rouge = absents/alertes, violet/orange/teal/rose = autres, marine et vert AO = accents ; classes `tip-bg-*`, `lib/statColors.ts`), même palette dans les graphiques apexcharts | migration 030 ; `scripts/seed_gender.py` |
| Démo | `scripts/seed_demo.py` (`--purge`, genre généré à partir du prénom), `scripts/seed_gender.py` (`--apply`/`--verify`, idempotent) | |
| Exploitation | `docker-compose.lite.yml`, variables `.env` nettoyées ; Clerk, OnlyOffice, GuideHub, Prometheus/Grafana retirés | |

Restent à faire : espace participant, paiements (BF-39 à BF-41), alternative d'édition en ligne (Collabora), synchronisation de `database/schema.sql` avec toutes les migrations (le CHECK de `identity.utilisateurs.role` et les colonnes de workflow de `docgen.generation_jobs` y sont en retard).
