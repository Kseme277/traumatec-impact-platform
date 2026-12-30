import BackLink from "../components/common/BackLink";
import { useAuth } from "../context/AuthContext";
import { Navigate, useParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import SpinnerLoader from "../components/common/SpinnerLoader";
import WorkflowValidationDetailPanel from "../features/workflow/WorkflowValidationDetailPanel";
import {
  approveValidator,
  fetchWorkflowState,
  rejectValidator,
} from "../api/workflow";
import { getApiToken } from "../lib/apiToken";
import type { WorkflowState } from "../api/workflow";
import { ApiError } from "../api/client";
import { confirmAction, promptComment, showError, showSuccess } from "../lib/swal";
import { useTranslation } from "../i18n/useTranslation";
import { formatWorkflowPackageTitle } from "../features/workflow/workflowPackageTitle";
import { revalidateTipKeys, useTipSWR } from "../lib/swr";

export default function WorkflowValidationDetailPage() {
  const { jobId } = useParams();
  const { getToken } = useAuth();
  const { t } = useTranslation();

  const { data: state, isLoading, error, mutate } = useTipSWR(
    jobId ? (["workflow-state", jobId, "validation"] as const) : null,
    (token) => fetchWorkflowState(token, jobId!),
    {
      onError: async (err) => {
        if (err instanceof ApiError && err.status === 404) return;
        await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.error"));
      },
    },
  );

  const loading = isLoading && !state;
  const notFound = Boolean(error instanceof ApiError && error.status === 404);

  const patchState = (next: WorkflowState) => {
    void mutate(next, { revalidate: false });
  };

  if (!jobId) {
    return <Navigate to="/workflow/validation" replace />;
  }

  if (loading) {
    return <SpinnerLoader message={t("common.loading")} />;
  }

  if (notFound || !state) {
    return (
      <div className="py-5 text-center">
        <p className="text-muted">{t("workflow.packageNotFound")}</p>
        <BackLink to="/workflow/validation" className="btn btn-default mt-3">
          {t("workflow.backToQueue")}
        </BackLink>
      </div>
    );
  }

  async function handleApprove() {
    const confirmed = await confirmAction({
      title: t("confirm.approvePackageTitle"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
    });
    if (!confirmed.isConfirmed) return;
    try {
      const token = await getApiToken(getToken);
      const next = await approveValidator(token, jobId!);
      patchState(next);
      await revalidateTipKeys("workflow-queue", "workflow-stats");
      showSuccess(t("workflow.packageApproved"));
    } catch (err) {
      showError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }

  async function handleReject() {
    const prompt = await promptComment({
      title: t("confirm.rejectPackageTitle"),
      text: t("confirm.rejectPackageText"),
      placeholder: t("confirm.rejectReasonPlaceholder"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
    });
    if (!prompt.isConfirmed || !prompt.value) return;
    try {
      const token = await getApiToken(getToken);
      const next = await rejectValidator(token, jobId!, prompt.value);
      patchState(next);
      await revalidateTipKeys("workflow-queue", "workflow-stats");
      showSuccess(t("workflow.packageRejected"));
    } catch (err) {
      showError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }

  const packageTitle = formatWorkflowPackageTitle(state.project_number, state.event_title);

  return (
    <>
      <PageMeta
        title={`${packageTitle || t("nav.workflowValidation")} | TIP`}
        description={t("workflow.validationDesc")}
      />
      <AdminBreadcrumb
        pageTitle={packageTitle || t("workflow.packageDetail")}
        crumbs={[{ label: t("nav.workflowValidation"), to: "/workflow/validation" }]}
      />

      <div className="mb-3">
        <BackLink to="/workflow/validation" className="btn btn-sm btn-default">
          <i className="fas fa-arrow-left mr-1" />
          {t("workflow.backToQueue")}
        </BackLink>
      </div>

      <WorkflowValidationDetailPanel
        state={state}
        onApprove={() => void handleApprove()}
        onReject={() => void handleReject()}
        onUpdated={patchState}
        t={t}
      />
    </>
  );
}
