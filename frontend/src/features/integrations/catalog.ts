import type { ProviderId } from "../../api/integrations";

export type LocalizedText = { fr: string; en: string };

export interface CatalogEntry {
  id: string;
  name: string;
  icon: string;
  /** Logo de la marque (SVG, dossier public/images/integrations). */
  logo: string;
  color: string;
  description: LocalizedText;
  /** Fournisseur déjà fonctionnel côté serveur ; sinon « bientôt ». */
  provider?: ProviderId;
}

const L = (fr: string, en: string): LocalizedText => ({ fr, en });

export const CATALOG: CatalogEntry[] = [
  { id: "moodle", logo: "/images/integrations/moodle.svg", provider: "moodle", name: "Moodle", icon: "fas fa-graduation-cap", color: "#f98012", description: L("Inscrivez les participants à un cours en ligne et suivez l'achèvement et les notes.", "Enrol participants in an online course and follow completion and grades.") },
  { id: "surveymonkey", logo: "/images/integrations/surveymonkey.svg", provider: "surveymonkey", name: "SurveyMonkey", icon: "fas fa-poll", color: "#00bf6f", description: L("Envoyez l'évaluation de l'événement et mesurez la satisfaction des participants.", "Send the event evaluation and measure participant satisfaction.") },
  { id: "google-meet", logo: "/images/integrations/googlemeet.svg", name: "Google Meet", icon: "fas fa-video", color: "#1a73e8", description: L("Créez un lien de visioconférence pour les sessions à distance d'un événement.", "Create a video-conference link for an event's remote sessions.") },
  { id: "zoom", logo: "/images/integrations/zoom.svg", name: "Zoom", icon: "fas fa-camera", color: "#2d8cff", description: L("Planifiez des webinaires Zoom et importez la liste de présence.", "Schedule Zoom webinars and import the attendance list.") },
  { id: "teams", logo: "/images/integrations/microsoftteams.svg", name: "Microsoft Teams", icon: "fab fa-microsoft", color: "#5059c9", description: L("Réunions Teams pour les formations à distance et rapports de participation.", "Teams meetings for remote training and participation reports.") },
  { id: "google-forms", logo: "/images/integrations/googleforms.svg", name: "Google Forms", icon: "fab fa-google", color: "#7248b9", description: L("Alternative gratuite pour les évaluations : récupérez les réponses automatiquement.", "Free alternative for evaluations: collect responses automatically.") },
  { id: "whatsapp", logo: "/images/integrations/whatsapp.svg", name: "WhatsApp Business", icon: "fab fa-whatsapp", color: "#25d366", description: L("Envoyez badges, rappels et liens d'inscription par WhatsApp.", "Send badges, reminders and registration links over WhatsApp.") },
  { id: "slack", logo: "/images/integrations/slack.svg", name: "Slack", icon: "fab fa-slack", color: "#611f69", description: L("Recevez dans un canal les alertes importantes : paquets en retard, pointages, inscriptions.", "Get key alerts in a channel: overdue packages, check-ins, registrations.") },
  { id: "google-calendar", logo: "/images/integrations/googlecalendar.svg", name: "Google Calendar", icon: "far fa-calendar-alt", color: "#4285f4", description: L("Ajoutez les événements et les séances du programme aux agendas de l'équipe.", "Add events and programme sessions to the team's calendars.") },
];
