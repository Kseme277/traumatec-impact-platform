import { Link } from "react-router";
import Badge from "../../components/ui/badge/Badge";
import Card from "../../components/adminlte/Card";
import SpinnerLoader from "../../components/common/SpinnerLoader";
import { fetchRecentGenerationJobs } from "../../api/docgen";
import { jobStatusColor, jobStatusLabel } from "../documents/types";
import { workflowStatusLabel } from "../auth/types";
import { workflowStatusBadgeColor } from "../documents/workflowStatusVisual";
import { useTranslation } from "../../i18n/useTranslation";
import type { WorkflowStatus } from "../documents/types";
import { useTipSWR } from "../../lib/swr";

interface RecentGenerationsPanelProps {
  scope?: "mine" | "platform";
  limit?: number;
}

export default function RecentGenerationsPanel({ scope = "platform", limit = 8 }: RecentGenerationsPanelProps) {
  const { t, localeTag } = useTranslation();

  const { data, isLoading } = useTipSWR(
    ["recent-generations", scope, limit] as const,
    async (token) => {
      try {
        return await fetchRecentGenerationJobs(token, limit, scope === "platform");
      } catch {
        return [];
      }
    },
  );

  const items = data ?? [];
  const loading = isLoading && !data;

  return (
    <Card
      title={t("dashboard.recentPackages")}
      noPadding={!loading && items.length > 0}
      footer={
        <Link to="/documents/generation" className="mr-auto">
          {t("dashboard.viewAllGenerations")} <i className="fas fa-arrow-right ml-1" />
        </Link>
      }
    >
      {loading ? (
        <SpinnerLoader message={t("common.loading")} />
      ) : items.length === 0 ? (
        <div className="text-center text-muted py-4">
          <i className="fas fa-file-archive fa-2x mb-2 d-block" />
          <p className="mb-0">{t("dashboard.noRecentPackages")}</p>
        </div>
      ) : (
        <ul className="list-group list-group-flush">
          {items.map((item) => (
            <li key={item.id} className="list-group-item">
              <Link
                to={`/documents/generation?event=${item.event_id}`}
                className="d-flex flex-wrap align-items-center justify-content-between"
              >
                <div className="flex-grow-1 mr-2" style={{ minWidth: 0 }}>
                  <div className="font-weight-bold text-truncate">
                    {item.event_title ?? t("notifications.unknownEvent")}
                  </div>
                  <small className="text-muted">
                    {new Date(item.completed_at ?? item.created_at).toLocaleString(localeTag)}
                    {item.zip_filename ? ` · ${item.zip_filename}` : ""}
                  </small>
                </div>
                <div className="d-flex flex-wrap align-items-center" style={{ gap: ".25rem" }}>
                  <Badge color={jobStatusColor(item.status as "queued" | "running" | "completed" | "failed")} size="sm">
                    {jobStatusLabel(item.status as "queued" | "running" | "completed" | "failed", t)}
                  </Badge>
                  {item.workflow_status ? (
                    <Badge color={workflowStatusBadgeColor(item.workflow_status as WorkflowStatus)} size="sm">
                      {workflowStatusLabel(item.workflow_status as WorkflowStatus, t)}
                    </Badge>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
