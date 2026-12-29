import Card from "../../components/adminlte/Card";
import Badge from "../../components/ui/badge/Badge";
import Select from "../../components/form/Select";
import WorkflowFileReviewList from "./WorkflowFileReviewList";
import WorkflowHistoryPanel from "./WorkflowHistoryPanel";
import WorkflowPackageHeader from "./WorkflowPackageHeader";
import { useFileReviewSummary } from "./WorkflowFileReviewProgress";
import type { Utilisateur } from "../auth/types";
import type { WorkflowState } from "../../api/workflow";

interface WorkflowControleDetailPanelProps {
  state: WorkflowState;
  reviewers: Utilisateur[];
  validators: Utilisateur[];
  assigneeId: string;
  validatorId: string;
  onAssigneeChange: (value: string) => void;
  onValidatorChange: (value: string) => void;
  onAssign: () => void;
  onComplete: () => void;
  onReject: () => void;
  onUpdated: (state: WorkflowState) => void;
  t: (key: string) => string;
}

export default function WorkflowControleDetailPanel({
  state,
  reviewers,
  validators,
  assigneeId,
  validatorId,
  onAssigneeChange,
  onValidatorChange,
  onAssign,
  onComplete,
  onReject,
  onUpdated,
  t,
}: WorkflowControleDetailPanelProps) {
  const reviewerOptions = reviewers.map((u) => ({
    value: String(u.id),
    label: `${u.prenom} ${u.nom}`,
  }));

  const validatorOptions = validators.map((u) => ({
    value: String(u.id),
    label: `${u.prenom} ${u.nom}`,
  }));

  const canReviewFiles = ["under_procedure_review", "submitted"].includes(state.workflow_status);
  const { total, approved, rejected, allApproved } = useFileReviewSummary(state.files);
  const inReview = canReviewFiles;

  return (
    <div>
      <WorkflowPackageHeader state={state} t={t} />

      {state.workflow_status === "submitted" ? (
        <Card
          title={t("workflow.assignReviewer")}
          footer={
            <button type="button" className="btn btn-primary" onClick={onAssign}>
              <i className="fas fa-user-check mr-1" />
              {t("workflow.assignAndTake")}
            </button>
          }
        >
          <p className="text-muted small">{t("workflow.selectReviewer")}</p>
          <div style={{ maxWidth: 420 }}>
            <Select
              options={[{ value: "", label: t("workflow.assignSelf") }, ...reviewerOptions]}
              value={assigneeId}
              onChange={onAssigneeChange}
            />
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
      >
        {canReviewFiles ? <p className="text-muted small mb-3">{t("workflow.selectFileHint")}</p> : null}
        <WorkflowFileReviewList
          jobId={state.job_id}
          files={state.files}
          canReview={canReviewFiles}
          onUpdated={onUpdated}
        />
      </Card>

      {inReview ? (
        <Card
          title={t("workflow.finishControle")}
          footer={
            <div className="d-flex flex-wrap align-items-center justify-content-between" style={{ gap: 12 }}>
              <small className={allApproved ? "text-success" : "text-muted"} style={{ textAlign: "left" }}>
                {allApproved ? t("workflow.fileReviewComplete") : t("workflow.fileReviewRequired")}
              </small>
              <div>
                <button type="button" className="btn btn-outline-danger mr-2" onClick={onReject}>
                  <i className="fas fa-times mr-1" />
                  {t("workflow.rejectPackage")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!allApproved || !validatorId}
                  onClick={onComplete}
                >
                  <i className="fas fa-check mr-1" />
                  {t("workflow.finishControle")}
                </button>
              </div>
            </div>
          }
        >
          <label className="small font-weight-bold text-muted">{t("workflow.assignValidator")}</label>
          <div style={{ maxWidth: 420 }}>
            <Select
              options={[{ value: "", label: t("workflow.selectValidatorPlaceholder") }, ...validatorOptions]}
              value={validatorId}
              onChange={onValidatorChange}
            />
          </div>
          <p className="text-muted small mt-3 mb-0">{t("workflow.controleReviewHint")}</p>
        </Card>
      ) : null}

      <WorkflowHistoryPanel history={state.history} />
    </div>
  );
}
