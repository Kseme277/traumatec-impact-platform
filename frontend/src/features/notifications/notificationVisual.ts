import type { TipNotification } from "../../api/notifications";

export type NotificationVisual = {
  /** Classe de couleur de texte Bootstrap (text-danger…). */
  colorClass: string;
  /** Classe de fond Bootstrap (bg-danger…). */
  bgClass: string;
  /** Classes Font Awesome 5. */
  iconClass: string;
};

export function notificationVisual(type: TipNotification["type"]): NotificationVisual {
  if (type.startsWith("security.")) {
    return { colorClass: "text-danger", bgClass: "bg-danger", iconClass: "fas fa-shield-alt" };
  }
  if (type.startsWith("registration.")) {
    return { colorClass: "text-info", bgClass: "bg-info", iconClass: "fas fa-user-plus" };
  }
  if (type.startsWith("attendance.")) {
    return { colorClass: "text-success", bgClass: "bg-success", iconClass: "fas fa-user-check" };
  }
  if (type.includes("failed") || type.includes("rejected")) {
    return { colorClass: "text-danger", bgClass: "bg-danger", iconClass: "fas fa-times-circle" };
  }
  if (type.includes("completed") || type.includes("approved")) {
    return { colorClass: "text-success", bgClass: "bg-success", iconClass: "fas fa-check-circle" };
  }
  if (type.includes("workflow") || type.includes("assigned")) {
    return { colorClass: "text-info", bgClass: "bg-info", iconClass: "fas fa-tasks" };
  }
  return { colorClass: "text-warning", bgClass: "bg-warning", iconClass: "fas fa-bell" };
}
