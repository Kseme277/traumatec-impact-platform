# ADR-011: Connexion Google et jeton de session TIP

## Status

Accepted — supersedes [ADR-010](010-clerk-auth-closed-app.md) (Clerk)

## Date

2026-12

## Context

TIP reste une **application fermée** : seuls les utilisateurs créés au préalable par un administrateur peuvent se connecter. Clerk (ADR-010) fournissait identité, mots de passe, invitations et OAuth, au prix d'un service SaaS tiers, d'une configuration de dashboard, d'un proxy Nginx (`/__clerk`), d'un webhook (`/api/webhooks/clerk`) et d'une liaison de comptes complexe (e-mail « flou »). Le besoin réel se résume à : authentifier une personne par son compte Google et lui donner accès à TIP selon son rôle.

## Decision

Authentification par **Google Identity Services (OpenID Connect)**, avec un **jeton de session émis par TIP**.

Flux :
1. Le frontend affiche le bouton Google et récupère un `id_token`.
2. `POST /api/auth/google` (service identity) : vérification de la signature RS256 (`https://www.googleapis.com/oauth2/v3/certs`), de l'audience (`GOOGLE_CLIENT_ID`), de l'émetteur (`accounts.google.com`) et de `email_verified`.
3. Recherche de l'utilisateur créé par l'admin : par `google_sub`, sinon à la **première connexion par e-mail exact** (`identity.utilisateurs.google_sub` remplace `clerk_id` ; `avatar_url` = photo Google).
4. identity émet le jeton de session : JWT HS256, émetteur `tip-identity`, `sub` = id utilisateur, signé avec `SESSION_JWT_SECRET`, durée `SESSION_TTL_MINUTES` (défaut 720).
5. Les services events, catalog, docgen et analytics valident ce jeton via `SessionTokenVerifier` de `tip-common` (`create_session_token`, `SessionTokenError`) ; plus de JWKS. Le frontend conserve le jeton en `sessionStorage`.

Invitations : l'admin crée l'utilisateur ; TIP génère un jeton à usage unique (stocké haché SHA-256 : `invitation_token_hash`, `invitation_expires_at`, durée `INVITATION_TTL_HOURS`, défaut 168 h) et envoie un e-mail SMTP avec le lien `/accept-invitation?token=…` (sans SMTP, l'admin copie le lien). `GET /api/auth/invitation/{token}` valide le jeton ; `POST /api/auth/accept-invitation {token, credential}` lie le compte, l'e-mail Google devant être égal à l'e-mail invité. Un renvoi génère un nouveau jeton qui remplace l'ancien.

**Mise à jour :** la connexion par identifiant + mot de passe (hachage scrypt, « Rester connecté », réinitialisation par e-mail, limitation des tentatives) a été ajoutée en complément de Google. Pas d'inscription libre au compte. « Rester connecté » prolonge la session (`SESSION_REMEMBER_DAYS`, 30 j par défaut). Un administrateur par défaut est créé au premier démarrage avec `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`. La photo de profil Google alimente `avatar_url`.

## Conséquences

- Variables : `GOOGLE_CLIENT_ID` (+ `VITE_GOOGLE_CLIENT_ID` pour le frontend), `SESSION_JWT_SECRET` (requis), `SESSION_TTL_MINUTES`, `INVITATION_TTL_HOURS`, `SMTP_*`, `BOOTSTRAP_ADMIN_*`. Supprimées : `CLERK_*`, `VITE_CLERK_*`, `BOOTSTRAP_ADMIN_CLERK_ID`, `CLERK_WEBHOOK_SECRET`, `INVITATION_SMTP_FALLBACK`.
- Console Google Cloud : ID client OAuth « Application Web » avec origines JavaScript autorisées ; pas d'URI de redirection avec GIS.
- Nginx : `/api/auth/` routé vers identity ; CSP autorisant `accounts.google.com/gsi` ; proxy `/__clerk` et webhook Clerk supprimés.
- `SESSION_JWT_SECRET` est un secret partagé : sa rotation invalide toutes les sessions et il doit être identique dans tous les services.
- Le pont GuideHub (ticket Redis, handoff, proxy `/gh/`) a été supprimé : GuideHub est autonome et n'est plus intégré à TIP.

## Alternatives écartées

- **Clerk (ADR-010)** : dépendance SaaS, proxy et webhook à maintenir, liaison de comptes par e-mail approximatif, mots de passe et reset à gérer ; fonctionnalités largement inutiles pour une application fermée.
- **Vérification directe du JWKS Google dans chaque service** : multiplie la logique de validation (audience, émetteur, cache des clés), lie tous les services aux certificats Google et ne permet pas d'embarquer l'id utilisateur TIP ni une durée de session propre. Un jeton de session unique, validé localement avec un secret partagé, est plus simple.
