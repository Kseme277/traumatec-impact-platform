# ADR-014: Design AdminLTE 3.2 et retraits (OnlyOffice, monitoring, GuideHub)

## Status

Accepted

## Date

2026-12

## Context

Le frontend reposait sur le gabarit TailAdmin (Tailwind 4). L'équipe a retenu le design **AdminLTE 3.2**, plus proche des attentes des utilisateurs métier. En parallèle, plusieurs briques lourdes ou inutilisées alourdissaient la plateforme (démarrage de 3-4 Go, chargement lent de l'éditeur en ligne).

## Decision

- Frontend React 19 en design **AdminLTE 3.2** (CSS servi depuis `frontend/public/adminlte/`, surcharges dans `components/adminlte/tipExtras.css`) : mode sombre, plein écran, loader de démarrage, pages d'erreur au format AdminLTE, SweetAlert2 pour confirmations et notifications.
- **Retirés** : Clerk (ADR-011), intégration GuideHub, monitoring Prometheus / Grafana / cAdvisor, pages Référentiels (responsables nationaux, enseignants) et Stockage.
- Démarrage léger `docker-compose.lite.yml` (postgres, redis, minio, identity, events, catalog, docgen, docgen-worker ; frontend hors Docker).
- Variables d'environnement nettoyées (`.env.example`).

## Conséquences

- Moins de services à héberger et à maintenir ; démarrage local d'environ 300 Mo.
- Édition en ligne des documents : ONLYOFFICE (rétabli, voir la mise à jour ci-dessous).
- Le catalogue des types de paquet reste administrable (`/admin/referentiels/types-paquets`).

> **Mise à jour** : OnlyOffice a été **rétabli** comme éditeur en ligne (paquets, certificats en lecture, modèles). Le frontend ne contient plus d'édition « par blocs » ni d'aperçu PDF : une seule page, `DocumentEditorPage`, monte l'éditeur ONLYOFFICE. Démarrage : `docker compose pull onlyoffice && docker compose up -d onlyoffice` (image ~3 Go ; non requise pour le mode léger).
