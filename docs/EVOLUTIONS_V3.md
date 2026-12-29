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

---

## 1. Résumé des changements

| Domaine | Avant (v2) | Après (v3) |
|---|---|---|
| Authentification | Clerk (JWT/JWKS), application fermée | Connexion Google (OpenID Connect) |
| Invitations | Clerk envoie l'invitation, copie SMTP en secours | E-mail envoyé par TIP via Google (SMTP ou API Gmail) |
| Cours et séminaires | Génération du paquet par événement | Listes participants/enseignants par jour d'activité, programme par intervenant |
| Inscriptions | Pas de portail public, participants importés par Excel | Inscription autonome, badge, support numérique et programme accessibles |
| Édition en ligne | ONLYOFFICE uniquement, problèmes de chargement | Cause à diagnostiquer, solution de remplacement à prévoir |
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

- **Pont GuideHub.** Le SSO satellite vers GuideHub repose aujourd'hui sur le domaine Clerk (`VITE_CLERK_DOMAIN`). Le ticket opaque à usage unique (Redis) peut rester, mais GuideHub utilise aussi Clerk et doit migrer vers Google ou accepter le jeton de session TIP.
- **Mots de passe.** Il n'y a plus de mot de passe. Les pages `ResetPassword`, `ProfilMotDePassePage` et `ModifMotDePasse` disparaissent.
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

- Résoudre les problèmes de chargement d'OnlyOffice.
- Prévoir une solution alternative pour éditer les documents en ligne.

### 6.1 Diagnostic d'abord

Les derniers commits portent déjà sur le sujet (URL publique via Nginx, cache des fichiers statiques de l'éditeur). Avant de remplacer OnlyOffice, identifier la cause : poids du Document Server (environ 4,5 Go d'image), mémoire insuffisante sur le serveur (2 vCPU et 4 Go sur l'instance de production), réseau, ou configuration du proxy. Si la cause est la machine ou le réseau, un autre éditeur hébergé sur ce même serveur aura les mêmes lenteurs.

### 6.2 Pistes d'alternative

À vérifier avant choix, notamment les licences et les tarifs.

| Piste | Avantages | Limites |
|---|---|---|
| Collabora Online | Hébergeable sur le serveur, gère Word, Excel et PowerPoint, protocole WOPI | Édition côté serveur : machine et connexion suffisantes nécessaires |
| Microsoft 365 ou Google Docs | Pas de serveur d'édition à gérer | Fichiers sur un service externe, compte utilisateur généralement requis |
| Éditeur intégré (TipTap, CKEditor) | Léger | Texte uniquement, fidélité Office faible |

Collabora Online est la première piste à tester. Le composant `OnlyOfficeEditor.tsx` doit être placé derrière une interface commune pour pouvoir changer d'éditeur sans toucher aux pages qui l'utilisent.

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
| F-02 | Les pages de démonstration TailAdmin sont encore routées derrière l'authentification : `/blank`, `/form-elements`, `/basic-tables`, `/alerts`, `/avatars`, `/badge`, `/buttons`, `/images`, `/videos`, `/line-chart`, `/bar-chart`, `/calendar` | Supprimer les routes et les pages `UiElements`, `Forms`, `Tables`, `Charts`, `Blank` |
| F-03 | Doublons de routes : `/profile` et `/profil`, redirections `/signin`, `/connexion`, `/signup` vers `/` | Garder une seule route par page |
| F-04 | `/admin` redirige vers GuideHub alors que `/admin/*` est l'espace d'administration TIP | Renommer la redirection GuideHub (par exemple `/guides/admin`) |
| F-05 | Les dossiers `features/generations` et `features/landing` sont vides | Supprimer ou utiliser (`landing` pour le portail public) |
| F-06 | Le dossier `pages/` mélange pages métier et gabarit TailAdmin | Ranger par fonctionnalité, comme `features/` |
| F-07 | `STRUCTURE.md` est périmé : il cite Firebase et des routes `/admin/templates`, `/events/:id` qui n'existent plus | Réécrire à partir de l'arborescence réelle |
| F-08 | Aucune route publique ni espace participant | Ajouter les routes de la section 8.2 |
| F-09 | Le découpage manuel des paquets JavaScript a déjà causé un écran blanc (commit `60e5a25`) | Ne pas le réintroduire sans test de démarrage |
| F-10 | Le chargement d'OnlyOffice est un point de lenteur connu | Voir section 6 ; charger l'éditeur à la demande uniquement |

### 8.2 Routes cibles

| Zone | Routes | Accès |
|---|---|---|
| Publique | `/` (connexion), `/cours`, `/cours/:id`, `/inscription/:id`, `/accept-invitation` | Tous |
| Participant | `/mon-espace`, `/mon-espace/badge`, `/mon-espace/programme`, `/mon-espace/supports`, `/mon-espace/certificats` | Participant connecté |
| Personnel | `/dashboard`, `/evenements/*`, `/certificats`, `/documents/*`, `/workflow/*`, `/notifications`, `/profil`, `/utilisateurs` | Selon rôle (inchangé) |
| Administration | `/admin/utilisateurs`, `/admin/referentiels`, `/admin/audit`, `/admin/stockage`, `/admin/guidehub` | Administrateur |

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
| BF-30, section 6.4.2 : édition ONLYOFFICE | Problèmes de chargement, alternative prévue | Reformuler en « éditeur en ligne » |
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
2. **Certificats et QR code.** La génération et la vérification par QR code restent-elles dans la version actuelle, et seul ce qui dépend du paiement passe-t-il dans l'évolution ? Le cahier des charges v2 exclut le QR code.
3. **Google Workspace ou Gmail personnel.** Les invitations et notifications partent-elles d'un compte Google Workspace de l'organisation ? Cela détermine le choix entre SMTP et API Gmail, et les quotas d'envoi.
4. **GuideHub.** Migre-t-il aussi vers Google, ou accepte-t-il le jeton de session TIP ?
5. **Comptes existants.** Tous les utilisateurs actuels ont-ils un compte Google correspondant à l'e-mail enregistré dans TIP ?
6. **Fournisseur de paiement.** À choisir selon les pays des participants (Cameroun et pays partenaires), les moyens de paiement locaux et les frais.
