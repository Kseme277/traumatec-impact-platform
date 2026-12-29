# Frontend — structure TIP

SPA React 19 + TypeScript + Vite + design **AdminLTE 3.2** (CSS dans `public/adminlte/`, surcharges `components/adminlte/tipExtras.css`), organisée par fonctionnalités métier.
Le frontend parle uniquement à la **passerelle Nginx** (`/api/...`), jamais directement aux ports 8001–8005.

## Arborescence

```
src/
├── api/            # Appels HTTP par domaine (events, docgen, catalog, users, workflow…) ; client.ts = apiFetch
├── components/     # UI générique : auth, brand, charts, form, header, tables, ui, assistant, tutorial…
├── config/         # Navigation, rôles (navByRole), recherche, lien documentation (docs.ts), étapes du tutoriel
├── context/        # AuthContext (session Google/TIP), TipAuthContext (profil + rôles), Theme, Language, Sidebar
├── features/       # Logique métier par domaine
│   ├── auth/       # ProtectedRoute, UserDropdown, types (rôles, utilisateur, workflow)
│   ├── admin/      # Gestion des utilisateurs, catalogue des types de paquets, audit
│   ├── analytics/  # Prédictions / corrélations (admin)
│   ├── certificates/
│   ├── dashboard/  # Tableaux de bord par rôle
│   ├── documents/  # Templates, génération, historique ; éditeur en place (alignBlocks.ts : alignement rendu <-> blocs, inlineDocEditing.ts : liaison DOM, docEditorLinks.ts)
│   ├── events/     # Fiche événement, import, calendrier/tableau, Kanban de tâches (EventKanban, TaskAssigneePicker : responsable + priorité + filtres), carte d'inscription et affiche imprimable (EventRegistrationCard, EventRegistrationPoster), programme, stats
│   ├── imports/
│   ├── notifications/
│   ├── profile/
│   └── workflow/   # Contrôle procédure, validation finale
├── hooks/  i18n/  icons/  layout/  lib/  types/
└── pages/          # Une page par route (AuthPages, admin, Dashboard, OtherPage, pages métier)
```

## Authentification

- Connexion avec **Google Identity Services** (`components/auth/GoogleSignInButton.tsx`).
- Le jeton Google (`credential`) est échangé contre un **jeton de session TIP** via `POST /api/auth/google`
  (ou `POST /api/auth/accept-invitation` pour une invitation). Voir `context/AuthContext.tsx`.
- Le jeton de session est gardé en `sessionStorage` (jamais `localStorage`), puis envoyé en `Authorization: Bearer`.
- Connexion aussi par **identifiant + mot de passe** (`POST /api/auth/login`, option « Rester connecté »),
  « Mot de passe oublié » (`/forgot-password`, `/reset-password`).
- Variable d'environnement : `VITE_GOOGLE_CLIENT_ID`.

## Interface

AdminLTE 3.2 (React + CSS) : mode sombre, plein écran, loader de démarrage, pages d'erreur au format AdminLTE
(`components/common/TemplateErrorPage.tsx`), SweetAlert2 pour les confirmations et notifications.

## Éditeur de documents en ligne

`pages/DocumentEditorPage.tsx` (route `/documents/edition/:kind/:id`, `?mode=view` = lecture seule) :
- rendu `docx-preview` (chargé à la demande) ; les paragraphes sont alignés sur les blocs de `GET .../text-blocks`
  (`features/documents/alignBlocks.ts`, fonction pure testée : `npm run test:align`) puis rendus `contenteditable`
  (texte brut, Entrée désactivée) ; les modifications alimentent `drafts[block.id]` et le panneau « Contenu modifiable » ;
- barre d'outils : zoom (CSS `zoom`), ajustement largeur / page entière, « Page x / n », plein écran (overlay fixe, Échap) ;
- les blocs non repérés dans le rendu (ex. zones flottantes des certificats) restent modifiables via le panneau ;
- sélecteur de vue « Aperçu fidèle (PDF) » / « Édition directe » : l'aperçu fidèle envoie le `.docx` enregistré à `POST /api/v1/preview/pdf`
  (`fetchPdfPreview` dans `api/docEdit.ts`, LibreOffice côté docgen) et l'affiche dans un `iframe` (`#toolbar=1&view=FitH`). Défaut : PDF pour
  `kind=certificate` ou si `docx-preview` échoue, édition directe sinon ; repli automatique sur l'édition directe si 503/504 ;
  rafraîchi après « Enregistrer » ou via « Actualiser l'aperçu ».

## Routes

| Zone | Routes | Accès |
|---|---|---|
| Publique | `/` (connexion), `/accept-invitation?token=…`, `/forgot-password`, `/reset-password`, `/inscription/:eventId`, `/verify`, `/verify/:code` | Tous |
| Tous rôles | `/dashboard`, `/notifications`, `/profil`, `/utilisateurs` | Utilisateur connecté |
| Événements, participants et documents | `/evenements/*` (dont `/:id/participants`, `/:id/presence`, `/:id/badges`), `/participants`, `/participants/statistiques` (tableau de bord analytique, `ParticipantsStatsPage`), `/participants/nouveau`, `/participants/:id`, `/certificats/*`, `/documents/generation/*` | Administrateur, support administratif |
| Templates, prédictions | `/documents/templates`, `/predictions` | Administrateur |
| Workflow | `/workflow/controle/*`, `/workflow/validation/*` | Contrôle procédure, validateur (et administrateur) |
| Administration | `/admin/utilisateurs/*`, `/admin/referentiels/types-paquets/*` (catalogue des catégories et types de paquet), `/admin/audit` | Administrateur |

Statistiques et couleurs : les cartes de statistiques (`SmallBox`, `StatusTile`, `StatBox`, cartes de `ParticipantsStatsPage`) utilisent les classes pleines `tip-bg-<couleur>` définies dans `src/index.css` ; `src/lib/statColors.ts` expose la même palette sémantique (`STAT`, `GENDER_COLORS`, `ROLE_COLORS`) et `lib/chartTheme.ts` (`CHART_COLORS`) pour les graphiques apexcharts : bleu info (totaux), vert (présents), jaune avec texte sombre (en attente), rouge (absents, alertes), violet/orange/teal/rose (autres), marine `#0D416B` et vert AO `#95C125` (accents). Le genre (`F`/`M`/`X`) alimente le donut genre, les barres genre × rôle, le filtre genre et les cartes Femmes/Hommes/% femmes.

Les pages `/admin/referentiels` (responsables nationaux, enseignants) et `/admin/stockage` n'existent plus.


## Conventions

- Appels API : `const { getToken } = useAuth(); const token = await getApiToken(getToken);` puis `apiFetch(path, token)`.
- Données : SWR (`lib/swr.ts`, `useTipSWR`) ; traductions FR/EN dans `i18n/translations.ts`.
- Ne pas réintroduire de découpage manuel de chunks pour react (dépendances circulaires, écran blanc).
