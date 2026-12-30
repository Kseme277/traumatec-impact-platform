import { Link, Navigate, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import HelpTipAlert from "../components/common/HelpTipAlert";
import { useQueueView } from "../features/workflow/useQueueView";
import WorkflowQueueList from "../features/workflow/WorkflowQueueList";
import { fetchWorkflowQueue } from "../api/workflow";
import { ApiError } from "../api/client";
import { usePagination } from "../hooks/usePagination";
import { useTranslation } from "../i18n/useTranslation";
import { useTipSWR } from "../lib/swr";

const WORKFLOW_QUEUE_PAGE_SIZE = 10;

export type ValidationScope = "pending" | "delivery" | "history";

export default function WorkflowValidationPage({ scope = "pending" }: { scope?: ValidationScope }) {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const legacyJobId = searchParams.get("job");

  const { data, isLoading, error } = useTipSWR(
    ["workflow-queue", "validateur", scope] as const,
    (token) => fetchWorkflowQueue(token, "validateur", 200, scope),
  );

  const queue = data ?? [];
  const loading = isLoading && !data;
  const errorMessage = error
    ? error instanceof ApiError
      ? error.message
      : t("common.error")
    : null;

  const { view, controls, resetKey } = useQueueView(queue);
  const pagination = usePagination(view, WORKFLOW_QUEUE_PAGE_SIZE, `validation-${scope}-${resetKey}`);

  if (legacyJobId) {
    return <Navigate to={`/workflow/validation/${legacyJobId}`} replace />;
  }

  const title =
    scope === "delivery"
      ? t("workflow.queueDelivery")
      : scope === "history"
        ? t("workflow.queueHistory")
        : t("workflow.queueValidation");
  const emptyMessage =
    scope === "delivery"
      ? t("workflow.queueDeliveryEmpty")
      : scope === "history"
        ? t("workflow.historyEmpty")
        : t("workflow.queueValidationEmpty");

  return (
    <>
      <PageMeta title={`${t("nav.workflowValidation")} — ${title}`} description={t("workflow.validationDesc")} />
      <AdminBreadcrumb pageTitle={title} />

      {errorMessage ? (
        <div className="mb-4">
          <HelpTipAlert variant="error" title={t("common.error")} message={errorMessage} />
        </div>
      ) : null}

      <Card title={title}>
        {controls}
        <WorkflowQueueList
          items={view}
          loading={loading}
          emptyTitle={t("ux.workflowEmptyTitle")}
          emptyMessage={emptyMessage}
          emptyAction={
            scope === "pending" ? (
              <Link to="/workflow/controle" className="btn btn-sm btn-default">
                {t("nav.workflowControle")}
              </Link>
            ) : undefined
          }
          basePath="/workflow/validation"
          pagination={pagination}
          t={t}
        />
      </Card>
    </>
  );
}
