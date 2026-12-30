# Guide utilisateur — Processing Support Platform

Ce guide est généré depuis la page **Documentation** de l'application (menu Documentation), qui propose en plus des visites guidées interactives. Ne le modifiez pas à la main : éditez `frontend/src/config/docsContent.ts` puis relancez `node scripts/export-docs.mjs`.

## Sommaire

- [Prise en main](#prise-en-main) — À quoi sert la plateforme, comment se connecter et se repérer.
- [Tableau de bord](#tableau-de-bord) — Vue d'ensemble adaptée à votre rôle.
- [Événements](#événements) — Créer, préparer et suivre un événement ; sa fiche regroupe tout.
- [Participants](#participants) — Liste, import, ajout et statistiques de toutes les personnes.
- [Badges et présence](#badges-et-présence) — Badges avec QR code, pointage à l'accueil, suivi en direct.
- [Certificats](#certificats) — Générer les certificats et permettre leur vérification publique.
- [Documents et paquets](#documents-et-paquets) — Génération du paquet de documents d'un événement, modèles.
- [Contrôle et validation](#contrôle-et-validation) — Le circuit d'approbation d'un paquet, jusqu'à la livraison.
- [Notifications et audit](#notifications-et-audit) — Être prévenu, et retrouver qui a fait quoi.
- [Prédictions](#prédictions) — Risque budgétaire et affluence estimés par apprentissage automatique.
- [Administration](#administration) — Utilisateurs et rôles, types de paquets, audit.
- [Intégrations](#intégrations) — Relier un cours Moodle ou une enquête SurveyMonkey à un événement et suivre la participation.
- [Sécurité](#sécurité) — Comment vos données et vos accès sont protégés.
- [Dépannage](#dépannage) — Les problèmes courants et leur solution.

## Prise en main

*Concerne : tous les rôles*

À quoi sert la plateforme, comment se connecter et se repérer.

### À quoi sert la plateforme

Processing Support Platform (TIP) accompagne les événements de formation AO Alliance (séminaires, cours) de A à Z : préparation, inscription des participants, badges, pointage de présence, paquet de documents (programme, budget, accords, listes…), circuit de contrôle et de validation, livraison au contact national, certificats.

Chaque personne ne voit que les modules de son rôle.

### Se connecter

1. Ouvrez la page de connexion et saisissez votre identifiant (e-mail ou nom d'utilisateur) et votre mot de passe, ou utilisez le bouton Google.
2. Cochez « Rester connecté » pour une session plus longue (30 jours).
3. Première connexion : suivez le lien d'invitation reçu par e-mail pour choisir un mot de passe.

> ℹ️ Après 5 échecs de connexion, le compte est bloqué quelques minutes et les administrateurs sont alertés.

### Les rôles

| Rôle | Ce qu'il fait |
| --- | --- |
| Administrateur | Accès complet : événements, utilisateurs, catalogue de paquets, audit. |
| Support administratif | Prépare les événements, gère participants, badges, présence et certificats, génère les paquets et les soumet au contrôle. |
| Contrôle de procédure | Vérifie chaque fichier d'un paquet et approuve ou rejette. |
| Validateur | Validation finale du paquet et livraison au contact national. |

### Se repérer dans l'interface

- Menu de gauche : les modules de votre rôle. Le bouton ☰ le réduit (il se déploie au survol).
- Barre de recherche : pages, événements, utilisateurs, journal d'audit. Raccourci Ctrl+K.
- Lune / soleil : thème sombre ou clair. Drapeau : langue (français / anglais).
- Enveloppe : notifications. Un badge rouge clignotant indique les non lues.
- Bouton rond en bas à droite : l'assistant en langage naturel (« montre-moi les événements au Ghana »).

> 💡 Chaque module a une visite guidée interactive : bouton « Visite guidée » en haut de sa page de documentation.


## Tableau de bord

*Concerne : tous les rôles*

Vue d'ensemble adaptée à votre rôle.

### Ce que vous voyez

Le tableau de bord change selon le rôle : l'administrateur et le support voient les événements, la progression des préparations et les indicateurs de participation ; le contrôleur et le validateur voient leurs files de paquets avec les échéances et l'historique récent.

- Tuiles : nombres clés (événements, participants, paquets en cours…).
- Graphiques : types d'événements, statuts des paquets, participation.
- Calendrier : les événements à venir.


## Événements

*Concerne : Administrateur, Support administratif*

Créer, préparer et suivre un événement ; sa fiche regroupe tout.

### La liste des événements

Recherchez par projet, ville ou pays, filtrez par pays, activité et statut, triez par date de début. Deux vues : tableau et calendrier. Chaque ligne affiche la progression des tâches de préparation.

> 💡 « Importer Projects.xlsx » charge le plan annuel des événements en une fois.

### Créer un événement

> ℹ️ Seuls les administrateurs créent les événements. Le support administratif travaille sur les événements dont il est responsable.

1. Menu Événements → Créer un événement.
2. Renseignez le numéro de projet, le titre, les dates, la ville, le pays et le responsable.
3. Choisissez le thème de préparation (PBO, Operatory ou IEC) : il détermine le paquet de documents.

> ⚠️ La génération du paquet exige un événement à venir, avec ses dates et son thème.

### La fiche de l'événement

La fiche est organisée en onglets :

| Onglet | Contenu |
| --- | --- |
| Informations | Données de l'événement, inscription en ligne (lien public, QR code, affiche). |
| Participants | Liste avec badge, présence, paiement, certificat ; recherche et filtre de rôle. |
| Tâches | Kanban de préparation ; alimente la barre de progression. |
| Programme | Séances par jour (horaire, titre, intervenant, salle) ; remplissent le programme du paquet. |
| Statistiques | Graphiques de présence, arrivées par heure, qui a pointé. |
| Badges | Codes, envoi par e-mail, impression. |
| Documents | Paquets générés et téléchargements. |
| Certificats | Certificats émis, statut, génération. |

### L'inscription en ligne

1. Dans Informations, activez « Ouvrir les inscriptions ».
2. Partagez le lien public ou le QR code (vous pouvez télécharger l'affiche).
3. Chaque inscrit reçoit son badge par e-mail ; vous êtes notifié des nouvelles inscriptions (regroupées).

> ℹ️ L'inscription payante marque les inscrits « paiement en attente » jusqu'à ce que vous les passiez en « payé ».

### Tâches et programme

Les tâches se déplacent de colonne en colonne ; la barre de progression de la fiche reflète les tâches terminées. Le programme se construit séance par séance, avec glisser pour réordonner. Toute modification du programme est tracée dans l'audit.


## Participants

*Concerne : Administrateur, Support administratif*

Liste, import, ajout et statistiques de toutes les personnes.

### La liste

Filtrez par événement (liste avec recherche), rôle, pays, année et paiement, ou cherchez un nom, e-mail, téléphone ou institution. Cliquez sur un nom pour ouvrir sa fiche (parcours, présence par événement).

### Ajouter et importer

1. Ajout manuel : Participants → Ajouter un participant.
2. Import : bouton Actions → importer ; choisissez l'événement puis un fichier CSV ou Excel.

> ⚠️ Les doublons d'e-mail ou de téléphone dans un même événement sont refusés.

### Statistiques

Participants par année, pays, genre et institution, avec la carte des villes. Filtres multiples.

### Exports

> ⚠️ Exporter une liste (CSV ou Excel) est une opération sur des données personnelles : elle est toujours enregistrée dans le journal d'audit.


## Badges et présence

*Concerne : Administrateur, Support administratif*

Badges avec QR code, pointage à l'accueil, suivi en direct.

### Les badges

Chaque participant a un code de badge unique (10 caractères, non devinable). Le badge Word contient un QR code qui encode uniquement ce code.

- Imprimer : onglet Badges de l'événement → page des badges (fiches ou planche).
- Envoyer : par e-mail, en PDF, à une personne ou à tous.
- Page publique « Mon badge » : accessible avec le code, sans compte.

### Pointer les présences

1. Ouvrez la page Présence de l'événement (onglet Participants → bouton « Présence »).
2. Choisissez le jour (aujourd'hui par défaut).
3. Scannez le QR code du badge, ou saisissez le numéro, ou cherchez le nom dans la liste.

Résultats : fiche verte « Présent », bordure orange « Déjà pointé », petite fenêtre rouge si le badge est inconnu ou le jour hors période. Un participant n'est compté qu'une fois par jour.

### Pointer avec un téléphone

1. Sur la page Présence, scannez le QR code « Pointer avec un téléphone » (ou ouvrez /presence/<id> sur le téléphone).
2. Connectez-vous avec un compte support ou administrateur : la caméra s'ouvre toute seule.

> ⚠️ La caméra d'un téléphone ne fonctionne qu'en HTTPS (sauf localhost). Vérifiez l'adresse encodée sous le QR code ; elle doit être joignable depuis le téléphone.

### Sans caméra

- « Scanner depuis une image » : choisissez une photo ou une capture du QR.
- Ctrl+V : collez une capture d'écran du billet directement sur la page.
- Lecteur USB/Bluetooth « clavier » : le champ numéro reste actif.
- Saisie du numéro de badge à la main.

### Suivre en direct

Chaque nouveau pointage crée une notification (regroupée) et une ligne d'audit avec l'agent, le participant, le jour et la méthode. L'onglet Statistiques affiche la courbe des arrivées et le tableau « Qui a pointé ».

> ℹ️ La présence est enregistrée par jour, pas par atelier.


## Certificats

*Concerne : Administrateur, Support administratif*

Générer les certificats et permettre leur vérification publique.

### Générer

1. Menu Certificats : choisissez l'événement (liste avec recherche).
2. Contrôlez les participants et le titre proposé.
3. Lancez la génération : un fichier Word par rôle est produit et conservé dans l'historique.

### Vérifier un certificat

Chaque certificat porte un code de 12 caractères et un QR code. La page publique « Vérifier » indique si le certificat est valide ou révoqué, pour qui, et pour quel événement. La recherche par nom ne montre qu'un code masqué.


## Documents et paquets

*Concerne : Administrateur, Support administratif*

Génération du paquet de documents d'un événement, modèles.

### Générer un paquet

1. Documents → Génération : choisissez l'événement.
2. Vérifiez le thème de préparation, puis lancez la génération.
3. Le paquet (ZIP) contient programme, budget, accords, listes de présence, rapport, badges…, remplis avec les données de l'événement.

> 💡 Le programme est rempli à partir de l'onglet Programme de l'événement : préparez-le avant de générer.

### Soumettre au contrôle

Choisissez un contrôleur de procédure dans la liste avec recherche et soumettez : le paquet entre dans le circuit de contrôle (voir le module Contrôle et validation).

### Les modèles (administrateur)

Les modèles Word, Excel et PowerPoint de chaque type de paquet sont gérés dans le catalogue. Les programmes séminaire sont en .docx : un .doc ne permet pas de remplacer du texte sans déformer la page de couverture.

> ⚠️ Après changement d'un modèle, régénérez le paquet : les paquets déjà générés ne changent pas.


## Contrôle et validation

*Concerne : Administrateur, Contrôle de procédure, Validateur*

Le circuit d'approbation d'un paquet, jusqu'à la livraison.

### Le circuit

| Étape | Qui | Délai |
| --- | --- | --- |
| Paquet généré | Support | 7 jours |
| Soumis | Support → contrôleur | 3 jours |
| Contrôle de procédure | Contrôleur | 5 jours |
| Validation finale | Validateur | 3 jours |
| Livraison | Validateur | 2 jours |

> ℹ️ Un paquet rejeté revient au support, avec 5 jours pour le corriger. Les délais se règlent dans workflow_deadlines.py.

### Contrôle de procédure

1. Menu Contrôleur de procédure → À contrôler.
2. Ouvrez un paquet ; le document s'affiche à côté du panneau de décision.
3. Approuvez ou rejetez chaque fichier (la remarque est facultative à l'approbation, obligatoire au rejet).
4. Quand tout est traité, terminez le contrôle : le paquet passe en validation finale.

> 💡 « Retour » vous ramène à la liste d'où vous veniez (à contrôler ou historique).

### Validation finale et livraison

1. Menu Validation finale → En attente de validation.
2. Approuvez ou rejetez le paquet complet.
3. « Prêts pour livraison » : envoyez le paquet au contact national (e-mail avec lien de téléchargement).
4. « Historique » : les paquets approuvés ou rejetés.


## Notifications et audit

*Concerne : tous les rôles*

Être prévenu, et retrouver qui a fait quoi.

### La cloche

- Un badge rouge clignotant affiche le nombre de notifications non lues (« 99+ » au-delà).
- Cliquer sur une notification l'ouvre et la marque lue ; elle disparaît de la cloche.
- « Tout marquer lu » vide la liste. Ouvrir ou fermer la cloche ne marque rien.
- Le titre de l'onglet affiche « (3) … » tant qu'il reste des non lues.

### Notifications du système

Au premier clic, le navigateur demande l'autorisation d'afficher des notifications du système. Acceptez : chaque nouveauté (pointage, inscription, étape d'un paquet, alerte de sécurité) s'affiche même si l'onglet est en arrière-plan.

> ⚠️ Ces notifications ne fonctionnent que tant que TIP est ouvert dans un onglet, en HTTPS ou sur localhost.

### Ce qui est notifié

| Événement | Destinataires |
| --- | --- |
| Participant pointé présent (regroupé) | Administrateurs, responsable, agent |
| Nouvelle inscription en ligne (regroupée) | Administrateurs, responsable |
| Échecs de connexion sur un compte | Administrateurs |
| Paquet assigné, approuvé, rejeté, à valider | La personne concernée par l'étape |

### Le journal d'audit

Administration → Audit (administrateur) : qui a fait quoi, quand et sur quoi, avec recherche. Sont tracés : connexions et échecs, utilisateurs et rôles, événements, participants (création, import, paiement, badge, export), pointages, certificats, génération de paquets, chaque étape du circuit, programme, catalogue.


## Prédictions

*Concerne : Administrateur*

Risque budgétaire et affluence estimés par apprentissage automatique.

### Que prédit-on

La page Prédictions ML estime, pour les événements, le risque de dépassement budgétaire et l'affluence attendue, d'après l'historique. Les jauges et tableaux permettent de comparer les événements et de trier par risque.


## Administration

*Concerne : Administrateur*

Utilisateurs et rôles, types de paquets, audit.

### Utilisateurs

1. Administration → Utilisateurs → Nouveau.
2. Saisissez l'identité et choisissez le ou les rôles ; une invitation est envoyée par e-mail (valide 7 jours).
3. Depuis la fiche : modifier les rôles, activer / désactiver le compte, renvoyer l'invitation.

### Types de paquets

Définissez les catégories d'activité et les types de paquets (Op S, PBO S, IEC S, Op C, ORP C, NonOp C, FET), importez un ZIP de modèles, activez une version ou supprimez-la. Chaque opération est tracée.


## Intégrations

*Concerne : Administrateur, Support administratif*

Relier un cours Moodle ou une enquête SurveyMonkey à un événement et suivre la participation.

### Connecter un outil (administrateur)

1. Administration → Intégrations → « Détails » de l'outil → onglet Configuration.
2. Saisissez les identifiants (Moodle : adresse et jeton ; SurveyMonkey : jeton) puis « Enregistrer et tester ».
3. Le badge passe à « Connectée » si le test réussit. Activez l'intégration avec l'interrupteur.

> ℹ️ Les identifiants saisis sont chiffrés (AES) avant d'être enregistrés et ne sont jamais réaffichés en entier (seuls les 4 derniers caractères). Laissez un champ vide pour le conserver. À défaut de saisie, les variables MOODLE_URL, MOODLE_TOKEN et SURVEYMONKEY_TOKEN du fichier .env sont utilisées.

> ⚠️ Le chiffrement dépend de SESSION_JWT_SECRET (ou INTEGRATIONS_ENCRYPTION_KEY). Si ce secret change, les identifiants enregistrés deviennent illisibles : il faut les ressaisir.

### Le catalogue et la page de détails

Administration → Intégrations affiche une carte par outil (logo, description, état, interrupteur d'activation). Les logos sont ceux des marques (fichiers SVG dans frontend/public/images/integrations). Moodle et SurveyMonkey sont opérationnels ; Google Meet, Zoom, Teams, Google Forms, WhatsApp, Slack et Google Calendar sont annoncés « Bientôt ».

« Détails » ouvre la page de l'outil avec quatre onglets : Aperçu (ce que ça permet, comment connecter), Configuration (saisie des identifiants, test de connexion, clés d'API entrantes), Utilisation (événements reliés, invités, achèvement, note moyenne) et Activité (journal des actions).

### Les clés d'API

1. Administration → Clés d'API → Ajouter une clé : donnez un nom et choisissez les permissions.
2. Copiez la clé affichée : elle ne sera plus jamais visible (seule son empreinte est conservée).
3. Configurez l'outil externe pour appeler POST /api/v1/integrations/inbound/participation avec l'en-tête X-API-Key.

- Régénérer : l'ancienne clé cesse de fonctionner immédiatement.
- Interrupteur : désactive une clé sans la supprimer. Suppression définitive possible.
- Colonne « Dernière utilisation » : repérez les clés inutilisées à supprimer.

Pourquoi une clé ne peut pas être recopiée plus tard ? Comme pour GitHub ou Stripe, la plateforme ne garde pas la clé elle-même mais seulement son empreinte (SHA-256) : même quelqu'un qui lirait la base de données ne pourrait pas s'en servir. Le bouton Copier fonctionne donc juste après la création ou la régénération (tant que vous restez sur la page) ; ensuite la clé s'affiche masquée (tip_live_**********abcd). Si vous l'avez perdue, régénérez-la.

> ⚠️ Une clé donne accès à l'API : ne la partagez pas, ne la mettez pas dans du code public.

### Onglet « Activités en ligne » d'un événement

1. Dans la fiche de l'événement, ouvrez l'onglet Activités en ligne.
2. Pour Moodle ou SurveyMonkey : saisissez l'identifiant, le nom et le lien destiné aux participants, puis enregistrez.
3. « Inviter tous les participants » les marque comme invités ; suivez ensuite qui a commencé et terminé.

Les métriques (couverture, achèvement, note moyenne) se calculent à partir de ces statuts. Sans connexion API, vous mettez à jour le statut de chaque personne à la main ; avec la connexion, la synchronisation automatique pourra le faire à votre place.


## Sécurité

*Concerne : tous les rôles*

Comment vos données et vos accès sont protégés.

### Protections en place

- Accès par rôle : chaque module n'est ouvert qu'aux rôles concernés.
- Sessions signées (jeton à durée limitée) ; secret de signature d'au moins 32 caractères exigé.
- Limitation des tentatives de connexion et des pages publiques (badge, vérification de certificat, inscription).
- Codes de badge et de certificat aléatoires, non devinables ; le QR ne contient aucune donnée personnelle.
- Journal d'audit des actions sensibles, y compris les exports de données personnelles.

### Bonnes pratiques

- Ne partagez pas votre mot de passe ; déconnectez-vous d'un poste partagé.
- Donnez un compte nominatif à chaque agent qui pointe : la traçabilité en dépend.
- N'exportez les listes que pour un besoin précis.


## Dépannage

*Concerne : tous les rôles*

Les problèmes courants et leur solution.

### La caméra ne marche pas

| Message | Cause et solution |
| --- | --- |
| Aucune caméra détectée. | Le poste n'a pas de webcam (ou elle a décroché du bus USB). Utilisez « Scanner depuis une image », Ctrl+V, un lecteur USB, ou un téléphone. |
| Caméra non autorisée. | Cliquez sur l'icône caméra / cadenas de la barre d'adresse, autorisez, puis réessayez. |
| Caméra déjà utilisée. | Fermez la visioconférence ou l'autre onglet qui l'utilise. |
| Caméra indisponible en HTTP. | Ouvrez TIP en HTTPS (adresse publique ou tunnel). |

### Le QR code n'est pas lu

- Régénérez le badge : les anciens badges contenaient un QR de format « micro », illisible.
- Gardez le QR net, à 15–30 cm, sans reflet, écran à pleine luminosité.
- En dernier recours, saisissez le numéro du badge.

### Je ne reçois pas de notification système

- Autorisez les notifications quand le navigateur le demande (ou via le bouton de la cloche).
- Vérifiez que le mode « Ne pas déranger » du système est coupé.
- TIP doit rester ouvert dans un onglet.

### Un paquet est « En retard »

La date d'échéance de sa phase est dépassée (voir le circuit). Traitez-le, ou demandez à l'administrateur d'ajuster les délais.

