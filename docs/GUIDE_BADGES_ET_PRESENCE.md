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

## Modèle du badge (style « badge de salon », sans QR code)

Badge portrait sur fond beige clair avec formes organiques abstraites (image de fond générée par Pillow, texte
Word entièrement modifiable). De haut en bas : logo AO Alliance, **titre lisible de l'événement** (le formateur
de titres commun `tip_common/title_formatter.py` retire « 2026_… », la ville et le pays, ex. « Cours Principes
du traitement non opératoire des fractures… »), **ville, pays** en lettres espacées, **bloc coloré des dates**
(« DU 18 AU 19 DÉCEMBRE » + année en gras), **lieu** (hôpital ou salle, si `metadata_json.venue` de l'événement
est renseigné), **nom du participant** en grand (NOM, puis prénom, puis organisation ; réduction automatique de
la taille et retour à la ligne pour les noms longs), **numéro du badge** en petit (« N° UL9RV2YRVL ») et
**bandeau du rôle** : participant vert-pétrole `#4D7A7E`, enseignant marine `#0D416B`, responsable /
organisateur vert AO `#95C125`.

**Il n'y a plus de QR code ni de photo sur le badge.** Le numéro sert à la saisie manuelle de la présence (voir
plus bas). Polices : Arial Narrow (titres) et Calibri (texte) dans Word, avec repli automatique ; le PNG embarque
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

## Pointage de présence

Les badges ne portent plus de QR code : la présence se pointe à partir du **numéro du badge** (« N° UL9RV2YRVL »)
ou du **nom**. Ouvrir la page **Présence** de l'événement, choisir la **journée**, puis au choix :

- **Saisie du numéro** : taper le numéro lisible sur le badge dans le champ « Numéro du badge », puis Entrée.
  Un lecteur USB / Bluetooth qui « tape » un code dans ce champ fonctionne aussi.
- **Recherche du nom** : dans la liste de présence en bas de page, filtrer par nom ou organisation puis cliquer sur
  la coche verte (pointer) ou la croix rouge (annuler).
- **Caméra** (bouton « Ancien badge QR ») : conservée pour d'éventuels anciens badges portant un QR code. Le
  navigateur doit être en HTTPS (ou localhost).

Retour immédiat (couleur, bip, vibration) : carte **verte** « Présent : Nom — Rôle », **orange** si le
participant est déjà pointé ce jour, **rouge** si le badge est inconnu, appartient à un autre événement ou si la
journée est hors période. Le compteur du jour et la liste des derniers pointages se mettent à jour.
