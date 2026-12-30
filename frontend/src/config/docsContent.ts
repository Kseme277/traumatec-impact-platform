import type { LocalizedText } from "./tutorialSteps";

/** Contenu de la page Documentation (source unique : aussi exporté en Markdown par scripts/export-docs.mjs). */

export type DocRole = "administrateur" | "support_administratif" | "controle_procedure" | "validateur";

export type DocBlock =
  | { type: "p"; text: LocalizedText }
  | { type: "steps"; items: LocalizedText[] }
  | { type: "list"; items: LocalizedText[] }
  | { type: "tip" | "warn" | "info"; text: LocalizedText }
  | { type: "table"; head: LocalizedText[]; rows: LocalizedText[][] };

export interface DocSection {
  id: string;
  title: LocalizedText;
  blocks: DocBlock[];
}

export interface DocModule {
  id: string;
  icon: string;
  title: LocalizedText;
  summary: LocalizedText;
  /** Rôles concernés (vide = tout le monde). */
  roles: DocRole[];
  /** Page à ouvrir pour ce module. */
  route?: string;
  /** Visite guidée associée (voir config/tutorialSteps.ts). */
  tour?: string;
  sections: DocSection[];
}

const L = (fr: string, en: string): LocalizedText => ({ fr, en });
const p = (fr: string, en: string): DocBlock => ({ type: "p", text: L(fr, en) });
const tip = (fr: string, en: string): DocBlock => ({ type: "tip", text: L(fr, en) });
const warn = (fr: string, en: string): DocBlock => ({ type: "warn", text: L(fr, en) });
const info = (fr: string, en: string): DocBlock => ({ type: "info", text: L(fr, en) });
const steps = (...items: [string, string][]): DocBlock => ({ type: "steps", items: items.map(([f, e]) => L(f, e)) });
const list = (...items: [string, string][]): DocBlock => ({ type: "list", items: items.map(([f, e]) => L(f, e)) });
const table = (head: [string, string][], ...rows: [string, string][][]): DocBlock => ({
  type: "table",
  head: head.map(([f, e]) => L(f, e)),
  rows: rows.map((r) => r.map(([f, e]) => L(f, e))),
});

export const ROLE_LABELS: Record<DocRole, LocalizedText> = {
  administrateur: L("Administrateur", "Administrator"),
  support_administratif: L("Support administratif", "Administrative support"),
  controle_procedure: L("Contrôle de procédure", "Procedure review"),
  validateur: L("Validateur", "Validator"),
};

