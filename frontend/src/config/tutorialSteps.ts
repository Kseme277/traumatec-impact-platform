export type LocalizedText = { fr: string; en: string };

export interface TutorialStepConfig {
  id: string;
  /** Valeur de l'attribut data-tour de l'élément à mettre en lumière. */
  target?: string;
  /** Texte d'une étape des visites par module (sinon titleKey / bodyKey, traductions de l'app). */
  title?: LocalizedText;
  body?: LocalizedText;
  titleKey?: string;
  bodyKey?: string;
  /** Page à ouvrir ; `:eventId` est remplacé par un événement existant. */
  route?: string;
  adminOnly?: boolean;
  center?: boolean;
}

export interface TourDef {
  id: string;
  icon: string;
  title: LocalizedText;
  summary: LocalizedText;
  steps: TutorialStepConfig[];
}

const L = (fr: string, en: string): LocalizedText => ({ fr, en });

export const TUTORIAL_STEPS: TutorialStepConfig[] = [
  {
    id: "welcome",
    titleKey: "tutorial.steps.welcome.title",
    bodyKey: "tutorial.steps.welcome.body",
    route: "/dashboard",
    center: true,
  },
  {
    id: "dashboard",
    target: "nav-dashboard",
    titleKey: "tutorial.steps.dashboard.title",
    bodyKey: "tutorial.steps.dashboard.body",
    route: "/dashboard",
  },
  {
    id: "events",
    target: "nav-events",
    titleKey: "tutorial.steps.events.title",
    bodyKey: "tutorial.steps.events.body",
    route: "/evenements",
  },
  {
    id: "participants",
    target: "nav-certificates",
    titleKey: "tutorial.steps.participants.title",
    bodyKey: "tutorial.steps.participants.body",
    route: "/certificats",
  },
  {
    id: "documents",
    target: "nav-documents",
    titleKey: "tutorial.steps.documents.title",
    bodyKey: "tutorial.steps.documents.body",
    route: "/documents/generation",
  },
  {
    id: "generation",
    target: "nav-generation",
    titleKey: "tutorial.steps.generation.title",
    bodyKey: "tutorial.steps.generation.body",
    route: "/documents/generation",
  },
  {
    id: "profile",
    target: "nav-profile",
    titleKey: "tutorial.steps.profile.title",
    bodyKey: "tutorial.steps.profile.body",
    route: "/profil",
  },
  {
    id: "predictions",
    target: "nav-predictions",
    titleKey: "tutorial.steps.predictions.title",
    bodyKey: "tutorial.steps.predictions.body",
    route: "/predictions",
  },
  {
    id: "search",
    target: "header-search",
    titleKey: "tutorial.steps.search.title",
    bodyKey: "tutorial.steps.search.body",
  },
  {
    id: "theme",
    target: "header-theme",
    titleKey: "tutorial.steps.theme.title",
    bodyKey: "tutorial.steps.theme.body",
  },
  {
    id: "language",
    target: "header-language",
    titleKey: "tutorial.steps.language.title",
    bodyKey: "tutorial.steps.language.body",
  },
  {
    id: "user-menu",
    target: "header-user",
    titleKey: "tutorial.steps.userMenu.title",
    bodyKey: "tutorial.steps.userMenu.body",
  },
  {
    id: "assistant-fab",
    target: "assistant-fab",
    titleKey: "tutorial.steps.assistantFab.title",
    bodyKey: "tutorial.steps.assistantFab.body",
  },
  {
    id: "admin",
    target: "nav-admin",
    titleKey: "tutorial.steps.admin.title",
    bodyKey: "tutorial.steps.admin.body",
    route: "/admin/utilisateurs",
    adminOnly: true,
  },
  {
    id: "finish",
    titleKey: "tutorial.steps.finish.title",
    bodyKey: "tutorial.steps.finish.body",
    route: "/dashboard",
    center: true,
  },
];

