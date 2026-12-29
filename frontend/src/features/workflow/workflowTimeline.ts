import type { WorkflowStep } from "../../api/workflow";
import type { TimelineItem } from "../../components/adminlte/Timeline";

/** Convertit l'historique du workflow d'un paquet en items du widget Timeline (plus récent en premier). */
export function workflowStepsToTimeline(
  history: WorkflowStep[],
  t: (key: string) => string,
  localeTag: string,
): TimelineItem[] {
  return [...history]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((step) => {
      const at = new Date(step.created_at);
      const action = step.action.toLowerCase();
      let icon = "fas fa-comment";
      let color: TimelineItem["color"] = "yellow";
      let title = `${step.step} · ${step.action}`;
      if (action === "delivery_sent") {
        icon = "fas fa-envelope";
        color = "blue";
        title = t("widgets.tlDelivered");
      } else if (action === "submit") {
        icon = "fas fa-paper-plane";
        color = "blue";
        title = t("widgets.tlSubmitted");
      } else if (action === "assign_reviewer") {
        icon = "fas fa-user-check";
        color = "teal";
        title = t("widgets.tlAssigned");
      } else if (action === "complete") {
        icon = "fas fa-clipboard-check";
        color = "green";
        title = t("widgets.tlControlled");
      } else if (action === "validator_approve" || step.step === "approved") {
        icon = "fas fa-check-double";
        color = "green";
        title = t("widgets.tlValidated");
      } else if (action.includes("reject") && !step.step.endsWith("file_review")) {
        icon = "fas fa-times";
        color = "red";
        title = t("widgets.tlRejected");
      } else if (step.step.endsWith("file_review")) {
        icon = "fas fa-file-alt";
        color = action.includes("reject") ? "red" : action.includes("approv") ? "green" : "yellow";
        title = `${t("widgets.tlFileReview")} · ${step.action}`;
      } else if (action === "comment" || action === "remark") {
        title = t("widgets.tlRemark");
      }
      return {
        id: step.id,
        date: at.toLocaleDateString(localeTag, { day: "numeric", month: "short", year: "numeric" }),
        time: at.toLocaleTimeString(localeTag, { hour: "2-digit", minute: "2-digit" }),
        icon,
        color,
        title,
        actor: step.actor_name ?? t("widgets.tlSystem"),
        body: action === "delivery_sent" ? deliveryBody(step.comment) : step.comment?.trim() || undefined,
      };
    });
}

function deliveryBody(comment: string | null): string | undefined {
  if (!comment) return undefined;
  try {
    const data = JSON.parse(comment) as { to?: string; subject?: string };
    return [data.to, data.subject].filter(Boolean).join(" — ") || undefined;
  } catch {
    return comment;
  }
}
