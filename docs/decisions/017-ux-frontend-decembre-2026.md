# ADR-017: Ajustements UX du frontend (décembre 2026)

## Status

Accepted

## Date

2026-12

## Decision

- **Liste avec recherche** : `components/form/SearchSelect.tsx` (recherche sans accents, clavier ↑ ↓ Entrée Échap, entrée « aucun filtre »).
  À utiliser dès qu'une liste a plus d'une dizaine d'options : filtres événement et pays des participants, import dans un événement,
  ajout d'un participant, certificats, choix du relecteur. Les petites listes restent des `<select>`.
- **Files de workflow** : sous-menus et une liste par page (voir `REFACTOR_RBAC_WORKFLOW.md`). Nouveau `queue_scope=history` pour le validateur.
- **Pied de page** de style AdminLTE : copyright à gauche, version (`__APP_VERSION__`, issue de `package.json` via `vite.config.ts`) à droite.
- **Recherche globale** : la barre passe de 270 à 520 px (menu de résultats aligné) quand elle a le focus.
- **Écran de chargement** (`index.html`) : suit le thème enregistré (`localStorage.theme`) et non plus `prefers-color-scheme`, pour éviter
  un flash sombre avant le thème clair.
- **Menu latéral réduit** : comportement AdminLTE d'origine conservé (il s'élargit au survol en recouvrant le contenu). Un essai avec
  `sidebar-no-expand` (classe à placer sur `.main-sidebar`, pas sur `<body>`) a été retiré à la demande.

- **Boutons « retour »** : composant `components/common/BackLink.tsx`. Il revient à la page précédente (file d'attente, historique,
  liste filtrée) si l'historique du navigateur le permet, sinon il va vers la destination de secours. Utilisé sur les pages de détail
  (workflow, génération, participant, événement, utilisateur, badges, présence).
- **QR de la page Présence** : `lib/publicUrl.ts` choisit l'adresse encodée (saisie > `VITE_PUBLIC_URL` > `LAN_HOST` > origine) et la page
  avertit si elle est inutilisable sur un téléphone (`localhost`) ou sans HTTPS.

## Vérifications

`npx tsc --noEmit -p tsconfig.app.json` et `npm run build` passent. `npm run lint` signale 5 erreurs antérieures (`prefer-const`,
espace irrégulier, `require` dans `svg.d.ts`), sans lien avec ces changements.

## Documentation intégrée et visites guidées

- Page `/documentation` (menu **Documentation**, ouvert à tous les rôles) : modules et sections détaillés, recherche, navigation « Sur cette page »,
  filtrage des modules selon le rôle, FR / EN. Contenu : `frontend/src/config/docsContent.ts` (source unique).
- Visites guidées par module (`config/tutorialSteps.ts`, `TOURS`) : événements, présence et badges, participants, certificats, documents,
  contrôle et validation, notifications et audit, administration, plus la visite générale. `startTutorial(tourId)` ; une étape peut ouvrir une page
  (`route`, avec `:eventId` remplacé par un événement existant) et mettre en lumière un élément `data-tour="…"`, avec nouvelle tentative pendant
  le chargement de la page. Pour ajouter une étape : poser `data-tour` sur l'élément et décrire l'étape dans `TOURS`.
- Export Markdown : `node scripts/export-docs.mjs` produit `docs/GUIDE_UTILISATEUR.md` et `docs/USER_GUIDE.md` (ne pas les éditer à la main).

## Interface : barre latérale et déconnexion

- Barre latérale élargie de 250 à 275 px pour que les libellés français (« Contrôleur de procédure ») ne débordent plus :
  `frontend/public/adminlte/css/tip-sidebar-wide.css` redéfinit les règles d'AdminLTE concernées (généré depuis `adminlte.min.css`, remplacer 250px par 275px
  sur les règles de la barre latérale) et se charge après lui.
- Déconnexion sans écran de chargement : `signOut` masque l'application et pose `sessionStorage["tip.loggedOut"]` ; `index.html` retire alors le contenu de
  son écran de démarrage (`html.tip-no-boot`).
- Participants : vue en cartes (style AdminLTE « Contacts ») par défaut, tableau en option (mémorisé).

## Intégrations et clés d'API : routage

Les routes `/api/v1/integrations` et `/api/v1/api-keys` (service events) doivent être déclarées dans le proxy de Vite (`frontend/vite.config.ts`) **et** dans nginx
(`infra/nginx/nginx.conf` et `nginx.prod.conf`) ; sans cela le navigateur reçoit `index.html` à la place du JSON et les pages d'intégrations restent vides.
