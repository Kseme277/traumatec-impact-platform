# Frontend — structure TIP

SPA React 19 + TypeScript + Vite + Tailwind CSS 4 (base TailAdmin), organisée par fonctionnalités métier.
Le frontend parle uniquement à la **passerelle Nginx** (`/api/...`), jamais directement aux ports 8001–8005.

## Arborescence

```
src/
├── api/            # Appels HTTP par domaine (events, docgen, catalog, users, workflow…) ; client.ts = apiFetch
├── components/     # UI générique : auth, brand, charts, form, header, tables, ui, assistant, tutorial…
├── config/         # Navigation, rôles (navByRole), recherche, guides, étapes du tutoriel
├── context/        # AuthContext (session Google/TIP), TipAuthContext (profil + rôles), Theme, Language, Sidebar
├── features/       # Logique métier par domaine
│   ├── auth/       # ProtectedRoute, UserDropdown, types (rôles, utilisateur, workflow)
│   ├── admin/      # Gestion des utilisateurs, graphiques stockage
│   ├── analytics/  # Prédictions / corrélations (admin)
│   ├── certificates/
│   ├── dashboard/  # Tableaux de bord par rôle
│   ├── documents/  # Templates, génération, historique, édition ONLYOFFICE
│   ├── events/     # Fiche événement, import, carte, calendrier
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
- Variable d'environnement : `VITE_GOOGLE_CLIENT_ID`.

## Routes

| Zone | Routes | Accès |
|---|---|---|
| Publique | `/` (connexion), `/accept-invitation?token=…`, `/guides/admin-handoff` | Tous |
| Tous rôles | `/dashboard`, `/notifications`, `/profil`, `/utilisateurs` | Utilisateur connecté |
| Événements et documents | `/evenements/*`, `/certificats/*`, `/documents/generation/*` | Administrateur, support administratif |
| Templates, prédictions | `/documents/templates`, `/predictions` | Administrateur |
| Workflow | `/workflow/controle/*`, `/workflow/validation/*` | Contrôle procédure, validateur (et administrateur) |
| Administration | `/admin/utilisateurs/*`, `/admin/referentiels/*`, `/admin/audit`, `/admin/stockage`, `/admin/guidehub` | Administrateur |

`/admin` (sans suite) redirige vers l'admin GuideHub via le proxy Nginx `/gh/admin`.

## Conventions

- Appels API : `const { getToken } = useAuth(); const token = await getApiToken(getToken);` puis `apiFetch(path, token)`.
- Données : SWR (`lib/swr.ts`, `useTipSWR`) ; traductions FR/EN dans `i18n/translations.ts`.
- Ne pas réintroduire de découpage manuel de chunks pour react (dépendances circulaires, écran blanc).
