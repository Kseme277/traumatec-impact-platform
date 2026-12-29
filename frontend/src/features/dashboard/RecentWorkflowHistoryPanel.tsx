import { Link } from "react-router";
import Badge from "../../components/ui/badge/Badge";
import Card from "../../components/adminlte/Card";
import { fetchWorkflowQueue } from "../../api/workflow";
import { workflowStatusLabel } from "../auth/types";
import { workflowStatusBadgeColor } from "../documents/workflowStatusVisual";
import { formatWorkflowPackageTitle } from "../workflow/workflowPackageTitle";
import { useTranslation } from "../../i18n/useTranslation";
import type { WorkflowStatus } from "../documents/types";
import { useTipSWR } from "../../lib/swr";

interface RecentWorkflowHistoryPanelProps {
  role: "controle" | "validateur";
  limit?: number;
}

export default function RecentWorkflowHistoryPanel({
  role,
  limit = 8,
}: RecentWorkflowHistoryPanelProps) {
  const { t, localeTag } = useTranslation();

  const { data, isLoading } = useTipSWR(
    ["workflow-queue", role, "history", limit] as const,
    async (token) => {
      try {
        return await fetchWorkflowQueue(token, role, limit, "history");
      } catch {
        return [];
      }
    },
  );

  const items = data ?? [];
  const loading = isLoading && !data;
  const queuePath = role === "validateur" ? "/workflow/validation" : "/workflow/controle";

  return (
    <Card
      title={t("dashboard.recentWorkflowHistory")}
      noPadding={!loading && items.length > 0}
      footer={
        <Link to={`${queuePath}?scope=history`}>
          {t("dashboard.viewAllHistory")} <i className="fas fa-arrow-right ml-1" />
        </Link>
      }
    >
      <p className="text-muted small px-3 pt-2 mb-0">{t("dashboard.recentWorkflowHistoryDesc")}</p>
      {loading ? (
        <p className="py-4 text-center text-muted mb-0">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="text-center text-muted py-4">
          <i className="fas fa-history fa-2x mb-2 d-block" />
          <p className="mb-0">{t("dashboard.noWorkflowHistory")}</p>
        </div>
      ) : (
        <ul className="list-group list-group-flush">
          {items.map((item) => (
            <li key={item.id} className="list-group-item">
              <Link
                to={`${queuePath}/${item.id}`}
                className="d-flex flex-wrap align-items-center justify-content-between"
              >
                <div className="flex-grow-1 mr-2">
                  <div className="font-weight-bold text-truncate">
                    {formatWorkflowPackageTitle(item.project_number, item.event_title)}
                  </div>
                  <small className="text-muted">
                    {item.completed_at
                      ? new Date(item.completed_at).toLocaleString(localeTag)
                      : item.phase_due_at
                        ? `${t("workflow.deadline")}: ${new Date(item.phase_due_at).toLocaleString(localeTag)}`
                        : ""}
                  </small>
                </div>
                <Badge color={workflowStatusBadgeColor(item.workflow_status as WorkflowStatus)} size="sm">
                  {workflowStatusLabel(item.workflow_status as WorkflowStatus, t)}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
