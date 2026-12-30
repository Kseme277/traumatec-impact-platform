# ADR-016: Durcissement HTTP — IP client, limitation de débit, en-têtes, secret de session

## Status

Accepted

## Date

2026-12

## Context

Revue de sécurité des routes publiques (badge numérique, vérification de certificat, page d'événement, inscription) et du scan de QR :

- les limites de débit existantes lisaient `X-Forwarded-For` (premier élément, fourni par le client : contournable) ou `request.client.host`
  (l'adresse d'nginx : tous les utilisateurs partagent le même quota) ;
- les routes `badges/{code}*` et `certificates/verify/{code}` n'avaient aucune limite : le code, secret porteur, pouvait être deviné sans frein ;
- nginx envoyait `Permissions-Policy: camera=()`, ce qui bloquait la caméra donc le scan de QR ;
- un `SESSION_JWT_SECRET` faible était accepté.

## Decision

- `tip_common/http_security.py` :
  - `client_ip(request)` lit `X-Real-IP` (posé par nginx depuis `$remote_addr`), jamais le premier `X-Forwarded-For` ;
  - `rate_limit(limit, window)` : dépendance FastAPI, fenêtre glissante par IP et par route, réponse 429 avec `Retry-After` ;
  - `SecurityHeadersMiddleware` (ajouté par `create_service_app`) : `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
    `Referrer-Policy`, `Cross-Origin-Resource-Policy`.
- Limites : badge public 30/min (PNG, PDF 20/min), vérification de certificat 30/min, événement public 60/min.
  Les limites de connexion, d'inscription et de recherche de certificats utilisent maintenant `client_ip`.
- nginx : `Permissions-Policy` avec `camera=(self)`.
- `BaseServiceSettings` refuse un `SESSION_JWT_SECRET` de moins de 32 caractères ou resté à `REMPLACEZ_…` (hors `DEBUG`).
- Codes : badge 10 caractères / 32 signes (≈ 50 bits), certificat 12 caractères (≈ 60 bits), tirés avec `secrets`. Aucun changement d'algorithme.

## Conséquences

- Les compteurs sont en mémoire par processus : remis à zéro au redémarrage, non partagés entre instances. Pour plusieurs instances,
  passer à Redis (déjà présent dans la pile).
- `X-Real-IP` doit être posé par nginx pour chaque `location` d'API ; sans reverse proxy, on retombe sur l'adresse de la connexion.
- Tests : `python scripts/test_security.py`.
- Non couvert par cette décision (à auditer) : droits par rôle route par route, téléversements de fichiers, requêtes SQL écrites à la main,
  téléchargement des paquets livrés, sauvegardes.

Voir aussi [AUDIT_ET_NOTIFICATIONS.md](../AUDIT_ET_NOTIFICATIONS.md) (journal d'audit élargi : échecs de connexion, exports, circuit des paquets, catalogue).
