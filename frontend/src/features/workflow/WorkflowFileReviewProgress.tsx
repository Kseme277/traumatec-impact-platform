import Badge from "../../components/ui/badge/Badge";
import { useTranslation } from "../../i18n/useTranslation";
import type { WorkflowFileReview } from "../../api/workflow";

interface WorkflowFileReviewProgressProps {
  files: WorkflowFileReview[];
}

export function useFileReviewSummary(files: WorkflowFileReview[]) {
  const approved = files.filter((f) => f.status === "approved").length;
  const rejected = files.filter((f) => f.status === "rejected").length;
  const pending = files.filter((f) => f.status === "pending").length;
  const total = files.length;
  const allReviewed = total > 0 && pending === 0;
  const allApproved = allReviewed && rejected === 0;
  return { approved, rejected, pending, total, allReviewed, allApproved };
}

export default function WorkflowFileReviewProgress({ files }: WorkflowFileReviewProgressProps) {
  const { t } = useTranslation();
  const { approved, rejected, pending, total, allApproved } = useFileReviewSummary(files);

  if (total === 0) return null;

  const pct = total > 0 ? Math.round(((approved + rejected) / total) * 100) : 0;

  return (
    <div className="border bg-light px-3 py-3">
      <div className="d-flex flex-wrap align-items-center justify-content-between mb-2" style={{ gap: 8 }}>
        <strong>{t("workflow.fileReviewProgress")}</strong>
        <small className="text-muted">
          {approved + rejected}/{total} {t("workflow.filesReviewed")}
        </small>
      </div>
      <div className="progress mb-2" style={{ height: 8 }}>
        <div className="progress-bar bg-success" style={{ width: `${total ? (approved / total) * 100 : pct}%` }} />
        <div className="progress-bar bg-danger" style={{ width: `${total ? (rejected / total) * 100 : 0}%` }} />
      </div>
      <div className="d-flex flex-wrap" style={{ gap: 8 }}>
        {pending > 0 ? (
          <Badge color="warning" size="sm">
            {pending} {t("workflow.fileStatus.pending").toLowerCase()}
          </Badge>
        ) : null}
        {approved > 0 ? (
          <Badge color="success" size="sm">
            {approved} {t("workflow.fileStatus.approved").toLowerCase()}
          </Badge>
        ) : null}
        {rejected > 0 ? (
          <Badge color="error" size="sm">
            {rejected} {t("workflow.fileStatus.rejected").toLowerCase()}
          </Badge>
        ) : null}
      </div>
      {!allApproved ? (
        <p className="small text-muted mt-2 mb-0">{t("workflow.fileReviewRequired")}</p>
      ) : (
        <p className="small text-success mt-2 mb-0">{t("workflow.fileReviewComplete")}</p>
      )}
    </div>
  );
}
