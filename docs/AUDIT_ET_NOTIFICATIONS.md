# Journal d'audit et notifications : ce qui est tracé

Deux mécanismes complémentaires, tous deux dans la base commune (schéma `identity`) :

- **Audit** (`identity.audit_logs`, page *Administration → Audit*) : qui a fait quoi, quand, sur quoi. Écrit par `record_audit_event`
  (`tip_common.audit`). Les libellés lisibles sont dans `frontend/src/i18n/translations.ts` (`audit.actions.*`, clé = action avec `.` → `_`).
- **Notifications** (`identity.notifications`, cloche + page *Notifications* + notification du système) : prévient les bonnes personnes.
  `create_notification`, `notify_users_with_role` et `notify_grouped` (regroupe les actions répétées : « 12 présents pointés ») dans
  `tip_common.notifications`.

## Cloche et badge

- Le badge de la cloche = nombre de notifications **non lues** (actualisé toutes les 10 s) ; le titre de l'onglet devient `(n) …`.
- Ouvrir ou fermer la cloche ne marque rien comme lu : clic sur une notification (la marque lue et ouvre sa page) ou « Tout marquer lu ».
- Notification du système (bureau / téléphone) : bouton dans la cloche, voir `GUIDE_BADGES_ET_PRESENCE.md`.

## Actions tracées dans l'audit

| Domaine | Actions (`action`) |
|---|---|
| Connexion | `auth.login_password`, `auth.login_failed` (identifiant + IP, jamais le mot de passe), `auth.login_blocked`, `auth.accept_invitation`, `auth.change_password`, `auth.reset_password` |
| Utilisateurs | `user.create`, `user.delete`, `user.toggle_status`, `user.update_roles`, `user.resend_invitation`, `profile.update` |
| Événements | `event.create`, `event.update`, `event.delete`, `event.close`, `event.registration`, `event.import_start`, `event.import_complete`, `teacher.*`, `national_contact.*` |
| Programme | `programme.create`, `programme.update`, `programme.delete`, `programme.reorder` |
| Participants | `participant.create`, `.update`, `.import`, `.import_block`, `.payment_update`, `.badge_send`, `.badge_send_bulk`, `.self_registered` (inscription en ligne), `.export` (export de données personnelles) |
| Présence | `attendance.check_in` (agent, participant, jour, méthode scan / manuel) |
| Certificats | `certificate.generate` |
| Paquets | `package.generate`, puis chaque étape du circuit : `workflow.submit`, `workflow.assign_reviewer`, `workflow.approved` / `workflow.rejected` (fichier), `workflow.complete`, `workflow.procedure_rejected`, `workflow.validator_approve`, `workflow.validator_rejected`, `workflow.delivery_sent` |
| Catalogue | `catalog.template_deactivate`, `.template_text_edit`, `.template_restore`, `.bundle_activate`, `.bundle_delete`, `.package_type_create/update/delete`, `.category_create/delete` |
| Audit | `audit.config_update` |

Les étapes du circuit passent toutes par `_append_step` (`package_workflow.py`) : en ajouter une la trace automatiquement.

## Notifications émises

| Type | Quand | Destinataires |
|---|---|---|
| `attendance.checkin` | participant pointé présent (regroupé 10 min) | administrateurs, responsable de l'événement, agent |
| `registration.new` | inscription en ligne (regroupée) | administrateurs, responsable de l'événement |
| `security.login_failed` | échec de connexion sur un compte existant (regroupé 30 min) | administrateurs |
| `workflow.*` | assignation, contrôle terminé, rejet, approbation | contrôleur, validateur ou demandeur selon l'étape |
| `event.ready_for_generation` | événement complet | administrateurs |
| autres `workflow.*` / génération | fin ou échec de génération | demandeur |

## Pas encore tracé (à décider)

Tâches Kanban d'un événement, photos de participants, réglages de nettoyage du stockage (`storage_gc`), téléversements de fichiers d'un
paquet en cours de revue, exports d'audit. Ajouter `record_audit_event` dans la route concernée suffit.

## Intégrations (Moodle, SurveyMonkey)

Actions d'audit : `integration.test`, `integration.link`, `integration.unlink`, `integration.invite`, `integration.participation`.
Tables : `events.event_integrations` (lien d'un cours / d'une enquête par événement) et `events.activity_participation` (statut invité / commencé / terminé
et note, par participant et par outil). API : `/api/v1/integrations/providers` (administrateur pour le test) et `/api/v1/events/{id}/integrations…`
(support dans son périmètre). Interfaces : Administration → Intégrations, onglet « Activités en ligne » de la fiche événement.
La synchronisation automatique avec les API Moodle et SurveyMonkey reste à brancher ; le suivi manuel et les métriques fonctionnent déjà.

### Clés d'API et entrée externe

Table `events.api_keys` (nom, préfixe `tip_live_`, 4 derniers caractères, **empreinte SHA-256**, permissions, état, dernière utilisation) ; la clé complète n'est montrée qu'à la
création ou à la régénération. Gestion : `/api/v1/api-keys` (administrateur). Appel entrant : `POST /api/v1/integrations/inbound/participation` avec l'en-tête `X-API-Key`
(permission `participation:write`, 120 appels/min), qui retrouve le participant par e-mail dans l'événement et met à jour son statut. Actions d'audit :
`api_key.create|regenerate|enable|disable|delete`, `integration.toggle`, `integration.participation` (avec le nom de la clé).

### Identifiants d'intégration saisis dans l'interface

`PUT /api/v1/integrations/providers/{id}/credentials` (administrateur) enregistre les valeurs **chiffrées** (Fernet, clé dérivée par HKDF-SHA256 de `INTEGRATIONS_ENCRYPTION_KEY`
ou, à défaut, `SESSION_JWT_SECRET` : `tip_common/secret_store.py`) dans `events.integration_credentials`. Elles ne sont jamais renvoyées (seuls les 4 derniers caractères).
Une valeur saisie prime sur la variable d'environnement correspondante ; `DELETE …/credentials/{nom}` l'efface. `MOODLE_URL` doit être en http(s) et ne peut pas viser les
adresses de métadonnées cloud (169.254.x.x). Audit : `integration.credentials`, `integration.credentials_clear` (noms des variables uniquement, jamais les valeurs).
Si le secret serveur change, les valeurs chiffrées deviennent illisibles (badge « Illisible : ressaisir »).

### Sessions

`auth.logout` : déconnexion côté serveur (`POST /api/auth/logout`), qui révoque les jetons déjà émis sur tous les appareils (`sessions_valid_after`). Le changement et la
réinitialisation du mot de passe révoquent aussi les autres sessions. Voir [SECURITE.md](SECURITE.md).
