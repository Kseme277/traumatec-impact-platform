import type { RoleUtilisateur } from "../features/auth/types";

export interface SearchEntry {
  id: string;
  title: string;
  subtitle?: string;
  path: string;
  keywords: string[];
  category: string;
  adminOnly?: boolean;
  roles?: RoleUtilisateur[];
}

export const SEARCH_ENTRIES: SearchEntry[] = [
  {
    id: "dashboard",
    title: "Tableau de bord",
    subtitle: "Vue d'ensemble TIP",
    path: "/dashboard",
    category: "Navigation",
    keywords: ["accueil", "home", "dashboard", "stats"],
  },
  {
    id: "predictions",
    title: "Prédictions ML",
    subtitle: "Risque budgétaire et affluence",
    path: "/predictions",
    category: "Navigation",
    keywords: ["predictions", "prédictions", "analytics", "ml", "budget", "risque", "affluence", "machine learning"],
    roles: ["administrateur"],
  },
  {
    id: "documentation",
    title: "Documentation",
    subtitle: "Guide de l'application et visites guidées interactives",
    path: "/documentation",
    category: "Navigation",
    keywords: ["documentation", "aide", "guide", "tutoriel", "visite guidée", "tour", "help", "manuel"],
  },
  {
    id: "notifications",
    title: "Notifications",
    subtitle: "Alertes fin de génération DocGen",
    path: "/notifications",
    category: "Navigation",
    keywords: ["notifications", "alertes", "jobs", "rq", "redis", "docgen"],
  },
  {
    id: "evenements",
    title: "Événements",
    subtitle: "Liste et import Projects.xlsx",
    path: "/evenements",
    category: "Événements",
    keywords: ["events", "projects", "excel", "import"],
    roles: ["administrateur", "support_administratif"],
  },
  {
    id: "evenement-nouveau",
    title: "Nouvel événement",
    subtitle: "Créer un nouveau dossier événement",
    path: "/evenements/nouveau",
    category: "Événements",
    keywords: ["créer", "ajouter", "event"],
    roles: ["administrateur"],
  },
  {
    id: "participants",
    title: "Participants",
    subtitle: "Liste, fiches, import et badges",
    path: "/participants",
    category: "Participants",
    keywords: ["participants", "inscrits", "badges", "présence", "scan"],
    roles: ["administrateur", "support_administratif"],
  },
  {
    id: "certificats",
    title: "Certificats",
    subtitle: "Génération et suivi des certificats",
    path: "/certificats",
    category: "Certificats",
    keywords: ["certificats", "attestations", "vérification"],
    roles: ["administrateur", "support_administratif"],
  },
  {
    id: "workflow-controle",
    title: "Contrôle procédure",
    subtitle: "Paquets à vérifier",
    path: "/workflow/controle",
    category: "Workflow",
    keywords: ["contrôle", "procédure", "reviewer", "workflow", "paquet"],
    roles: ["administrateur", "controle_procedure"],
  },
  {
    id: "workflow-validation",
    title: "Validation finale",
    subtitle: "Paquets à valider et envoyer",
    path: "/workflow/validation",
    category: "Workflow",
    keywords: ["validation", "validateur", "envoi", "workflow", "paquet"],
    roles: ["administrateur", "validateur"],
  },
  {
    id: "templates",
    title: "Templates documentaires",
    subtitle: "Paquets, certificats et profils",
    path: "/documents/templates",
    category: "Documents",
    keywords: ["templates", "catalog", "paquets", "certificats", "word"],
    roles: ["administrateur"],
  },
  {
    id: "generation",
    title: "Génération documents",
    subtitle: "Produire les paquets et certificats",
    path: "/documents/generation",
    category: "Documents",
    keywords: ["docgen", "générer", "zip", "pdf", "export"],
    roles: ["administrateur", "support_administratif"],
  },
  {
    id: "profil",
    title: "Mon profil",
    subtitle: "Informations personnelles",
    path: "/profil",
    category: "Compte",
    keywords: ["profile", "compte", "email"],
  },
  {
    id: "admin-users",
    title: "Utilisateurs",
    subtitle: "Administration des comptes invités",
    path: "/admin/utilisateurs",
    category: "Administration",
    keywords: ["admin", "users", "invitation"],
    adminOnly: true,
  },
  {
    id: "admin-package-catalog",
    title: "Catégories et types de paquets",
    subtitle: "Référentiel des types documentaires",
    path: "/admin/referentiels/types-paquets",
    category: "Administration",
    keywords: ["paquet", "type", "catégorie", "cours", "séminaire", "faculty", "templates"],
    adminOnly: true,
  },
  {
    id: "admin-user-new",
    title: "Inviter un utilisateur",
    path: "/admin/utilisateurs/nouveau",
    category: "Administration",
    keywords: ["inviter", "créer", "admin"],
    adminOnly: true,
  },
  {
    id: "admin-audit",
    title: "Journal d'audit",
    subtitle: "Logs système et exports",
    path: "/admin/audit",
    category: "Administration",
    keywords: ["audit", "logs", "journal", "export", "minio", "trace"],
    adminOnly: true,
  },
  {
    id: "assistant",
    title: "Assistant d'actions",
    subtitle: "Commandes en langage naturel",
    path: "/dashboard",
    category: "Actions",
    keywords: ["assistant", "commande", "bot", "ia", "génère", "paquet", "bloque"],
  },
];

export function filterSearchEntries(
  query: string,
  entries: SearchEntry[],
  options?: { adminOnly?: boolean; hasRole?: (role: RoleUtilisateur) => boolean },
): SearchEntry[] {
  const normalized = query.trim().toLowerCase();
  const hasRole = options?.hasRole;
  const visible = entries.filter((entry) => {
    if (entry.adminOnly && !options?.adminOnly) return false;
    if (entry.roles?.length && hasRole && !options?.adminOnly) {
      return entry.roles.some((role) => hasRole(role));
    }
    return true;
  });

  if (!normalized) {
    return visible.slice(0, 8);
  }

  return visible
    .filter((entry) => {
      const haystack = [entry.title, entry.subtitle ?? "", entry.category, ...entry.keywords]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    })
    .slice(0, 8);
}
