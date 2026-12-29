import { Link } from "react-router";
import Card from "../../components/adminlte/Card";
import Badge from "../../components/ui/badge/Badge";
import WorkflowFileReviewList from "./WorkflowFileReviewList";
import WorkflowHistoryPanel from "./WorkflowHistoryPanel";
import WorkflowPackageHeader from "./WorkflowPackageHeader";
import { useFileReviewSummary } from "./WorkflowFileReviewProgress";
import type { WorkflowState } from "../../api/workflow";

interface WorkflowValidationDetailPanelProps {
  state: WorkflowState;
  onApprove: () => void;
  onReject: () => void;
  onUpdated: (state: WorkflowState) => void;
  t: (key: string) => string;
}

export default function WorkflowValidationDetailPanel({
  state,
  onApprove,
  onReject,
  onUpdated,
  t,
}: WorkflowValidationDetailPanelProps) {
  const canReviewFiles = state.workflow_status === "under_final_validation";
  const { total, approved, rejected, allApproved } = useFileReviewSummary(state.files);

  return (
    <div>
      <WorkflowPackageHeader state={state} t={t} />

      {state.workflow_status === "approved" ? (
        <Card color="success" className="tip-delivery-card">
          <div className="d-flex flex-wrap align-items-center justify-content-between" style={{ gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <h3 className="h6 font-weight-bold mb-1">
                <i className="fas fa-check-circle text-success mr-2" />
                {t("workflow.deliveryTitle")}
              </h3>
              <p className="text-muted small mb-0">{t("workflow.deliveryHint")}</p>
            </div>
            <Link to={`/workflow/validation/${state.job_id}/envoyer`} className="btn btn-primary">
              <i className="fas fa-envelope mr-1" />
              {t("workflow.sendNational")}
            </Link>
          </div>
        </Card>
      ) : null}

      <Card
        title={t("workflow.filesTitle")}
        tools={
          total > 0 ? (
            <Badge color="light" size="sm">
              {approved + rejected} / {total} {t("workflow.filesReviewed")}
            </Badge>
          ) : undefined
        }
        footer={
          canReviewFiles ? (
            <div className="d-flex flex-wrap align-items-center justify-content-between" style={{ gap: 12 }}>
              <small className={allApproved ? "text-success" : "text-muted"} style={{ textAlign: "left" }}>
                {allApproved ? t("workflow.fileReviewComplete") : t("workflow.fileReviewRequired")}
              </small>
              <div>
                <button type="button" className="btn btn-outline-danger mr-2" onClick={onReject}>
                  <i className="fas fa-times mr-1" />
                  {t("workflow.rejectPackage")}
                </button>
                <button type="button" className="btn btn-primary" disabled={!allApproved} onClick={onApprove}>
                  <i className="fas fa-check mr-1" />
                  {t("workflow.approvePackage")}
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {canReviewFiles ? <p className="text-muted small mb-3">{t("workflow.selectFileHint")}</p> : null}
        <WorkflowFileReviewList
          jobId={state.job_id}
          files={state.files}
          canReview={canReviewFiles}
          onUpdated={onUpdated}
        />
      </Card>

      <WorkflowHistoryPanel history={state.history} />
    </div>
  );
}
