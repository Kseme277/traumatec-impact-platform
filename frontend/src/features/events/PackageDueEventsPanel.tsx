import { Link } from "react-router";
import Card from "../../components/adminlte/Card";
import Badge from "../../components/ui/badge/Badge";
import { useTranslation } from "../../i18n/useTranslation";
import { formatDateRangeFr } from "./eventDates";
import type { Evenement } from "./types";
import { getPackageGenerationUrgency, needsPackageGenerationHighlight } from "./packageGenerationUrgency";
import { workflowStatusBadgeColor } from "../documents/workflowStatusVisual";
import { workflowStatusLabel } from "../auth/types";
import type { WorkflowStatus } from "../documents/types";

interface PackageDueEventsPanelProps {
  events: Evenement[];
  className?: string;
  maxRows?: number;
}

export default function PackageDueEventsPanel({
  events,
  className = "",
  maxRows = 8,
}: PackageDueEventsPanelProps) {
  const { t } = useTranslation();
  const dueEvents = events.filter(needsPackageGenerationHighlight);

  if (dueEvents.length === 0) {
    return null;
  }

  const visible = dueEvents.slice(0, maxRows);
  const hiddenCount = dueEvents.length - visible.length;

  return (
    <Card
      className={className}
      bodyClassName="p-0"
      collapsible
      title={
        <>
          <i className="fas fa-exclamation-circle mr-2 text-warning" />
          {t("events.packageDuePanelTitle")}
          <Badge color="warning" size="sm">
            {dueEvents.length}
          </Badge>
        </>
      }
    >
      <ul className="list-group list-group-flush">
        {visible.map((event) => {
          const urgency = getPackageGenerationUrgency(event);
          return (
            <li key={event.id} className="list-group-item px-3 py-2">
              <Link to={`/evenements/${event.id}`} className="font-weight-bold d-block text-truncate" title={event.title}>
                {event.title}
              </Link>
              <div className="d-flex align-items-center justify-content-between small text-muted mt-1">
                <span className="text-truncate mr-2">{formatDateRangeFr(event.start_date, event.end_date)}</span>
                {event.latest_package_workflow ? (
                  <Badge color={workflowStatusBadgeColor(event.latest_package_workflow as WorkflowStatus)} size="sm">
                    {workflowStatusLabel(event.latest_package_workflow as WorkflowStatus, t)}
                  </Badge>
                ) : (
                  <Link to={`/documents/generation/${event.id}`}>
                    {urgency === "overdue" ? t("events.packageOverdueBadge") : t("events.packageDueBadge")} →
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hiddenCount > 0 && (
        <p className="small text-muted px-3 py-2 mb-0">
          {t("events.packageDueMore").replace("{count}", String(hiddenCount))}
        </p>
      )}
    </Card>
  );
}