/** Visites guidées par module (lancées depuis la page Documentation ou le tutoriel général). */
const TOUR_DEFS: TourDef[] = [
  {
    id: "events",
    icon: "fas fa-calendar-alt",
    title: L("Événements", "Events"),
    summary: L("Créer un événement, suivre sa préparation et lire sa fiche onglet par onglet.", "Create an event, follow its preparation and read its page tab by tab."),
    steps: [
      { id: "ev-nav", target: "nav-events", route: "/evenements", title: L("Le menu Événements", "The Events menu"), body: L("Tous vos événements (séminaires, cours) : la liste, avec recherche, filtres, tri et une vue calendrier. « Créer un événement » (administrateur) ouvre le formulaire de création.", "All your events (seminars, courses): the list with search, filters, sorting and a calendar view. “Create an event” (administrator) opens the creation form.") },
      { id: "ev-info", target: "event-tab-info", route: "/evenements/:eventId", title: L("Informations", "Information"), body: L("Numéro de projet, titre, dates, lieu, responsable, thème de préparation. C'est aussi ici que vous ouvrez les inscriptions en ligne (lien public et QR code).", "Project number, title, dates, venue, manager, preparation theme. This is also where you open online registration (public link and QR code).") },
      { id: "ev-participants", target: "event-tab-participants", route: "/evenements/:eventId", title: L("Participants", "Participants"), body: L("La liste des personnes de l'événement : rôle, institution, badge, jours de présence, paiement et certificat, avec recherche et filtre par rôle.", "The people of the event: role, institution, badge, days present, payment and certificate, with search and role filter.") },
      { id: "ev-tasks", target: "event-tab-tasks", route: "/evenements/:eventId", title: L("Tâches", "Tasks"), body: L("Le tableau Kanban de préparation. La barre de progression en haut de la fiche suit l'avancement des tâches.", "The preparation Kanban board. The progress bar at the top of the page follows task completion.") },
      { id: "ev-programme", target: "event-tab-programme", route: "/evenements/:eventId", title: L("Programme", "Programme"), body: L("Les séances jour par jour (horaire, titre, intervenant, salle). Elles remplissent automatiquement le programme du paquet de documents.", "Sessions day by day (time, title, speaker, room). They automatically fill the programme of the document package.") },
      { id: "ev-stats", target: "event-tab-stats", route: "/evenements/:eventId", title: L("Statistiques", "Statistics"), body: L("Inscrits, présents, taux de présence, graphiques par jour, par heure d'arrivée, par rôle, genre et institution, et qui a pointé.", "Registered, present, attendance rate, charts by day, arrival hour, role, gender and institution, and who checked in.") },
      { id: "ev-badges", target: "event-tab-badges", route: "/evenements/:eventId", title: L("Badges", "Badges"), body: L("Le code du badge de chaque personne, l'état d'envoi par e-mail, et l'accès à l'impression des badges.", "Each person's badge code, e-mail delivery status, and access to badge printing.") },
      { id: "ev-docs", target: "event-tab-documents", route: "/evenements/:eventId", title: L("Documents", "Documents"), body: L("L'historique des paquets générés pour l'événement et leur téléchargement.", "The history of packages generated for the event and their download.") },
      { id: "ev-certs", target: "event-tab-certificates", route: "/evenements/:eventId", title: L("Certificats", "Certificates"), body: L("Les certificats émis (code de vérification, date, valide ou révoqué) et le bouton de génération.", "Issued certificates (verification code, date, valid or revoked) and the generate button.") },
    ],
  },
  {
    id: "attendance",
    icon: "fas fa-qrcode",
    title: L("Présence et badges", "Attendance and badges"),
    summary: L("Pointer les participants à l'accueil, au scan ou à la main, et suivre qui a pointé.", "Check participants in at the desk, by scan or by hand, and follow who checked in."),
    steps: [
      { id: "at-qr", target: "att-qr", route: "/evenements/:eventId/presence", title: L("Pointer avec un téléphone", "Check in with a phone"), body: L("Ce QR code ouvre la page de pointage sur un téléphone. Vérifiez l'adresse encodée : elle doit être joignable depuis le téléphone (pas localhost) et en HTTPS pour que la caméra fonctionne.", "This QR code opens the check-in page on a phone. Check the encoded address: it must be reachable from the phone (not localhost) and HTTPS for the camera to work.") },
      { id: "at-scan", target: "att-scan", route: "/evenements/:eventId/presence", title: L("Le pointage", "Check-in"), body: L("Choisissez le jour, puis scannez le QR code du badge avec la caméra, depuis une image ou une capture collée (Ctrl+V), ou saisissez le numéro du badge. Un participant ne peut être pointé qu'une fois par jour.", "Choose the day, then scan the badge QR code with the camera, from an image or a pasted screenshot (Ctrl+V), or type the badge number. A participant can only be checked in once per day.") },
      { id: "at-recent", target: "att-recent", route: "/evenements/:eventId/presence", title: L("Derniers scans", "Latest scans"), body: L("Les derniers pointages de cette session. Chaque pointage notifie les administrateurs et le responsable, et laisse une trace dans l'audit.", "The latest check-ins of this session. Each check-in notifies the administrators and the manager, and leaves a trace in the audit log.") },
      { id: "at-list", target: "att-list", route: "/evenements/:eventId/presence", title: L("Liste de présence", "Attendance list"), body: L("Tous les participants avec leur statut du jour. La coche verte pointe à la main, la croix rouge annule le pointage.", "All participants with their status for the day. The green tick checks in by hand, the red cross cancels it.") },
      { id: "at-stats", target: "event-tab-stats", route: "/evenements/:eventId", title: L("Suivre la présence", "Follow attendance"), body: L("Dans l'onglet Statistiques : taux de présence, courbe des arrivées et tableau « Qui a pointé ».", "In the Statistics tab: attendance rate, arrivals curve and the “Who checked in” table.") },
    ],
  },
  {
    id: "participants",
    icon: "fas fa-users",
    title: L("Participants", "Participants"),
    summary: L("Rechercher, importer, ajouter et analyser les participants de tous les événements.", "Search, import, add and analyse the participants of all events."),
    steps: [
      { id: "pa-nav", target: "nav-participants", route: "/participants", title: L("Le menu Participants", "The Participants menu"), body: L("Trois entrées : la liste de toutes les personnes, l'ajout d'un participant, et les statistiques par année et par pays.", "Three entries: the list of all people, adding a participant, and statistics by year and country.") },
      { id: "pa-list", route: "/participants", center: true, title: L("La liste", "The list"), body: L("Filtrez par événement, rôle, pays, année et paiement, ou cherchez un nom, un e-mail, un téléphone. Le menu Actions permet d'importer une liste (CSV ou Excel) dans un événement.", "Filter by event, role, country, year and payment, or search a name, e-mail, phone. The Actions menu lets you import a list (CSV or Excel) into an event.") },
      { id: "pa-add", route: "/participants/nouveau", center: true, title: L("Ajouter un participant", "Add a participant"), body: L("Choisissez l'événement (liste avec recherche), saisissez l'identité, le rôle et le paiement. Les doublons d'e-mail et de téléphone sont refusés.", "Choose the event (searchable list), enter the identity, role and payment. Duplicate e-mails and phones are refused.") },
      { id: "pa-stats", route: "/participants/statistiques", center: true, title: L("Statistiques", "Statistics"), body: L("Répartition des participants par année, pays, genre et institution, avec la carte des villes.", "Participants by year, country, gender and institution, with the city map.") },
    ],
  },
  {
    id: "certificates",
    icon: "fas fa-award",
    title: L("Certificats", "Certificates"),
    summary: L("Générer les certificats d'un événement et les faire vérifier publiquement.", "Generate an event's certificates and let people verify them publicly."),
    steps: [
      { id: "ce-nav", target: "nav-certificates", route: "/certificats", title: L("Le menu Certificats", "The Certificates menu"), body: L("Choisissez un événement (liste avec recherche), vérifiez les participants, puis générez les certificats au format Word.", "Choose an event (searchable list), check the participants, then generate the certificates as Word files.") },
      { id: "ce-flow", route: "/certificats", center: true, title: L("Génération", "Generation"), body: L("Chaque certificat reçoit un code de vérification et un QR code. Toute personne peut vérifier un certificat sur la page publique « Vérifier » sans compte.", "Each certificate gets a verification code and a QR code. Anyone can verify a certificate on the public “Verify” page without an account.") },
      { id: "ce-event", target: "event-tab-certificates", route: "/evenements/:eventId", title: L("Les certificats émis", "Issued certificates"), body: L("Dans la fiche de l'événement, l'onglet Certificats liste ce qui a été émis, avec le statut valide ou révoqué.", "In the event page, the Certificates tab lists what was issued, with valid or revoked status.") },
    ],
  },
  {
    id: "documents",
    icon: "far fa-file-alt",
    title: L("Documents et paquets", "Documents and packages"),
    summary: L("Générer le paquet de documents d'un événement et gérer les modèles.", "Generate an event's document package and manage templates."),
    steps: [
      { id: "do-nav", target: "nav-documents", route: "/documents/generation", title: L("Le menu Documents", "The Documents menu"), body: L("Génération des paquets d'un événement, et (administrateur) gestion des modèles.", "Package generation for an event and (administrator) template management.") },
      { id: "do-gen", target: "nav-generation", route: "/documents/generation", title: L("Génération", "Generation"), body: L("Choisissez l'événement, le thème de préparation (PBO, Operatory, IEC), puis lancez la génération : programme, budget, accords, listes de présence, badges… remplis avec les données de l'événement.", "Choose the event and the preparation theme (PBO, Operatory, IEC), then start generation: programme, budget, agreements, attendance lists, badges… filled with the event data.") },
      { id: "do-submit", route: "/documents/generation", center: true, title: L("Soumettre au contrôle", "Submit for review"), body: L("Une fois le paquet généré, vous choisissez un contrôleur de procédure et le soumettez. Le circuit est ensuite suivi dans Contrôleur de procédure et Validation finale.", "Once the package is generated, choose a procedure reviewer and submit it. The flow is then followed in Procedure reviewer and Final validation.") },
    ],
  },
  {
    id: "workflow",
    icon: "fas fa-tasks",
    title: L("Contrôle et validation", "Review and validation"),
    summary: L("Le circuit d'approbation d'un paquet : contrôle de procédure, validation finale, livraison.", "A package's approval flow: procedure review, final validation, delivery."),
    steps: [
      { id: "wf-controle", target: "nav-workflow-controle", route: "/workflow/controle", title: L("Contrôleur de procédure", "Procedure reviewer"), body: L("« À contrôler » liste les paquets qui vous sont assignés ; « Historique » ceux déjà traités. Ouvrez un paquet pour approuver ou rejeter chaque fichier, avec un commentaire.", "“To review” lists the packages assigned to you; “History” the ones already handled. Open a package to approve or reject each file, with a comment.") },
      { id: "wf-validation", target: "nav-workflow-validation", route: "/workflow/validation", title: L("Validation finale", "Final validation"), body: L("Trois listes : « En attente de validation », « Prêts pour livraison » et « Historique ». Le validateur approuve ou rejette le paquet complet.", "Three lists: “Awaiting validation”, “Ready for delivery” and “History”. The validator approves or rejects the whole package.") },
      { id: "wf-delivery", route: "/workflow/validation/livraison", center: true, title: L("Livraison", "Delivery"), body: L("Un paquet approuvé est envoyé au contact national par e-mail avec un lien de téléchargement. Chaque étape est tracée et notifie la personne suivante.", "An approved package is e-mailed to the national contact with a download link. Each step is traced and notifies the next person.") },
      { id: "wf-deadlines", route: "/workflow/validation", center: true, title: L("Échéances", "Deadlines"), body: L("Chaque phase a un délai (3 à 7 jours) ; au-delà, le paquet est marqué « En retard ». Les délais se règlent dans workflow_deadlines.py.", "Each phase has a deadline (3 to 7 days); after that the package is marked “Overdue”. Deadlines are set in workflow_deadlines.py.") },
    ],
  },
  {
    id: "notifications",
    icon: "fas fa-bell",
    title: L("Notifications et audit", "Notifications and audit"),
    summary: L("Être prévenu des actions importantes et retrouver qui a fait quoi.", "Get alerted of important actions and find who did what."),
    steps: [
      { id: "no-bell", target: "header-notifications", route: "/dashboard", title: L("La cloche", "The bell"), body: L("Un badge rouge clignotant indique les notifications non lues. Cliquez sur une notification pour l'ouvrir (elle est alors lue). « Tout marquer lu » vide la liste. Autorisez aussi les notifications du système pour les recevoir hors de l'onglet.", "A blinking red badge shows unread notifications. Click one to open it (it is then read). “Mark all read” empties the list. Also allow system notifications to receive them outside the tab.") },
      { id: "no-page", route: "/notifications", center: true, title: L("La page Notifications", "The Notifications page"), body: L("L'historique complet, avec filtre « Non lues ». Les actions répétées (pointages, inscriptions) sont regroupées : « 12 présents pointés ».", "The full history, with an “Unread” filter. Repeated actions (check-ins, registrations) are grouped: “12 present checked in”.") },
      { id: "no-audit", target: "nav-admin", route: "/admin/audit", adminOnly: true, title: L("Le journal d'audit", "The audit log"), body: L("Administration → Audit : qui a fait quoi, quand et sur quoi (connexions, exports, circuit des paquets, catalogue, pointages…), avec recherche.", "Administration → Audit: who did what, when and on what (sign-ins, exports, package flow, catalogue, check-ins…), with search.") },
    ],
  },
  {
    id: "admin",
    icon: "fas fa-cogs",
    title: L("Administration", "Administration"),
    summary: L("Utilisateurs et rôles, types de paquets, audit.", "Users and roles, package types, audit."),
    steps: [
      { id: "ad-nav", target: "nav-admin", route: "/admin/utilisateurs", adminOnly: true, title: L("Le menu Administration", "The Administration menu"), body: L("Réservé aux administrateurs : utilisateurs, types de paquets et journal d'audit.", "Administrators only: users, package types and the audit log.") },
      { id: "ad-users", route: "/admin/utilisateurs", adminOnly: true, center: true, title: L("Utilisateurs", "Users"), body: L("Créez des comptes, attribuez les rôles (administrateur, support administratif, contrôle de procédure, validateur), activez ou désactivez un compte, renvoyez une invitation.", "Create accounts, assign roles (administrator, administrative support, procedure review, validator), enable or disable an account, resend an invitation.") },
      { id: "ad-types", route: "/admin/referentiels/types-paquets", adminOnly: true, center: true, title: L("Types de paquets", "Package types"), body: L("Les types d'activité (Op S, PBO S, IEC S, cours…) et leurs paquets de modèles : import d'un ZIP, activation d'une version, suppression.", "Activity types (Op S, PBO S, IEC S, courses…) and their template bundles: ZIP import, version activation, deletion.") },
    ],
  },
];

export const TOURS: TourDef[] = TOUR_DEFS;

/** Visite générale : l'ancien tutoriel, présenté comme un parcours comme les autres. */
export const OVERVIEW_TOUR_ID = "overview";

export function getTour(tourId: string): TourDef | null {
  return TOURS.find((tour) => tour.id === tourId) ?? null;
}

export function getTutorialSteps(isAdmin: boolean, tourId: string = OVERVIEW_TOUR_ID): TutorialStepConfig[] {
  const steps = tourId === OVERVIEW_TOUR_ID ? TUTORIAL_STEPS : (getTour(tourId)?.steps ?? TUTORIAL_STEPS);
  return steps.filter((step) => !step.adminOnly || isAdmin);
}
