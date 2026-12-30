# Refactor RBAC & Workflow Paquets — Traumatec Impact Platform

> Document de référence pour ne pas perdre le fil du refactor.  
> Dernière mise à jour : juin 2026.

## Vision métier

Quatre rôles principaux (un utilisateur peut en cumuler plusieurs) :

| Rôle | Code | Connexion TIP | Rôle métier |
|------|------|---------------|-------------|
| **Administrateur** | `administrateur` | Oui | Templates, utilisateurs, audit, tout le reste |
| **Support administratif** | `support_administratif` | Oui | Prépare événements, génère paquets, soumet au contrôle |
| **Contrôle procédure** | `controle_procedure` | Oui | Vérifie chaque fichier du paquet, assigne, valide/rejette |
| **Validateur** | `validateur` | Oui | Validation finale, mailto responsable national |
| **Responsable national** | — | **Non** (acteur externe) | Destinataire email + contact sur l'événement |

### Workflow paquet

```
[généré] → (support soumet) → [submitted]
    → (notif contrôle) → assignation reviewer → [under_procedure_review]
    → revue fichier par fichier → complete OU reject → [procedure_approved | procedure_rejected]
    → (notif validateur) → [under_final_validation]
    → approve OU reject → [approved | validator_rejected]
    → (validateur) mailto responsable national avec lien paquet
```

Chaque transition enregistre : **date/heure**, **acteur** (nom), **commentaire** si rejet.

---

## Checklist implémentation

### Phase 1 — RBAC & workflow (fait)

- [x] Table `identity.user_roles` + multi-rôles (jeton de session TIP) / `hasRole()`
- [x] Tables `package_workflow_steps`, `package_file_reviews`
- [x] API workflow : submit, assign-reviewer, review file, complete/reject procedure, validateur approve/reject
- [x] Notifications in-app (`identity.notifications`)
- [x] Pages `/workflow/controle`, `/workflow/validation`
- [x] Bouton « Soumettre » sur génération
- [x] Dashboards par rôle
- [x] Templates réservés admin
- [x] Liste users lecture seule pour support
- [x] Endpoint `delivery-mailto` pour validateur → responsable national
- [x] Proxy Vite `/api/v1/workflow`, `/api/v1/notifications`
- [x] Sidebar filtrée par rôle (`navByRole.ts`, `buildNavItems.tsx`)
- [x] Routes protégées par rôle (`App.tsx`, `ProtectedRoute`)
- [x] Route `/participants/statistiques` (support + admin, `ROUTE_ROLE_ACCESS`) et API `GET /api/v1/participants/analytics[/options|/list|/export]` (`require_support_or_admin`)

### Phase 2 — Événements enrichis (en cours)

- [x] Colonnes DB : `national_responsible_*`, `organizer_responsible_user_id`
- [x] Tables `events.teachers`, `events.event_teachers`
- [x] API `GET/POST/PATCH /api/v1/teachers`
- [x] Règles `event_rules.py` (champs import verrouillés, dates)
- [x] Formulaire : type événement (select), géo cascade pays→région→ville
- [x] Formulaire : responsable organisation (select users support)
- [x] Formulaire : enseignants (multi-select)
  [ ] **Référentiel responsables nationaux** (select, pas texte libre) — API + backfill import
- [ ] UI admin : gérer enseignants + contacts nationaux
- [ ] i18n FR/EN des nouveaux libellés formulaire
- [ ] Sync `database/schema.sql` avec migrations 018+

### Phase 3 — Contrôle & validateur (à faire)

- [ ] Téléchargement par fichier du paquet (workflow)
- [ ] Lien téléchargement paquet dans mailto validateur
- [ ] i18n statuts workflow (`workflow.status.*`)

### Phase 4 — Qualité & déploiement

- [ ] Tests e2e workflow par rôle
- [ ] Redémarrage Docker après changement deps frontend (`country-state-city`)
- [ ] Vérifier utilisateurs legacy `preparateur` → `support_administratif`

---

## Menu sidebar par rôle

| Entrée | Admin | Support | Contrôle | Validateur |
|--------|:-----:|:-------:|:--------:|:----------:|
| Dashboard | ✓ | ✓ | ✓ | ✓ |
| Événements | ✓ | ✓ | — | — |
| Certificats | ✓ | ✓ | — | — |
| ML Predictions | ✓ | — | — | — |
| Notifications | ✓ | ✓ | ✓ | ✓ |
| Templates | ✓ | — | — | — |
| Génération | ✓ | ✓ | — | — |
| Contrôle procédure | ✓ | — | ✓ | — |
| Validation finale | ✓ | — | — | ✓ |
| Utilisateurs (lecture seule) | — | ✓ | — | — |
| Administration | ✓ | — | — | — |
| Profil | ✓ | ✓ | ✓ | ✓ |

---

## Champs événement — qui modifie quoi

### Lecture seule pour support (import Excel)

`project_number`, `event_type`, `country`, `region`, `city`, `start_date`, `end_date`, `project_status`, `responsible_person` (import)

### Éditable par support

