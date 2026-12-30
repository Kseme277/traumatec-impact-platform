import type { NavItemDef } from "../config/navByRole";

export function buildNavItemDefs(t: (key: string) => string): NavItemDef[] {
  return [
    {
      id: "dashboard",
      icon: <i className="nav-icon fas fa-home" />,
      name: t("nav.dashboard"),
      path: "/dashboard",
      tourId: "nav-dashboard",
      roles: ["administrateur", "support_administratif", "controle_procedure", "validateur"],
    },
    {
      id: "events",
      icon: <i className="nav-icon fas fa-calendar-alt" />,
      name: t("nav.events"),
      tourId: "nav-events",
      roles: ["administrateur", "support_administratif"],
      subItems: [
        { name: t("nav.allEvents"), path: "/evenements", roles: ["administrateur", "support_administratif"] },
        { name: t("nav.createEvent"), path: "/evenements/nouveau", roles: ["administrateur"] },
      ],
    },
    {
      id: "participants",
      icon: <i className="nav-icon fas fa-users" />,
      name: t("nav.participants"),
      tourId: "nav-participants",
      roles: ["administrateur", "support_administratif"],
      subItems: [
        { name: t("nav.allParticipants"), path: "/participants", roles: ["administrateur", "support_administratif"] },
        { name: t("nav.addParticipant"), path: "/participants/nouveau", roles: ["administrateur", "support_administratif"] },
        { name: t("nav.participantsStats"), path: "/participants/statistiques", roles: ["administrateur", "support_administratif"] },
      ],
    },
    {
      id: "certificates",
      icon: <i className="nav-icon fas fa-award" />,
      name: t("nav.certificates"),
      path: "/certificats",
      tourId: "nav-certificates",
      roles: ["administrateur", "support_administratif"],
    },
    {
      id: "documents",
      icon: <i className="nav-icon far fa-file-alt" />,
      name: t("nav.documents"),
      tourId: "nav-documents",
      roles: ["administrateur", "support_administratif"],
      subItems: [
        {
          name: t("nav.templates"),
          path: "/documents/templates",
          roles: ["administrateur"],
        },
        {
          name: t("nav.generation"),
          path: "/documents/generation",
          tourId: "nav-generation",
          roles: ["administrateur", "support_administratif"],
        },
      ],
    },
    {
      id: "workflow-controle",
      tourId: "nav-workflow-controle",
      icon: <i className="nav-icon fas fa-clipboard-check" />,
      name: t("nav.workflowControle"),
      roles: ["administrateur", "controle_procedure"],
      subItems: [
        { name: t("workflow.navToReview"), path: "/workflow/controle", roles: ["administrateur", "controle_procedure"] },
        { name: t("workflow.queueHistory"), path: "/workflow/controle/historique", roles: ["administrateur", "controle_procedure"] },
      ],
    },
    {
      id: "workflow-validation",
      tourId: "nav-workflow-validation",
      icon: <i className="nav-icon fas fa-check-double" />,
      name: t("nav.workflowValidation"),
      roles: ["administrateur", "validateur"],
      subItems: [
        { name: t("workflow.navAwaiting"), path: "/workflow/validation", roles: ["administrateur", "validateur"] },
        { name: t("workflow.navDelivery"), path: "/workflow/validation/livraison", roles: ["administrateur", "validateur"] },
        { name: t("workflow.queueHistory"), path: "/workflow/validation/historique", roles: ["administrateur", "validateur"] },
      ],
    },
    {
      id: "users-readonly",
      icon: <i className="nav-icon fas fa-users" />,
      name: t("nav.users"),
      path: "/utilisateurs",
      roles: ["support_administratif"],
    },
    {
      id: "profile",
      icon: <i className="nav-icon fas fa-user" />,
      name: t("nav.profile"),
      path: "/profil",
      tourId: "nav-profile",
      roles: ["administrateur", "support_administratif", "controle_procedure", "validateur"],
    },
    {
      id: "docs",
      icon: <i className="nav-icon fas fa-book" />,
      name: t("nav.docs"),
      path: "/documentation",
      tourId: "nav-docs",
      roles: [],
      alwaysVisible: true,
    },
    {
      id: "admin",
      icon: <i className="nav-icon fas fa-cogs" />,
      name: t("nav.admin"),
      tourId: "nav-admin",
      roles: ["administrateur"],
      subItems: [
        { name: t("nav.users"), path: "/admin/utilisateurs", roles: ["administrateur"] },
        { name: t("nav.packageCatalog"), path: "/admin/referentiels/types-paquets", roles: ["administrateur"] },
        { name: t("nav.audit"), path: "/admin/audit", roles: ["administrateur"] },
        { name: t("nav.integrations"), path: "/admin/integrations", roles: ["administrateur"] },
        { name: t("nav.apiKeys"), path: "/admin/api-keys", roles: ["administrateur"] },
      ],
    },
  ];
}