export const DOC_MODULES: DocModule[] = [
  {
    id: "start",
    icon: "fas fa-rocket",
    title: L("Prise en main", "Getting started"),
    summary: L("À quoi sert la plateforme, comment se connecter et se repérer.", "What the platform is for, how to sign in and find your way."),
    roles: [],
    route: "/dashboard",
    tour: "overview",
    sections: [
      {
        id: "purpose",
        title: L("À quoi sert la plateforme", "What the platform is for"),
        blocks: [
          p(
            "Processing Support Platform (TIP) accompagne les événements de formation AO Alliance (séminaires, cours) de A à Z : préparation, inscription des participants, badges, pointage de présence, paquet de documents (programme, budget, accords, listes…), circuit de contrôle et de validation, livraison au contact national, certificats.",
            "Processing Support Platform (TIP) supports AO Alliance training events (seminars, courses) end to end: preparation, participant registration, badges, attendance, document package (programme, budget, agreements, lists…), review and validation flow, delivery to the national contact, certificates.",
          ),
          p("Chaque personne ne voit que les modules de son rôle.", "Each person only sees the modules for their role."),
        ],
      },
      {
        id: "signin",
        title: L("Se connecter", "Signing in"),
        blocks: [
          steps(
            ["Ouvrez la page de connexion et saisissez votre identifiant (e-mail ou nom d'utilisateur) et votre mot de passe, ou utilisez le bouton Google.", "Open the sign-in page and enter your identifier (e-mail or username) and password, or use the Google button."],
            ["Cochez « Rester connecté » pour une session plus longue (30 jours).", "Tick “Stay signed in” for a longer session (30 days)."],
            ["Première connexion : suivez le lien d'invitation reçu par e-mail pour choisir un mot de passe.", "First sign-in: follow the invitation link you received by e-mail to choose a password."],
          ),
          info("Après 5 échecs de connexion, le compte est bloqué quelques minutes et les administrateurs sont alertés.", "After 5 failed sign-ins the account is locked for a few minutes and administrators are alerted."),
        ],
      },
      {
        id: "roles",
        title: L("Les rôles", "Roles"),
        blocks: [
          table(
            [["Rôle", "Role"], ["Ce qu'il fait", "What it does"]],
            [["Administrateur", "Administrator"], ["Accès complet : événements, utilisateurs, catalogue de paquets, audit.", "Full access: events, users, package catalogue, audit."]],
            [["Support administratif", "Administrative support"], ["Prépare les événements, gère participants, badges, présence et certificats, génère les paquets et les soumet au contrôle.", "Prepares events, manages participants, badges, attendance and certificates, generates packages and submits them for review."]],
            [["Contrôle de procédure", "Procedure review"], ["Vérifie chaque fichier d'un paquet et approuve ou rejette.", "Checks each file of a package and approves or rejects."]],
            [["Validateur", "Validator"], ["Validation finale du paquet et livraison au contact national.", "Final validation of the package and delivery to the national contact."]],
          ),
        ],
      },
      {
        id: "navigation",
        title: L("Se repérer dans l'interface", "Finding your way around"),
        blocks: [
          list(
            ["Menu de gauche : les modules de votre rôle. Le bouton ☰ le réduit (il se déploie au survol).", "Left menu: the modules for your role. The ☰ button collapses it (it expands on hover)."],
            ["Barre de recherche : pages, événements, utilisateurs, journal d'audit. Raccourci Ctrl+K.", "Search bar: pages, events, users, audit log. Shortcut Ctrl+K."],
            ["Lune / soleil : thème sombre ou clair. Drapeau : langue (français / anglais).", "Moon / sun: dark or light theme. Flag: language (French / English)."],
            ["Enveloppe : notifications. Un badge rouge clignotant indique les non lues.", "Envelope: notifications. A blinking red badge shows unread ones."],
            ["Bouton rond en bas à droite : l'assistant en langage naturel (« montre-moi les événements au Ghana »).", "Round button bottom right: the natural-language assistant (“show me the events in Ghana”)."],
          ),
          tip("Chaque module a une visite guidée interactive : bouton « Visite guidée » en haut de sa page de documentation.", "Each module has an interactive guided tour: “Guided tour” button at the top of its documentation page."),
        ],
      },
    ],
  },
  {
    id: "dashboard",
    icon: "fas fa-home",
    title: L("Tableau de bord", "Dashboard"),
    summary: L("Vue d'ensemble adaptée à votre rôle.", "An overview adapted to your role."),
    roles: [],
    route: "/dashboard",
    sections: [
      {
        id: "widgets",
        title: L("Ce que vous voyez", "What you see"),
        blocks: [
          p(
            "Le tableau de bord change selon le rôle : l'administrateur et le support voient les événements, la progression des préparations et les indicateurs de participation ; le contrôleur et le validateur voient leurs files de paquets avec les échéances et l'historique récent.",
            "The dashboard depends on the role: administrators and support see events, preparation progress and participation indicators; reviewers and validators see their package queues with deadlines and recent history.",
          ),
          list(
            ["Tuiles : nombres clés (événements, participants, paquets en cours…).", "Tiles: key numbers (events, participants, packages in progress…)."],
            ["Graphiques : types d'événements, statuts des paquets, participation.", "Charts: event types, package statuses, participation."],
            ["Calendrier : les événements à venir.", "Calendar: upcoming events."],
          ),
        ],
      },
    ],
  },
  {
    id: "events",
    icon: "fas fa-calendar-alt",
    title: L("Événements", "Events"),
    summary: L("Créer, préparer et suivre un événement ; sa fiche regroupe tout.", "Create, prepare and follow an event; its page gathers everything."),
    roles: ["administrateur", "support_administratif"],
    route: "/evenements",
    tour: "events",
    sections: [
      {
        id: "list",
        title: L("La liste des événements", "The events list"),
        blocks: [
          p("Recherchez par projet, ville ou pays, filtrez par pays, activité et statut, triez par date de début. Deux vues : tableau et calendrier. Chaque ligne affiche la progression des tâches de préparation.", "Search by project, city or country, filter by country, activity and status, sort by start date. Two views: table and calendar. Each row shows the progress of preparation tasks."),
          tip("« Importer Projects.xlsx » charge le plan annuel des événements en une fois.", "“Import Projects.xlsx” loads the yearly event plan in one go."),
        ],
      },
      {
        id: "create",
        title: L("Créer un événement", "Creating an event"),
        blocks: [
          info("Seuls les administrateurs créent les événements. Le support administratif travaille sur les événements dont il est responsable.", "Only administrators create events. Administrative support works on the events they are responsible for."),
          steps(
            ["Menu Événements → Créer un événement.", "Events menu → Create an event."],
            ["Renseignez le numéro de projet, le titre, les dates, la ville, le pays et le responsable.", "Enter the project number, title, dates, city, country and manager."],
            ["Choisissez le thème de préparation (PBO, Operatory ou IEC) : il détermine le paquet de documents.", "Choose the preparation theme (PBO, Operatory or IEC): it determines the document package."],
          ),
          warn("La génération du paquet exige un événement à venir, avec ses dates et son thème.", "Package generation requires an upcoming event with its dates and theme."),
        ],
      },
      {
        id: "page",
        title: L("La fiche de l'événement", "The event page"),
        blocks: [
          p("La fiche est organisée en onglets :", "The page is organised in tabs:"),
          table(
            [["Onglet", "Tab"], ["Contenu", "Content"]],
            [["Informations", "Information"], ["Données de l'événement, inscription en ligne (lien public, QR code, affiche).", "Event data, online registration (public link, QR code, poster)."]],
            [["Participants", "Participants"], ["Liste avec badge, présence, paiement, certificat ; recherche et filtre de rôle.", "List with badge, attendance, payment, certificate; search and role filter."]],
            [["Tâches", "Tasks"], ["Kanban de préparation ; alimente la barre de progression.", "Preparation Kanban; feeds the progress bar."]],
            [["Programme", "Programme"], ["Séances par jour (horaire, titre, intervenant, salle) ; remplissent le programme du paquet.", "Sessions per day (time, title, speaker, room); they fill the package programme."]],
            [["Statistiques", "Statistics"], ["Graphiques de présence, arrivées par heure, qui a pointé.", "Attendance charts, arrivals per hour, who checked in."]],
            [["Badges", "Badges"], ["Codes, envoi par e-mail, impression.", "Codes, e-mail sending, printing."]],
            [["Documents", "Documents"], ["Paquets générés et téléchargements.", "Generated packages and downloads."]],
            [["Certificats", "Certificates"], ["Certificats émis, statut, génération.", "Issued certificates, status, generation."]],
          ),
        ],
      },
      {
        id: "registration",
        title: L("L'inscription en ligne", "Online registration"),
        blocks: [
          steps(
            ["Dans Informations, activez « Ouvrir les inscriptions ».", "In Information, switch on “Open registrations”."],
            ["Partagez le lien public ou le QR code (vous pouvez télécharger l'affiche).", "Share the public link or QR code (you can download the poster)."],
            ["Chaque inscrit reçoit son badge par e-mail ; vous êtes notifié des nouvelles inscriptions (regroupées).", "Each registrant receives their badge by e-mail; you are notified of new registrations (grouped)."],
          ),
          info("L'inscription payante marque les inscrits « paiement en attente » jusqu'à ce que vous les passiez en « payé ».", "Paid registration marks registrants as “payment pending” until you set them to “paid”."),
        ],
      },
      {
        id: "tasks-programme",
        title: L("Tâches et programme", "Tasks and programme"),
        blocks: [
          p("Les tâches se déplacent de colonne en colonne ; la barre de progression de la fiche reflète les tâches terminées. Le programme se construit séance par séance, avec glisser pour réordonner. Toute modification du programme est tracée dans l'audit.", "Tasks move from column to column; the page progress bar reflects completed tasks. The programme is built session by session, with drag to reorder. Every programme change is traced in the audit log."),
        ],
      },
    ],
  },
  {
    id: "participants",
    icon: "fas fa-users",
    title: L("Participants", "Participants"),
    summary: L("Liste, import, ajout et statistiques de toutes les personnes.", "List, import, adding and statistics for all people."),
    roles: ["administrateur", "support_administratif"],
    route: "/participants",
    tour: "participants",
    sections: [
      {
        id: "list",
        title: L("La liste", "The list"),
        blocks: [
          p("Filtrez par événement (liste avec recherche), rôle, pays, année et paiement, ou cherchez un nom, e-mail, téléphone ou institution. Cliquez sur un nom pour ouvrir sa fiche (parcours, présence par événement).", "Filter by event (searchable list), role, country, year and payment, or search a name, e-mail, phone or institution. Click a name to open their page (history, attendance per event)."),
        ],
      },
      {
        id: "add-import",
        title: L("Ajouter et importer", "Adding and importing"),
        blocks: [
          steps(
            ["Ajout manuel : Participants → Ajouter un participant.", "Manual add: Participants → Add a participant."],
            ["Import : bouton Actions → importer ; choisissez l'événement puis un fichier CSV ou Excel.", "Import: Actions button → import; choose the event then a CSV or Excel file."],
          ),
          warn("Les doublons d'e-mail ou de téléphone dans un même événement sont refusés.", "Duplicate e-mails or phones within an event are refused."),
        ],
      },
      {
        id: "stats",
        title: L("Statistiques", "Statistics"),
        blocks: [p("Participants par année, pays, genre et institution, avec la carte des villes. Filtres multiples.", "Participants by year, country, gender and institution, with the city map. Multiple filters.")],
      },
      {
        id: "export",
        title: L("Exports", "Exports"),
        blocks: [warn("Exporter une liste (CSV ou Excel) est une opération sur des données personnelles : elle est toujours enregistrée dans le journal d'audit.", "Exporting a list (CSV or Excel) handles personal data: it is always recorded in the audit log.")],
      },
    ],
  },
  {
    id: "attendance",
    icon: "fas fa-qrcode",
    title: L("Badges et présence", "Badges and attendance"),
    summary: L("Badges avec QR code, pointage à l'accueil, suivi en direct.", "Badges with QR code, check-in at the desk, live follow-up."),
    roles: ["administrateur", "support_administratif"],
    route: "/evenements",
    tour: "attendance",
    sections: [
      {
        id: "badges",
        title: L("Les badges", "Badges"),
        blocks: [
          p("Chaque participant a un code de badge unique (10 caractères, non devinable). Le badge Word contient un QR code qui encode uniquement ce code.", "Each participant has a unique badge code (10 characters, not guessable). The Word badge contains a QR code that only encodes that code."),
          list(
            ["Imprimer : onglet Badges de l'événement → page des badges (fiches ou planche).", "Print: event Badges tab → badges page (cards or sheet)."],
            ["Envoyer : par e-mail, en PDF, à une personne ou à tous.", "Send: by e-mail, as PDF, to one person or everyone."],
            ["Page publique « Mon badge » : accessible avec le code, sans compte.", "Public “My badge” page: reachable with the code, no account."],
          ),
        ],
      },
      {
        id: "checkin",
        title: L("Pointer les présences", "Checking people in"),
        blocks: [
          steps(
            ["Ouvrez la page Présence de l'événement (onglet Participants → bouton « Présence »).", "Open the event's Attendance page (Participants tab → “Attendance” button)."],
            ["Choisissez le jour (aujourd'hui par défaut).", "Choose the day (today by default)."],
            ["Scannez le QR code du badge, ou saisissez le numéro, ou cherchez le nom dans la liste.", "Scan the badge QR code, or type the number, or find the name in the list."],
          ),
          p("Résultats : fiche verte « Présent », bordure orange « Déjà pointé », petite fenêtre rouge si le badge est inconnu ou le jour hors période. Un participant n'est compté qu'une fois par jour.", "Results: green card “Present”, orange border “Already checked in”, small red pop-up if the badge is unknown or the day is outside the period. A participant is counted once per day."),
        ],
      },
      {
        id: "phone",
        title: L("Pointer avec un téléphone", "Checking in with a phone"),
        blocks: [
          steps(
            ["Sur la page Présence, scannez le QR code « Pointer avec un téléphone » (ou ouvrez /presence/<id> sur le téléphone).", "On the Attendance page, scan the “Check in with a phone” QR code (or open /presence/<id> on the phone)."],
            ["Connectez-vous avec un compte support ou administrateur : la caméra s'ouvre toute seule.", "Sign in with a support or administrator account: the camera opens by itself."],
          ),
          warn("La caméra d'un téléphone ne fonctionne qu'en HTTPS (sauf localhost). Vérifiez l'adresse encodée sous le QR code ; elle doit être joignable depuis le téléphone.", "A phone camera only works over HTTPS (except localhost). Check the address encoded under the QR code; it must be reachable from the phone."),
        ],
      },
      {
        id: "nocamera",
        title: L("Sans caméra", "Without a camera"),
        blocks: [
          list(
            ["« Scanner depuis une image » : choisissez une photo ou une capture du QR.", "“Scan from an image”: choose a photo or screenshot of the QR."],
            ["Ctrl+V : collez une capture d'écran du billet directement sur la page.", "Ctrl+V: paste a screenshot of the ticket straight onto the page."],
            ["Lecteur USB/Bluetooth « clavier » : le champ numéro reste actif.", "USB/Bluetooth “keyboard” reader: the number field stays active."],
            ["Saisie du numéro de badge à la main.", "Typing the badge number by hand."],
          ),
        ],
      },
      {
        id: "follow",
        title: L("Suivre en direct", "Following live"),
        blocks: [
          p("Chaque nouveau pointage crée une notification (regroupée) et une ligne d'audit avec l'agent, le participant, le jour et la méthode. L'onglet Statistiques affiche la courbe des arrivées et le tableau « Qui a pointé ».", "Each new check-in creates a (grouped) notification and an audit line with the agent, participant, day and method. The Statistics tab shows the arrivals curve and the “Who checked in” table."),
          info("La présence est enregistrée par jour, pas par atelier.", "Attendance is recorded per day, not per workshop."),
        ],
      },
    ],
  },
  {
    id: "certificates",
    icon: "fas fa-award",
    title: L("Certificats", "Certificates"),
    summary: L("Générer les certificats et permettre leur vérification publique.", "Generate certificates and allow public verification."),
    roles: ["administrateur", "support_administratif"],
    route: "/certificats",
    tour: "certificates",
    sections: [
      {
        id: "generate",
        title: L("Générer", "Generating"),
        blocks: [
          steps(
            ["Menu Certificats : choisissez l'événement (liste avec recherche).", "Certificates menu: choose the event (searchable list)."],
            ["Contrôlez les participants et le titre proposé.", "Check the participants and the proposed title."],
            ["Lancez la génération : un fichier Word par rôle est produit et conservé dans l'historique.", "Start generation: one Word file per role is produced and kept in the history."],
          ),
        ],
      },
      {
        id: "verify",
        title: L("Vérifier un certificat", "Verifying a certificate"),
        blocks: [
          p("Chaque certificat porte un code de 12 caractères et un QR code. La page publique « Vérifier » indique si le certificat est valide ou révoqué, pour qui, et pour quel événement. La recherche par nom ne montre qu'un code masqué.", "Each certificate carries a 12-character code and a QR code. The public “Verify” page says whether the certificate is valid or revoked, for whom, and for which event. Searching by name only shows a masked code."),
        ],
      },
    ],
  },
  {
    id: "documents",
    icon: "far fa-file-alt",
    title: L("Documents et paquets", "Documents and packages"),
    summary: L("Génération du paquet de documents d'un événement, modèles.", "Generating an event's document package, templates."),
    roles: ["administrateur", "support_administratif"],
    route: "/documents/generation",
    tour: "documents",
    sections: [
      {
        id: "generation",
        title: L("Générer un paquet", "Generating a package"),
        blocks: [
          steps(
            ["Documents → Génération : choisissez l'événement.", "Documents → Generation: choose the event."],
            ["Vérifiez le thème de préparation, puis lancez la génération.", "Check the preparation theme, then start generation."],
            ["Le paquet (ZIP) contient programme, budget, accords, listes de présence, rapport, badges…, remplis avec les données de l'événement.", "The package (ZIP) contains programme, budget, agreements, attendance lists, report, badges…, filled with the event data."],
          ),
          tip("Le programme est rempli à partir de l'onglet Programme de l'événement : préparez-le avant de générer.", "The programme is filled from the event's Programme tab: prepare it before generating."),
        ],
      },
      {
        id: "submit",
        title: L("Soumettre au contrôle", "Submitting for review"),
        blocks: [p("Choisissez un contrôleur de procédure dans la liste avec recherche et soumettez : le paquet entre dans le circuit de contrôle (voir le module Contrôle et validation).", "Choose a procedure reviewer in the searchable list and submit: the package enters the review flow (see the Review and validation module).")],
      },
      {
        id: "templates",
        title: L("Les modèles (administrateur)", "Templates (administrator)"),
        blocks: [
          p("Les modèles Word, Excel et PowerPoint de chaque type de paquet sont gérés dans le catalogue. Les programmes séminaire sont en .docx : un .doc ne permet pas de remplacer du texte sans déformer la page de couverture.", "The Word, Excel and PowerPoint templates of each package type live in the catalogue. Seminar programmes are .docx: a .doc cannot have its text replaced without distorting the cover page."),
          warn("Après changement d'un modèle, régénérez le paquet : les paquets déjà générés ne changent pas.", "After changing a template, regenerate the package: already generated packages do not change."),
        ],
      },
    ],
  },
  {
    id: "workflow",
    icon: "fas fa-tasks",
    title: L("Contrôle et validation", "Review and validation"),
    summary: L("Le circuit d'approbation d'un paquet, jusqu'à la livraison.", "A package's approval flow, up to delivery."),
    roles: ["administrateur", "controle_procedure", "validateur"],
    route: "/workflow/controle",
    tour: "workflow",
    sections: [
      {
        id: "flow",
        title: L("Le circuit", "The flow"),
        blocks: [
          table(
            [["Étape", "Step"], ["Qui", "Who"], ["Délai", "Deadline"]],
            [["Paquet généré", "Package generated"], ["Support", "Support"], ["7 jours", "7 days"]],
            [["Soumis", "Submitted"], ["Support → contrôleur", "Support → reviewer"], ["3 jours", "3 days"]],
            [["Contrôle de procédure", "Procedure review"], ["Contrôleur", "Reviewer"], ["5 jours", "5 days"]],
            [["Validation finale", "Final validation"], ["Validateur", "Validator"], ["3 jours", "3 days"]],
            [["Livraison", "Delivery"], ["Validateur", "Validator"], ["2 jours", "2 days"]],
          ),
          info("Un paquet rejeté revient au support, avec 5 jours pour le corriger. Les délais se règlent dans workflow_deadlines.py.", "A rejected package goes back to support, with 5 days to fix it. Deadlines are set in workflow_deadlines.py."),
        ],
      },
      {
        id: "review",
        title: L("Contrôle de procédure", "Procedure review"),
        blocks: [
          steps(
            ["Menu Contrôleur de procédure → À contrôler.", "Procedure reviewer menu → To review."],
            ["Ouvrez un paquet ; le document s'affiche à côté du panneau de décision.", "Open a package; the document appears next to the decision panel."],
            ["Approuvez ou rejetez chaque fichier (la remarque est facultative à l'approbation, obligatoire au rejet).", "Approve or reject each file (the remark is optional on approval, required on rejection)."],
            ["Quand tout est traité, terminez le contrôle : le paquet passe en validation finale.", "When everything is handled, complete the review: the package goes to final validation."],
          ),
          tip("« Retour » vous ramène à la liste d'où vous veniez (à contrôler ou historique).", "“Back” returns you to the list you came from (to review or history)."),
        ],
      },
      {
        id: "validation",
        title: L("Validation finale et livraison", "Final validation and delivery"),
        blocks: [
          steps(
            ["Menu Validation finale → En attente de validation.", "Final validation menu → Awaiting validation."],
            ["Approuvez ou rejetez le paquet complet.", "Approve or reject the whole package."],
            ["« Prêts pour livraison » : envoyez le paquet au contact national (e-mail avec lien de téléchargement).", "“Ready for delivery”: send the package to the national contact (e-mail with a download link)."],
            ["« Historique » : les paquets approuvés ou rejetés.", "“History”: approved or rejected packages."],
          ),
        ],
      },
    ],
  },
  {
    id: "notifications",
    icon: "fas fa-bell",
    title: L("Notifications et audit", "Notifications and audit"),
    summary: L("Être prévenu, et retrouver qui a fait quoi.", "Get alerted, and find who did what."),
    roles: [],
    route: "/notifications",
    tour: "notifications",
    sections: [
      {
        id: "bell",
        title: L("La cloche", "The bell"),
        blocks: [
          list(
            ["Un badge rouge clignotant affiche le nombre de notifications non lues (« 99+ » au-delà).", "A blinking red badge shows the number of unread notifications (“99+” beyond)."],
            ["Cliquer sur une notification l'ouvre et la marque lue ; elle disparaît de la cloche.", "Clicking a notification opens it and marks it read; it disappears from the bell."],
            ["« Tout marquer lu » vide la liste. Ouvrir ou fermer la cloche ne marque rien.", "“Mark all read” empties the list. Opening or closing the bell marks nothing."],
            ["Le titre de l'onglet affiche « (3) … » tant qu'il reste des non lues.", "The tab title shows “(3) …” while unread ones remain."],
          ),
        ],
      },
      {
        id: "system",
        title: L("Notifications du système", "System notifications"),
        blocks: [
          p("Au premier clic, le navigateur demande l'autorisation d'afficher des notifications du système. Acceptez : chaque nouveauté (pointage, inscription, étape d'un paquet, alerte de sécurité) s'affiche même si l'onglet est en arrière-plan.", "On the first click the browser asks permission to show system notifications. Accept: each news item (check-in, registration, package step, security alert) is shown even if the tab is in the background."),
          warn("Ces notifications ne fonctionnent que tant que TIP est ouvert dans un onglet, en HTTPS ou sur localhost.", "These notifications only work while TIP is open in a tab, over HTTPS or on localhost."),
        ],
      },
      {
        id: "types",
        title: L("Ce qui est notifié", "What is notified"),
        blocks: [
          table(
            [["Événement", "Event"], ["Destinataires", "Recipients"]],
            [["Participant pointé présent (regroupé)", "Participant checked in (grouped)"], ["Administrateurs, responsable, agent", "Administrators, manager, agent"]],
            [["Nouvelle inscription en ligne (regroupée)", "New online registration (grouped)"], ["Administrateurs, responsable", "Administrators, manager"]],
            [["Échecs de connexion sur un compte", "Failed sign-ins on an account"], ["Administrateurs", "Administrators"]],
            [["Paquet assigné, approuvé, rejeté, à valider", "Package assigned, approved, rejected, to validate"], ["La personne concernée par l'étape", "The person concerned by the step"]],
          ),
        ],
      },
      {
        id: "audit",
        title: L("Le journal d'audit", "The audit log"),
        blocks: [
          p("Administration → Audit (administrateur) : qui a fait quoi, quand et sur quoi, avec recherche. Sont tracés : connexions et échecs, utilisateurs et rôles, événements, participants (création, import, paiement, badge, export), pointages, certificats, génération de paquets, chaque étape du circuit, programme, catalogue.", "Administration → Audit (administrator): who did what, when and on what, with search. Traced: sign-ins and failures, users and roles, events, participants (creation, import, payment, badge, export), check-ins, certificates, package generation, each flow step, programme, catalogue."),
        ],
      },
    ],
  },
  {
    id: "analytics",
    icon: "fas fa-chart-line",
    title: L("Prédictions", "Predictions"),
    summary: L("Risque budgétaire et affluence estimés par apprentissage automatique.", "Budget risk and attendance estimated by machine learning."),
    roles: ["administrateur"],
    route: "/predictions",
    sections: [
      {
        id: "ml",
        title: L("Que prédit-on", "What is predicted"),
        blocks: [p("La page Prédictions ML estime, pour les événements, le risque de dépassement budgétaire et l'affluence attendue, d'après l'historique. Les jauges et tableaux permettent de comparer les événements et de trier par risque.", "The ML Predictions page estimates, for events, the risk of budget overrun and the expected attendance, from history. Gauges and tables let you compare events and sort by risk.")],
      },
    ],
  },
  {
    id: "admin",
    icon: "fas fa-cogs",
    title: L("Administration", "Administration"),
    summary: L("Utilisateurs et rôles, types de paquets, audit.", "Users and roles, package types, audit."),
    roles: ["administrateur"],
    route: "/admin/utilisateurs",
    tour: "admin",
    sections: [
      {
        id: "users",
        title: L("Utilisateurs", "Users"),
        blocks: [
          steps(
            ["Administration → Utilisateurs → Nouveau.", "Administration → Users → New."],
            ["Saisissez l'identité et choisissez le ou les rôles ; une invitation est envoyée par e-mail (valide 7 jours).", "Enter the identity and choose the role(s); an invitation is sent by e-mail (valid 7 days)."],
            ["Depuis la fiche : modifier les rôles, activer / désactiver le compte, renvoyer l'invitation.", "From the user page: change roles, enable / disable the account, resend the invitation."],
          ),
        ],
      },
      {
        id: "types",
        title: L("Types de paquets", "Package types"),
        blocks: [p("Définissez les catégories d'activité et les types de paquets (Op S, PBO S, IEC S, Op C, ORP C, NonOp C, FET), importez un ZIP de modèles, activez une version ou supprimez-la. Chaque opération est tracée.", "Define activity categories and package types (Op S, PBO S, IEC S, Op C, ORP C, NonOp C, FET), import a template ZIP, activate a version or delete it. Every operation is traced.")],
      },
    ],
  },
  {
    id: "integrations",
    icon: "fas fa-plug",
    title: L("Intégrations", "Integrations"),
    summary: L("Relier un cours Moodle ou une enquête SurveyMonkey à un événement et suivre la participation.", "Link a Moodle course or SurveyMonkey survey to an event and follow participation."),
    roles: ["administrateur", "support_administratif"],
    route: "/admin/integrations",
    sections: [
      {
        id: "connect",
        title: L("Connecter un outil (administrateur)", "Connecting a tool (administrator)"),
        blocks: [
          steps(
            ["Administration → Intégrations → « Détails » de l'outil → onglet Configuration.", "Administration → Integrations → the tool's “Details” → Configuration tab."],
            ["Saisissez les identifiants (Moodle : adresse et jeton ; SurveyMonkey : jeton) puis « Enregistrer et tester ».", "Enter the credentials (Moodle: address and token; SurveyMonkey: token) then “Save and test”."],
            ["Le badge passe à « Connectée » si le test réussit. Activez l'intégration avec l'interrupteur.", "The badge turns “Connected” if the test succeeds. Enable the integration with the switch."],
          ),
          info("Les identifiants saisis sont chiffrés (AES) avant d'être enregistrés et ne sont jamais réaffichés en entier (seuls les 4 derniers caractères). Laissez un champ vide pour le conserver. À défaut de saisie, les variables MOODLE_URL, MOODLE_TOKEN et SURVEYMONKEY_TOKEN du fichier .env sont utilisées.", "Entered credentials are encrypted (AES) before being stored and are never shown in full again (only the last 4 characters). Leave a field empty to keep it. If nothing is entered, the MOODLE_URL, MOODLE_TOKEN and SURVEYMONKEY_TOKEN variables of the .env file are used."),
          warn("Le chiffrement dépend de SESSION_JWT_SECRET (ou INTEGRATIONS_ENCRYPTION_KEY). Si ce secret change, les identifiants enregistrés deviennent illisibles : il faut les ressaisir.", "Encryption depends on SESSION_JWT_SECRET (or INTEGRATIONS_ENCRYPTION_KEY). If that secret changes, stored credentials become unreadable: re-enter them."),
        ],
      },
      {
        id: "catalog",
        title: L("Le catalogue et la page de détails", "The catalogue and the details page"),
        blocks: [
          p("Administration → Intégrations affiche une carte par outil (logo, description, état, interrupteur d'activation). Les logos sont ceux des marques (fichiers SVG dans frontend/public/images/integrations). Moodle et SurveyMonkey sont opérationnels ; Google Meet, Zoom, Teams, Google Forms, WhatsApp, Slack et Google Calendar sont annoncés « Bientôt ».", "Administration → Integrations shows one card per tool (logo, description, status, enable switch). Logos are the brands' own (SVG files in frontend/public/images/integrations). Moodle and SurveyMonkey are operational; Google Meet, Zoom, Teams, Google Forms, WhatsApp, Slack and Google Calendar are marked “Soon”."),
          p("« Détails » ouvre la page de l'outil avec quatre onglets : Aperçu (ce que ça permet, comment connecter), Configuration (saisie des identifiants, test de connexion, clés d'API entrantes), Utilisation (événements reliés, invités, achèvement, note moyenne) et Activité (journal des actions).", "“Details” opens the tool's page with four tabs: Overview (what it enables, how to connect), Configuration (credentials entry, connection test, incoming API keys), Usage (linked events, invited, completion, average score) and Activity (action log)."),
        ],
      },
      {
        id: "api-keys",
        title: L("Les clés d'API", "API keys"),
        blocks: [
          steps(
            ["Administration → Clés d'API → Ajouter une clé : donnez un nom et choisissez les permissions.", "Administration → API keys → Add API key: give a name and choose the permissions."],
            ["Copiez la clé affichée : elle ne sera plus jamais visible (seule son empreinte est conservée).", "Copy the displayed key: it will never be visible again (only its fingerprint is kept)."],
            ["Configurez l'outil externe pour appeler POST /api/v1/integrations/inbound/participation avec l'en-tête X-API-Key.", "Configure the external tool to call POST /api/v1/integrations/inbound/participation with the X-API-Key header."],
          ),
          list(
            ["Régénérer : l'ancienne clé cesse de fonctionner immédiatement.", "Regenerate: the old key stops working immediately."],
            ["Interrupteur : désactive une clé sans la supprimer. Suppression définitive possible.", "Switch: disables a key without deleting it. Permanent deletion is possible."],
            ["Colonne « Dernière utilisation » : repérez les clés inutilisées à supprimer.", "“Last used” column: spot unused keys to delete."],
          ),
          p("Pourquoi une clé ne peut pas être recopiée plus tard ? Comme pour GitHub ou Stripe, la plateforme ne garde pas la clé elle-même mais seulement son empreinte (SHA-256) : même quelqu'un qui lirait la base de données ne pourrait pas s'en servir. Le bouton Copier fonctionne donc juste après la création ou la régénération (tant que vous restez sur la page) ; ensuite la clé s'affiche masquée (tip_live_**********abcd). Si vous l'avez perdue, régénérez-la.", "Why can't a key be copied later? As with GitHub or Stripe, the platform does not keep the key itself but only its fingerprint (SHA-256): even someone reading the database could not use it. The Copy button therefore works right after creation or regeneration (while you stay on the page); afterwards the key shows masked (tip_live_**********abcd). If you lost it, regenerate it."),
          warn("Une clé donne accès à l'API : ne la partagez pas, ne la mettez pas dans du code public.", "A key grants API access: do not share it or put it in public code."),
        ],
      },
      {
        id: "event-tab",
        title: L("Onglet « Activités en ligne » d'un événement", "The event's “Online activities” tab"),
        blocks: [
          steps(
            ["Dans la fiche de l'événement, ouvrez l'onglet Activités en ligne.", "In the event page, open the Online activities tab."],
            ["Pour Moodle ou SurveyMonkey : saisissez l'identifiant, le nom et le lien destiné aux participants, puis enregistrez.", "For Moodle or SurveyMonkey: enter the ID, name and the link for participants, then save."],
            ["« Inviter tous les participants » les marque comme invités ; suivez ensuite qui a commencé et terminé.", "“Invite all participants” marks them as invited; then follow who started and completed."],
          ),
          p("Les métriques (couverture, achèvement, note moyenne) se calculent à partir de ces statuts. Sans connexion API, vous mettez à jour le statut de chaque personne à la main ; avec la connexion, la synchronisation automatique pourra le faire à votre place.", "Metrics (coverage, completion, average score) are computed from these statuses. Without an API connection you update each person's status by hand; with the connection, automatic sync can do it for you."),
        ],
      },
    ],
  },
  {
    id: "security",
    icon: "fas fa-shield-alt",
    title: L("Sécurité", "Security"),
    summary: L("Comment vos données et vos accès sont protégés.", "How your data and access are protected."),
    roles: [],
    sections: [
      {
        id: "protections",
        title: L("Protections en place", "Protections in place"),
        blocks: [
          list(
            ["Accès par rôle : chaque module n'est ouvert qu'aux rôles concernés.", "Role-based access: each module is only open to the relevant roles."],
            ["Sessions signées (jeton à durée limitée) ; secret de signature d'au moins 32 caractères exigé.", "Signed sessions (time-limited token); signing secret of at least 32 characters required."],
            ["Limitation des tentatives de connexion et des pages publiques (badge, vérification de certificat, inscription).", "Rate limiting on sign-in attempts and public pages (badge, certificate verification, registration)."],
            ["Codes de badge et de certificat aléatoires, non devinables ; le QR ne contient aucune donnée personnelle.", "Random, non-guessable badge and certificate codes; the QR holds no personal data."],
            ["Journal d'audit des actions sensibles, y compris les exports de données personnelles.", "Audit log of sensitive actions, including personal data exports."],
          ),
        ],
      },
      {
        id: "practices",
        title: L("Bonnes pratiques", "Good practice"),
        blocks: [
          list(
            ["Ne partagez pas votre mot de passe ; déconnectez-vous d'un poste partagé.", "Do not share your password; sign out of a shared computer."],
            ["Donnez un compte nominatif à chaque agent qui pointe : la traçabilité en dépend.", "Give a named account to each agent who checks people in: traceability depends on it."],
            ["N'exportez les listes que pour un besoin précis.", "Only export lists for a specific need."],
          ),
        ],
      },
    ],
  },
  {
    id: "faq",
    icon: "fas fa-life-ring",
    title: L("Dépannage", "Troubleshooting"),
    summary: L("Les problèmes courants et leur solution.", "Common problems and their fix."),
    roles: [],
    sections: [
      {
        id: "camera",
        title: L("La caméra ne marche pas", "The camera does not work"),
        blocks: [
          table(
            [["Message", "Message"], ["Cause et solution", "Cause and fix"]],
            [["Aucune caméra détectée.", "No camera detected."], ["Le poste n'a pas de webcam (ou elle a décroché du bus USB). Utilisez « Scanner depuis une image », Ctrl+V, un lecteur USB, ou un téléphone.", "The computer has no webcam (or it dropped off the USB bus). Use “Scan from an image”, Ctrl+V, a USB reader, or a phone."]],
            [["Caméra non autorisée.", "Camera not allowed."], ["Cliquez sur l'icône caméra / cadenas de la barre d'adresse, autorisez, puis réessayez.", "Click the camera / lock icon in the address bar, allow, then retry."]],
            [["Caméra déjà utilisée.", "Camera already in use."], ["Fermez la visioconférence ou l'autre onglet qui l'utilise.", "Close the video call or the other tab using it."]],
            [["Caméra indisponible en HTTP.", "Camera unavailable over HTTP."], ["Ouvrez TIP en HTTPS (adresse publique ou tunnel).", "Open TIP over HTTPS (public address or tunnel)."]],
          ),
        ],
      },
      {
        id: "qr",
        title: L("Le QR code n'est pas lu", "The QR code is not read"),
        blocks: [list(["Régénérez le badge : les anciens badges contenaient un QR de format « micro », illisible.", "Regenerate the badge: old badges held a “micro” format QR, unreadable."], ["Gardez le QR net, à 15–30 cm, sans reflet, écran à pleine luminosité.", "Keep the QR sharp, 15–30 cm away, no glare, screen at full brightness."], ["En dernier recours, saisissez le numéro du badge.", "As a last resort, type the badge number."])],
      },
      {
        id: "notifications",
        title: L("Je ne reçois pas de notification système", "I get no system notification"),
        blocks: [list(["Autorisez les notifications quand le navigateur le demande (ou via le bouton de la cloche).", "Allow notifications when the browser asks (or via the bell button)."], ["Vérifiez que le mode « Ne pas déranger » du système est coupé.", "Check the system “Do not disturb” mode is off."], ["TIP doit rester ouvert dans un onglet.", "TIP must stay open in a tab."])],
      },
      {
        id: "late",
        title: L("Un paquet est « En retard »", "A package is “Overdue”"),
        blocks: [p("La date d'échéance de sa phase est dépassée (voir le circuit). Traitez-le, ou demandez à l'administrateur d'ajuster les délais.", "The deadline of its phase has passed (see the flow). Handle it, or ask the administrator to adjust deadlines.")],
      },
    ],
  },
];
