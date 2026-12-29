# Badges imprimables et pointage de présence

## Générer les badges (Word)

1. Ouvrir l'événement, puis la page **Badges** (depuis la liste des participants), ou utiliser le menu
   **Badges Word** de la liste des participants (filtrée sur un événement) et de l'onglet Participants.
2. Choisir la sélection : tous, apprenants, enseignants ou participants cochés.
3. Choisir la **mise en page** :
   - **1 badge par page (taille du badge)** : chaque page du `.docx` fait exactement la taille du badge
     (CR80 54 × 85 mm ou grand 95 × 135 mm, portrait), marges à 0, un badge par page. À utiliser pour
     imprimer directement sur cartes ou porte-badges (Word : imprimer « à l'échelle réelle », sans ajustement).
   - **Planche A4** : plusieurs badges par page A4 (CR80 : 9, grand : 4) avec traits de coupe pointillés.
4. Cliquer sur **Télécharger les badges (Word)** : le fichier `.docx` est modifiable dans Word
   (« Enregistrer au format PDF » donne un PDF à la taille nette du badge).

Un badge seul se télécharge depuis la fiche du participant (menu **Badges Word** : 1 badge par page, CR80 ou
grand). L'impression HTML d'origine reste disponible.

API : `GET /api/v1/events/{id}/badges.docx?participant_ids=&role=&size=cr80|large&layout=card|sheet`
(défaut : `size=cr80`, `layout=sheet` ; `format=a6` reste accepté et vaut `large`) et
`GET /api/v1/events/{id}/participants/{pid}/badge.docx?size=&layout=` (défaut : `large`, `card`).

## Modèle du badge (style « badge de salon », avec QR code)

Badge portrait sur fond beige clair avec formes organiques abstraites (image de fond générée par Pillow, texte
Word entièrement modifiable). De haut en bas : logo AO Alliance, **titre lisible de l'événement** (le formateur
de titres commun `tip_common/title_formatter.py` retire « 2026_… », la ville et le pays, ex. « Cours Principes
du traitement non opératoire des fractures… »), **ville, pays** en lettres espacées, **bloc coloré des dates**
(« DU 18 AU 19 DÉCEMBRE » + année en gras), **lieu** (hôpital ou salle, si `metadata_json.venue` de l'événement
est renseigné), **nom du participant** en grand (NOM, puis prénom, puis organisation ; réduction automatique de
la taille et retour à la ligne pour les noms longs), **numéro du badge** en petit (« N° UL9RV2YRVL ») et
**bandeau du rôle** : participant vert AO `#95C125`, enseignant marine `#0D416B`, responsable / organisateur marine foncé `#072642`
(texte vert).

Un **QR code** (valeur = numéro du badge) figure sous le nom, à côté du numéro : il sert au pointage de la
présence (voir plus bas). Pas de photo ni de prix sur le badge. Polices : Arial Narrow (titres) et Calibri (texte) dans Word, avec repli automatique ; le PNG embarque
Ubuntu Sans (police libre, `services/events/app/assets/UbuntuSans-VF.ttf`).

Le même modèle est utilisé par le badge Word, le badge PNG (`GET /api/v1/events/{id}/participants/{pid}/badge.png`
et `GET /api/v1/public/badges/{code}/badge.png`), la page publique `/mon-badge/:code` et l'e-mail.

## Imprimer / PDF depuis la page publique

La page `/mon-badge/:code` (lien reçu par e-mail) a un bouton **Imprimer / PDF** : la feuille d'impression est
définie à la taille nette du badge (`@page { size: 90mm 142mm; margin: 0 }`), sans en-tête ni programme. Dans la
boîte d'impression du navigateur, choisir « Enregistrer au format PDF », marges « Aucune » et échelle 100 %.
La fiche participant imprime le badge PNG avec le même principe. La page `/mon-badge/:code` affiche le badge
(image) ; elle ne montre plus de QR code.

## Comment les badges sont envoyés