- Titre, thème TIP, statut TIP
- **Responsable national** (select référentiel → nom, email, tel)
- **Responsable organisation** (select utilisateur support)
- **Enseignants** (multi-select référentiel)
- Verrouillage si paquet en workflow (`submitted` → `approved`)

### Admin

Tous les champs.

---

## Fichiers clés

| Domaine | Fichiers |
|---------|----------|
| Rôles | `packages/tip-common/tip_common/roles.py`, `security.py` |
| Workflow API | `services/docgen/app/api/v1/workflow.py`, `package_workflow.py` |
| Notifications | `services/identity/app/api/v1/notifications.py` |
| Événements | `services/events/app/api/v1/events.py`, `event_rules.py` |
| Formulaire | `frontend/src/features/events/EvenementForm.tsx` |
| Navigation | `frontend/src/config/navByRole.ts`, `layout/buildNavItems.tsx` |
| Migration SQL | `database/migrations/018_rbac_workflow.sql` |

---

## Dépannage

### Formulaire ancien (champs texte, pas de selects)

Le code source est à jour ; si l'UI affiche l'ancien formulaire :

1. Erreur Vite `country-state-city` → recréer le conteneur frontend :
   ```bash
   docker compose stop frontend
   docker compose rm -f frontend
   docker compose up -d --build frontend
   ```
2. Ou hors Docker : `cd frontend && npm ci && npm run dev`

### `JSON.parse` sur `/api/v1/workflow` ou `/notifications`

Vite doit proxy vers les bons ports (8004 docgen, 8001 identity). Redémarrer `npm run dev` après modification de `vite.config.ts`.

### Utilisateur contrôle qui voit encore Événements

Vérifier les rôles cumulés sur le compte (`identity.user_roles`). La sidebar affiche l'**union** des menus de tous les rôles assignés.

---

## Prochaines priorités recommandées

1. Référentiel responsables nationaux + select dans le formulaire
2. Téléchargement par fichier dans les pages workflow
3. UI admin référentiels (enseignants, contacts nationaux)
4. Tests manuels avec 4 comptes de test (un par rôle)

## Navigation des files (décembre 2026)

Chaque file a ses sous-menus ; une page n'affiche qu'une seule liste (tri, filtres, pagination de 10) :

| Menu | Sous-menu | Route | `queue_scope` API |
|---|---|---|---|
| Contrôleur de procédure | À contrôler | `/workflow/controle` | `pending` |
| | Historique | `/workflow/controle/historique` | `history` |
| Validation finale | En attente de validation | `/workflow/validation` | `pending` |
| | Prêts pour livraison | `/workflow/validation/livraison` | `delivery` |
| | Historique | `/workflow/validation/historique` | `history` (paquets `approved` et `validator_rejected`) |

Les routes statiques passent avant `/:jobId` (React Router). Le bloc d'étapes en haut des pages a été retiré pour alléger l'affichage.

## Périmètre du support administratif (décembre 2026)

Le support ne voit et ne modifie que les événements dont il est **responsable organisation** (`events.organizer_responsible_user_id`) ; un événement
qu'il crée lui est attribué automatiquement. Le périmètre est appliqué côté serveur, pas seulement dans l'interface :

| Où | Mécanisme |
|---|---|
| Événements, tâches, programme, génération et workflow des paquets | `tip_common.event_scope` (`assert_event_access`, `scopes_events_to_organizer`) |
| Participants, badges, présence, statistiques, import / export d'un événement | `events/app/api/scope_guard.py` : garde posé sur les routeurs `participants` et `event_participants` (lit `event_id` / `participant_id` du chemin, 403 sinon) |
| Recherche globale de participants et analyses | filtre `organizer_responsible_user_id` (recherche ; `_ALL_ROWS` des analyses via `_SCOPE`) |
| Certificats d'un événement ou d'une génération | `docgen/app/api/scope_guard.py` sur les routes `/events/{id}/…` et `/generations/{id}/…` |

Vérification rapide (comptes de `COMPTES_TEST.md`) : `demo.support1` voit 80 participants (3 événements), `demo.support2` 41, `demo.admin` 341 ;
l'accès direct à l'événement d'un autre (`…/attendance/roster`, `/certificates/events/{id}/issued`) renvoie 403.

## Périmètre du contrôleur et du validateur (décembre 2026)

- **Contrôleur de procédure** : files « À contrôler » et « Historique » limitées aux paquets dont il est le contrôleur assigné (`assigned_reviewer_id`).
- **Validateur** : files en attente, prêts pour livraison et historique limitées aux paquets qui lui sont assignés ou non assignés (`assigned_validator_id`).
- **Administrateur** : tout. **Support** : ses événements.
- L'ouverture directe d'un paquet (`GET /api/v1/generations/{id}/workflow`, fichiers) applique la même règle : 403 « Ce paquet ne vous est pas assigné. »
  (`assert_job_role_scope` dans `package_workflow.py`).
- Vérifié avec les comptes de test : `demo.controle1` voit 1 paquet à contrôler et 2 en historique (l'administrateur 4 et 3) ; il reçoit 403 sur le paquet
  de `demo.controle2` ; `demo.validateur2` reçoit 403 sur un paquet assigné à `demo.validateur1`.
