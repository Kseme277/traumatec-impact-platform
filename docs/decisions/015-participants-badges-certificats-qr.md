# ADR-015: Module participants, badges QR, présence et certificats vérifiables

## Status

Accepted

## Date

2026-12

## Context

Les participants n'étaient qu'une liste importée pour les certificats. Le besoin métier couvre désormais inscription, accueil, émargement par jour, suivi du parcours et preuve d'authenticité des certificats.

## Decision

- **Inscription publique** par lien d'événement (`/inscription/:eventId`, `POST /api/v1/public/...`) lorsque `registration_open` ; anti-doublons par e-mail et téléphone normalisés (index uniques par événement).
- **Badge QR** : `events.participants.badge_code` unique ; image `badge.png` ; page `/evenements/:id/badges`. (mise à jour décembre 2026 : le badge n'affiche plus de QR code, seulement le numéro du badge ; la présence se pointe par saisie du numéro ou par nom, la caméra reste pour d'anciens badges)
- **Présence par jour** : table `events.attendance` (unique `participant_id, day`), méthodes `scan | manual | auto`.
- **Import CSV/Excel**, export, parcours `/participants/:id`, statistiques par année et pays (carte par villes), assistant en langage naturel (export PDF/CSV).
- **Événement** : Kanban `events.event_tasks` ; programme `events.event_presentations` (jour, ordre, intervenant = participant) ; le service docgen produit un programme `.docx` joint au paquet.
- **Certificats** : `docgen.issued_certificates` (code unique + QR, révocable) ; vérification publique `GET /api/v1/certificates/verify/{code}` (`/verify/:code`, saisie manuelle `/verify`).
- Données de démonstration : `scripts/seed_demo.py` (`--purge`) ; vrais paquets via `scripts/import_packages.py`.

## Conséquences

- Les routes publiques (inscription, vérification) ne requièrent pas de jeton ; elles sont limitées au strict nécessaire.
- Migrations 023 à 026 à appliquer (`scripts/apply_all_migrations.sh`).