- **À l'inscription publique (automatique)** : dès qu'une personne s'inscrit via le lien public et a saisi une
  adresse e-mail, le badge lui est envoyé en tâche de fond, après l'enregistrement de l'inscription (l'inscription
  n'échoue jamais si l'e-mail échoue ; l'échec est journalisé). Sans adresse e-mail, aucun envoi.
- **Renvoi individuel** : fiche participant, bouton **Envoyer / Renvoyer le badge par e-mail** (adresse du
  participant, confirmation demandée).
- **Envoi groupé** : liste des participants d'un événement (cases à cocher, sinon tous) ou page **Badges**,
  bouton **Envoyer les badges**. Une confirmation indique le nombre de destinataires ; les participants sans
  e-mail sont ignorés. Un résumé (envoyés / échecs / sans e-mail) s'affiche à la fin. 500 badges au maximum par
  envoi.
- **SMTP requis** : l'envoi utilise le SMTP de la plateforme (`SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`...) ; `APP_PUBLIC_URL` sert à construire le lien. Si SMTP
  est désactivé, l'envoi manuel répond 503 et l'envoi automatique est ignoré (badge non marqué comme envoyé).
- **Contenu du message** : objet « Votre badge — <titre lisible de l'événement> », en-tête aux couleurs AO
  (titre, dates, ville), l'**image du badge** dans le message et en pièce jointe (`badge-<code>.png`), le bouton
  **Voir mon badge et le programme** (lien `/mon-badge/:code`) et le numéro du badge. Pas de QR code ni de prix.
- **Suivi** : la date d'envoi est enregistrée dans `participants.badge_sent_at` (migration 029) ; icône avion en
  papier verte sur la liste et la fiche. Chaque envoi manuel est journalisé dans l'audit
  (`participant.badge_send`, `participant.badge_send_bulk`).
- **Limites de débit** : pause de 0,15 s entre deux messages et d'1 s toutes les 10 envois pour ménager le
  serveur SMTP ; une erreur sur un destinataire n'interrompt pas les suivants.
- API : `POST /api/v1/events/{id}/participants/{pid}/badge/send` et
  `POST /api/v1/events/{id}/badges/send` (corps `{"participant_ids": [...]}` ou `{}` pour tous), support/admin.

Test local sans vrai SMTP : démarrer Mailpit (`docker compose --profile mail up -d mailpit`), activer
temporairement `SMTP_ENABLED=true SMTP_HOST=mailpit` pour le service `events` (fichier compose d'override, à ne
pas committer), envoyer puis consulter http://localhost:8025 ; annuler l'override ensuite.

## Pointage de présence pendant les séminaires

### Principe

Chaque badge porte un **QR code** (valeur = numéro du badge, ex. `UL9RV2YRVL`) et ce numéro en clair. À l'accueil
(et à l'entrée de chaque salle, chaque jour), un membre de l'équipe **scanne le badge avec son téléphone** : la
présence du participant est enregistrée pour la **journée** choisie. Un participant ne peut être pointé qu'une
fois par jour (contrainte d'unicité en base) ; un second scan affiche « déjà pointé » sans créer de doublon.

### Mise en place (avant le séminaire)

1. Vérifier les dates de l'événement : la liste des journées de pointage en découle (un séminaire de 3 jours = 3
   journées).
2. Imprimer les badges (Word ou PDF, voir plus haut) et les remettre aux participants ; ceux qui se sont inscrits
   en ligne les ont déjà reçus par e-mail en PDF.
3. Donner un **compte TIP** (rôle support administratif ou administrateur) aux personnes qui scannent. Voir
   `docs/COMPTES_TEST.md` pour les comptes de démonstration.
4. Tester **la veille** avec un badge de test, sur le téléphone et le réseau qui seront utilisés.

### Version mobile (scan au téléphone)

- **Ouverture** : sur l'ordinateur, page **Présence** de l'événement, carte **Pointer avec un téléphone** : scanner
  le QR code affiché avec le téléphone, ou ouvrir directement `https://<plateforme>/presence/<id-événement>`.
  Se connecter à TIP si demandé.
- **Écran plein format pour téléphone** : en-tête avec le nom de l'événement et le compteur **présents / inscrits**,
  choix de la **journée** (aujourd'hui sélectionnée par défaut), bouton son, **caméra qui démarre toute seule**
  avec un cadre de visée, puis un grand bandeau de résultat :
  - **vert** « Présent : Nom — Rôle » ;
  - **orange** « Déjà pointé » ;
  - **rouge** badge inconnu, d'un autre événement ou journée hors période.
  Chaque résultat s'accompagne d'une vibration et d'un bip (désactivable). Les derniers pointages sont listés en
  dessous.
- **Secours** : zone dépliable « Saisir un numéro de badge » (badge abîmé ou caméra indisponible) ; le lien
  **Quitter** ramène à la page complète avec la liste des participants (recherche par nom, coche verte pour
  pointer à la main, croix rouge pour annuler).
- **Lecteurs** : un lecteur de codes USB/Bluetooth « clavier » fonctionne sur la page complète (le champ numéro
  reste actif).

### Conditions techniques

- **HTTPS obligatoire** pour la caméra du téléphone (sauf `localhost`). En production la plateforme est servie en
  HTTPS. En développement, depuis un téléphone, utiliser un tunnel HTTPS (par ex. `cloudflared`/`ngrok`) ou le
  certificat local de Vite ; en dernier recours, saisir le numéro du badge.
- **Réseau** : chaque scan est un appel à l'API (`POST /api/v1/events/{id}/attendance/check-in`). Prévoir une
  connexion mobile stable. **Il n'y a pas de mode hors ligne** : si le réseau tombe, passer au papier (liste
  imprimée) et saisir ensuite les présences via la liste (coche verte). Une évolution possible est une file
  d'attente locale avec synchronisation au retour du réseau.
- **Navigateurs** : Chrome / Safari récents. Le décodage utilise `BarcodeDetector` quand il existe, sinon une
  bibliothèque JavaScript de repli.
- **Plusieurs scanneurs en parallèle** : possible (plusieurs téléphones, même événement) ; les doublons sont
  ignorés côté serveur.

### Après le séminaire

- Le **taux de présence** apparaît sur le tableau de bord et la page statistiques (présents / attendus, par
  événement et global).
- Les pointages sont enregistrés dans la table `events.attendance` (une ligne par participant et par jour, avec
  l'identifiant de la personne qui a scanné et la méthode « scan » ou « manuel »).
- La génération des certificats se fait pour les inscrits (filtres Tous / Participants / Enseignants) ; le filtre
  « présents uniquement » n'existe pas encore (évolution possible).

### Déroulé conseillé le jour J

1. Ouvrir `/presence/<id>` sur les téléphones de l'accueil, vérifier la **journée** affichée.
2. Scanner chaque badge à l'arrivée ; une personne sans badge est retrouvée par son nom sur la page complète.
3. Fin de journée : relever le compteur, traiter les absents éventuels, puis répéter le lendemain avec la
   journée suivante.

API : `POST /api/v1/events/{id}/attendance/check-in` (corps `{ "badge_code": "...", "day": "YYYY-MM-DD" }`),
`POST /api/v1/events/{id}/attendance/manual`, `GET /api/v1/events/{id}/attendance?day=YYYY-MM-DD`.
