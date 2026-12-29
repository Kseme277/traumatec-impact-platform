/**
 * Palette sémantique des statistiques (couleurs pleines AdminLTE, identiques cartes et graphiques) :
 * info = totaux, success = présents / réussite, warning = en attente / e-mails manquants (texte sombre),
 * danger = absents / alertes, purple / orange / teal / pink = autres mesures, navy / ao = accents TIP.
 * Les classes CSS correspondantes sont `tip-bg-<nom>` (voir index.css).
 */
export const STAT = {
  info: "#17a2b8",
  success: "#28a745",
  warning: "#ffc107",
  danger: "#dc3545",
  primary: "#007bff",
  purple: "#6f42c1",
  orange: "#fd7e14",
  teal: "#20c997",
  pink: "#e83e8c",
  navy: "#0D416B",
  ao: "#95C125",
  secondary: "#6c757d",
} as const;

export type StatColor = keyof typeof STAT;

/** Fonds clairs (jaune, orange, teal, vert AO) : texte sombre #1f2d3d pour le contraste. */
export const DARK_TEXT_COLORS: ReadonlySet<StatColor> = new Set<StatColor>(["warning", "orange", "teal", "ao"]);

/** Couleur de graphique par genre / rôle (cohérente avec les cartes). */
export const GENDER_COLORS = { F: STAT.pink, M: STAT.primary, other: STAT.secondary } as const;
export const ROLE_COLORS: Record<string, string> = {
  participant: STAT.info,
  enseignant: STAT.purple,
  responsable: STAT.orange,
};
