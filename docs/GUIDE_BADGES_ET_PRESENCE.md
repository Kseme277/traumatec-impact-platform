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
- **Caméra et nginx** : l'en-tête `Permissions-Policy` doit autoriser la caméra (`camera=(self)`, déjà configuré dans
  `infra/nginx/`). Avec `camera=()` le navigateur refuse l'accès caméra et le scan ne démarre pas ; recharger nginx après modification.
- **Réseau** : chaque scan est un appel à l'API (`POST /api/v1/events/{id}/attendance/check-in`). Prévoir une
  connexion mobile stable. **Il n'y a pas de mode hors ligne** : si le réseau tombe, passer au papier (liste
  imprimée) et saisir ensuite les présences via la liste (coche verte). Une évolution possible est une file
  d'attente locale avec synchronisation au retour du réseau.
- **Navigateurs** : Chrome / Safari récents. Le décodage utilise `BarcodeDetector` quand il existe, sinon une
  bibliothèque JavaScript de repli.
- **Plusieurs scanneurs en parallèle** : possible (plusieurs téléphones, même événement) ; les doublons sont
  ignorés côté serveur.

### Notifications et traçabilité des pointages

Chaque nouveau pointage (scan ou saisie manuelle, jamais un « déjà pointé ») :
- crée une **notification in-app** (cloche + page Notifications) pour les administrateurs, le responsable de l'événement et l'agent qui
  pointe, avec un lien vers la page Présence. Pour ne pas inonder la cloche, les pointages d'un même événement sont **regroupés** tant
  que la notification n'est pas lue (10 min) : « 12 présents pointés — dernier : Nom (Agent) » ;
- écrit une ligne dans le **journal d'audit** (`attendance.check_in` : agent, participant, jour, méthode) ;
- déclenche une **notification du système** (bureau ou téléphone) si l'utilisateur l'a activée : bouton « Activer les notifications du
  système » en bas de la cloche (le navigateur exige un clic ; fonctionne en HTTPS ou sur `localhost`). La cloche est actualisée toutes
  les 10 s ; l'existant n'est pas notifié au chargement, seulement les nouveautés.

### Fiche d'un événement : statistiques, participants, badges, certificats

Onglets de `/evenements/<id>` (`?tab=stats|participants|badges|certificates`) :

- **Statistiques** (rafraîchi toutes les 15 s) : tuiles (inscrits, présents, taux, présents tous les jours) et graphiques ApexCharts :
  anneau de présence globale, présence par jour, courbe des arrivées par heure, barres présents/absents par rôle, genre et institution ;
  tableau **qui a pointé** (agent, scans, saisies manuelles, dernier pointage) ; paiements.
- **Participants** : liste avec recherche et filtre de rôle ; badge, jours de présence (barre), paiement, certificat (valide / révoqué).
- **Badges** : code du badge, e-mail, envoyé / non envoyé, accès à la page des badges.
- **Certificats** : certificats émis (nom, rôle, code de vérification, date, valide / révoqué) avec lien vers la vérification publique.

API : `GET /api/v1/events/{id}/attendance/stats`, `GET /api/v1/events/{id}/attendance/roster` (events) et
`GET /api/v1/certificates/events/{id}/issued` (docgen), réservées au support et aux administrateurs.
La présence est enregistrée **par jour** : il n'y a pas encore de pointage par atelier.

Après chaque pointage, la page Présence affiche une **fiche participant** (initiales, nom, rôle, institution, code du badge, jour, heure ;
bordure orange si « déjà pointé ») ; les erreurs restent de petites fenêtres.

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

## Poste sans caméra

Un PC fixe n'a souvent pas de webcam (le navigateur répond alors « caméra introuvable »). La page Présence propose :

- **Scanner depuis une image** : choisir une photo ou une capture d'écran du QR (sur téléphone, ce bouton ouvre l'appareil photo natif,
  même en HTTP) ;
- **Ctrl+V** : coller une capture d'écran du badge directement sur la page ;
- un lecteur USB/Bluetooth « clavier », ou la saisie du numéro du badge.

Les messages d'erreur de la caméra distinguent : aucune caméra, accès refusé (icône caméra de la barre d'adresse), caméra occupée
par une autre application, connexion HTTP.

### La caméra marche une fois puis disparaît (Linux)

Symptôme : le scan démarre la première fois, puis « Aucune caméra détectée » ; `ls /dev/video*` ne montre rien. Le journal du noyau
(`sudo dmesg | grep -i "usb 1-7"`) contient `USB disconnect` : la webcam USB interne (ici une Azurewave `13d3:56a2`) sort du bus après usage,
typiquement à cause de la mise en veille automatique USB (`autosuspend`, 2 s par défaut). Ce n'est pas un défaut de l'application.

