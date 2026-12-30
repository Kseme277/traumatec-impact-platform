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
