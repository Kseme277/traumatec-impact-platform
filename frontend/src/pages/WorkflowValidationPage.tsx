import { Link, Navigate, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import HelpTipAlert from "../components/common/HelpTipAlert";
import WorkflowProcessGuide from "../features/workflow/WorkflowProcessGuide";
import { useQueueView } from "../features/workflow/useQueueView";
import WorkflowQueueList from "../features/workflow/WorkflowQueueList";
import { fetchWorkflowQueue } from "../api/workflow";
import { ApiError } from "../api/client";
import { usePagination } from "../hooks/usePagination";
import { useTranslation } from "../i18n/useTranslation";
import { useTipSWR } from "../lib/swr";

const WORKFLOW_QUEUE_PAGE_SIZE = 8;

export default function WorkflowValidationPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const legacyJobId = searchParams.get("job");

  const { data, isLoading, error } = useTipSWR(
    ["workflow-queue", "validateur"] as const,
    async (token) => {
      const [pending, delivery] = await Promise.all([
        fetchWorkflowQueue(token, "validateur", 200, "pending"),
        fetchWorkflowQueue(token, "validateur", 200, "delivery"),
      ]);
      return { pending, delivery };
    },
  );

  const queue = data?.pending ?? [];
  const deliveryQueue = data?.delivery ?? [];
  const loading = isLoading && !data;
  const errorMessage = error
    ? error instanceof ApiError
      ? error.message
      : t("common.error")
    : null;

  const pendingView = useQueueView(queue);
  const deliveryView = useQueueView(deliveryQueue);
  const pendingPagination = usePagination(pendingView.view, WORKFLOW_QUEUE_PAGE_SIZE, `pending-${pendingView.resetKey}`);
  const deliveryPagination = usePagination(deliveryView.view, WORKFLOW_QUEUE_PAGE_SIZE, `delivery-${deliveryView.resetKey}`);

  if (legacyJobId) {
    return <Navigate to={`/workflow/validation/${legacyJobId}`} replace />;
  }

  return (
    <>
      <PageMeta title={t("nav.workflowValidation")} description={t("workflow.validationDesc")} />
      <AdminBreadcrumb pageTitle={t("nav.workflowValidation")} />

      <Card>
        <p className="text-muted">{t("workflow.validationDesc")}</p>
        <WorkflowProcessGuide role="validateur" />
      </Card>

      {errorMessage ? (
        <div className="mb-4">
          <HelpTipAlert variant="error" title={t("common.error")} message={errorMessage} />
        </div>
      ) : null}

      <div className="row">
        <div className="col-xl-6">
          <Card title={t("workflow.queueValidation")}>
            {pendingView.controls}
            <WorkflowQueueList
              items={pendingView.view}
              loading={loading}
              emptyTitle={t("ux.workflowEmptyTitle")}
              emptyMessage={t("workflow.queueValidationEmpty")}
              emptyAction={
                <Link to="/workflow/controle" className="btn btn-sm btn-default">
                  {t("nav.workflowControle")}
                </Link>
              }
              basePath="/workflow/validation"
              pagination={pendingPagination}
              t={t}
            />
          </Card>
        </div>

        <div className="col-xl-6">
          <Card title={t("workflow.queueDelivery")} className="mb-4">
            {deliveryView.controls}
            <WorkflowQueueList
              items={deliveryView.view}
              loading={loading}
              emptyTitle={t("ux.workflowEmptyTitle")}
              emptyMessage={t("workflow.queueDeliveryEmpty")}
              basePath="/workflow/validation"
              pagination={deliveryPagination}
              t={t}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