Correctif (droits administrateur) :

```bash
# remettre la caméra tout de suite
sudo modprobe -r uvcvideo && sudo modprobe uvcvideo
# l'empêcher de se mettre en veille, de façon permanente
echo 'ACTION=="add", SUBSYSTEM=="usb", ATTR{idVendor}=="13d3", ATTR{idProduct}=="56a2", TEST=="power/control", ATTR{power/control}="on"' \
  | sudo tee /etc/udev/rules.d/50-webcam-no-autosuspend.rules
sudo udevadm control --reload && sudo udevadm trigger
```

Si ça persiste : ajouter `usbcore.autosuspend=-1` aux options du noyau (`/etc/default/grub`, puis `sudo update-grub`). Côté navigateur, fermer
la page ou arrêter le scan libère bien la caméra ; un autre onglet ou une visioconférence qui l'utilise donne « Caméra déjà utilisée ».

## QR illisible : Micro QR (corrigé)

Le QR du badge était un **Micro QR** (version M4, un seul repère) : `segno` le choisit seul pour un texte court. Presque aucun lecteur
(caméras de téléphone, `BarcodeDetector`, jsQR) ne lit ce format, d'où l'absence de détection. Le QR est désormais un QR standard
(`micro=False`, zone de silence de 4 modules ; 3 pour le certificat). **Les badges déjà générés ou imprimés gardent l'ancien QR : les
régénérer.** Test : `scripts/test_security.py` (`test_badge_qr_is_standard_not_micro`).

## Sécurité des codes et des pages publiques

- **Code du badge** : 10 caractères tirés avec `secrets` (CSPRNG) dans un alphabet de 32 signes sans ambiguïté (≈ 50 bits), unique par
  participant. **Code de vérification des certificats** : 12 caractères (≈ 60 bits). Ils ne sont pas devinables.
- Un QR (ou un numéro) ne doit contenir **que ce code**, jamais de donnée personnelle : le serveur le résout.
- Le pointage (`POST …/attendance/check-in`) exige un compte support ou administrateur, refuse un code inconnu pour l'événement et
  enregistre au plus un pointage par participant et par jour.
- Les pages publiques sont limitées par adresse IP : badge numérique 30 requêtes/min (PNG et PDF : 20/min), vérification de certificat
  30/min, page publique d'événement 60/min, recherche de certificats et inscription (limites propres). Au-delà : HTTP 429 + `Retry-After`.
  Détails : [ADR-016](decisions/016-securite-http.md).

## Tester le scan en réseau local (poste de développement = serveur)

1. `scripts/dev-up.sh` lance les services, ONLYOFFICE et Vite ; `--no-onlyoffice` pour alléger, `--stop` pour tout arrêter.
2. Renseigner `LAN_HOST=<IP du poste>` dans `.env` (le script affiche l'IP) puis relancer les services : le téléphone, sur le même Wi-Fi,
   ouvre `http://<IP>:5173/presence/<id-événement>`.
3. **Caméra = HTTPS obligatoire** : `scripts/dev-up.sh --tunnel` relance Vite (`allowedHosts` accepte `*.trycloudflare.com`), ouvre un
   tunnel `cloudflared` et affiche l'adresse `https://….trycloudflare.com` à ouvrir sur le téléphone. Connexion e-mail + mot de passe
   (Google refuse cette origine). L'adresse change à chaque lancement et reste **publique** tant que le tunnel tourne : arrêt avec `--stop`.
   `cloudflared` s'installe dans `~/.local/bin` (binaire GitHub `cloudflare/cloudflared`).
4. **QR code de la page Présence** : il encode `<adresse>/presence/<id>`. L'adresse vient, dans l'ordre, de la valeur saisie sous le QR
   (mémorisée dans le navigateur), de `VITE_PUBLIC_URL`, de `LAN_HOST` (si la page est ouverte sur `localhost`), sinon de l'adresse
   courante. Un avertissement rouge s'affiche si l'adresse est `localhost` (inutilisable sur un téléphone), orange si elle est en HTTP
   (caméra refusée). Redémarrer Vite après avoir changé `LAN_HOST`.
5. Scénario : scan → « Présent » ; même badge → « Déjà pointé » ; faux code → rouge ; second téléphone avec un autre compte pour vérifier
   `events.attendance.checked_in_by` (qui a scanné).
