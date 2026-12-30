import { Navigate, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import HelpTipAlert from "../components/common/HelpTipAlert";
import WorkflowQueueList from "../features/workflow/WorkflowQueueList";
import { useQueueView } from "../features/workflow/useQueueView";
import { fetchWorkflowQueue } from "../api/workflow";
import { ApiError } from "../api/client";
import { usePagination } from "../hooks/usePagination";
import { useTranslation } from "../i18n/useTranslation";
import { useTipSWR } from "../lib/swr";

const WORKFLOW_QUEUE_PAGE_SIZE = 8;

export default function WorkflowControlePage({ scope = "pending" }: { scope?: "pending" | "history" }) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const legacyJobId = searchParams.get("job");
  const queueScope = scope;

  const { data, isLoading, error } = useTipSWR(
    ["workflow-queue", "controle", queueScope] as const,
    (token) => fetchWorkflowQueue(token, "controle", 200, queueScope),
  );

  const queue = data ?? [];
  const loading = isLoading && !data;
  const errorMessage = error
    ? error instanceof ApiError
      ? error.message
      : t("common.error")
    : null;

  const { view, controls, resetKey } = useQueueView(queue);
  const queuePagination = usePagination(view, WORKFLOW_QUEUE_PAGE_SIZE, `controle-${queueScope}-${resetKey}`);

  if (legacyJobId) {
    return <Navigate to={`/workflow/controle/${legacyJobId}`} replace />;
  }

  return (
    <>
      <PageMeta title={t("nav.workflowControle")} description={t("workflow.controleDesc")} />
      <AdminBreadcrumb pageTitle={queueScope === "history" ? t("workflow.queueHistory") : t("workflow.queueControle")} />

      {errorMessage ? (
        <div className="mb-4">
          <HelpTipAlert variant="error" title={t("common.error")} message={errorMessage} />
        </div>
      ) : null}

      <Card title={queueScope === "history" ? t("workflow.queueHistory") : t("workflow.queueControle")}>
        {controls}
        <WorkflowQueueList
          items={view}
          loading={loading}
          emptyTitle={t("ux.workflowEmptyTitle")}
          emptyMessage={
            queueScope === "history" ? t("workflow.historyEmpty") : t("ux.workflowEmptyControle")
          }
          basePath="/workflow/controle"
          pagination={queuePagination}
          t={t}
        />
      </Card>
    </>
  );
}
