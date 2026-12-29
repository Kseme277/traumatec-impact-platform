import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import HelpTipAlert from "../components/common/HelpTipAlert";
import WorkflowProcessGuide from "../features/workflow/WorkflowProcessGuide";
import WorkflowQueueList from "../features/workflow/WorkflowQueueList";
import { useQueueView } from "../features/workflow/useQueueView";
import { fetchWorkflowQueue } from "../api/workflow";
import { ApiError } from "../api/client";
import { usePagination } from "../hooks/usePagination";
import { useTranslation } from "../i18n/useTranslation";
import { useTipSWR } from "../lib/swr";

const WORKFLOW_QUEUE_PAGE_SIZE = 8;

export default function WorkflowControlePage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const legacyJobId = searchParams.get("job");
  const initialScope = searchParams.get("scope") === "history" ? "history" : "pending";
  const [queueScope, setQueueScope] = useState<"pending" | "history">(initialScope);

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

  useEffect(() => {
    setQueueScope(searchParams.get("scope") === "history" ? "history" : "pending");
  }, [searchParams]);

  const { view, controls, resetKey } = useQueueView(queue);
  const queuePagination = usePagination(view, WORKFLOW_QUEUE_PAGE_SIZE, `controle-${queueScope}-${resetKey}`);

  if (legacyJobId) {
    return <Navigate to={`/workflow/controle/${legacyJobId}`} replace />;
  }

  return (
    <>
      <PageMeta title={t("nav.workflowControle")} description={t("workflow.controleDesc")} />
      <AdminBreadcrumb pageTitle={t("nav.workflowControle")} />

      <Card>
        <p className="text-muted">{t("workflow.controleDesc")}</p>
        <WorkflowProcessGuide role="controle" />
      </Card>

      {errorMessage ? (
        <div className="mb-4">
          <HelpTipAlert variant="error" title={t("common.error")} message={errorMessage} />
        </div>
      ) : null}

      <Card title={t("workflow.queueControle")}>
        <ul className="nav nav-tabs mb-3">
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link ${queueScope === "pending" ? "active" : ""}`}
              onClick={() => setQueueScope("pending")}
            >
              {t("workflow.queuePending")}
            </button>
          </li>
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link ${queueScope === "history" ? "active" : ""}`}
              onClick={() => setQueueScope("history")}
            >
              {t("workflow.queueHistory")}
            </button>
          </li>
        </ul>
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
