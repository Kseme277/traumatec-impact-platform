# ADR-014: Design AdminLTE 3.2 et retraits (OnlyOffice, monitoring, GuideHub)

## Status

Accepted

## Date

2026-12

## Context

Le frontend reposait sur le gabarit TailAdmin (Tailwind 4). L'équipe a retenu le design **AdminLTE 3.2**, plus proche des attentes des utilisateurs métier. En parallèle, plusieurs briques lourdes ou inutilisées alourdissaient la plateforme (démarrage de 3-4 Go, chargement lent de l'éditeur en ligne).

## Decision

- Frontend React 19 en design **AdminLTE 3.2** (CSS servi depuis `frontend/public/adminlte/`, surcharges dans `components/adminlte/tipExtras.css`) : mode sombre, plein écran, loader de démarrage, pages d'erreur au format AdminLTE, SweetAlert2 pour confirmations et notifications.
- **Retirés** : Clerk (ADR-011), OnlyOffice (édition en ligne ; alternative à choisir, **Collabora** étant la piste principale ; en attendant, correction par téléchargement/téléversement), intégration GuideHub, monitoring Prometheus / Grafana / cAdvisor, pages Référentiels (responsables nationaux, enseignants) et Stockage.
- Démarrage léger `docker-compose.lite.yml` (postgres, redis, minio, identity, events, catalog, docgen, docgen-worker ; frontend hors Docker).
- Variables d'environnement nettoyées (`.env.example`).

## Conséquences

- Moins de services à héberger et à maintenir ; démarrage local d'environ 300 Mo.
- Plus d'édition en ligne des documents tant que Collabora n'est pas intégré.
- Le catalogue des types de paquet reste administrable (`/admin/referentiels/types-paquets`).
