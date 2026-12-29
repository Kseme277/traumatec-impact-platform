import { useCallback, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import GenerationLogPanel from "./GenerationLogPanel";
import PackageFileRemarksPanel from "./PackageFileRemarksPanel";
import WorkflowStatusStepper from "./WorkflowStatusStepper";
import type { GenerationJob } from "./types";
import { workflowQueueLink } from "./workflowStatusVisual";
import { useTranslation } from "../../i18n/useTranslation";
import { fetchWorkflowState, type WorkflowState } from "../../api/workflow";
import { getApiToken } from "../../lib/apiToken";
import { getCentralRejectComment } from "./workflowRemarks";
import { canEditPackageFiles } from "./eventPackageLock";

interface GenerationHistoryPanelProps {
  jobs: GenerationJob[];
  loading?: boolean;
  emptyMessage?: string;
  onDownload?: (job: GenerationJob) => void;
  eventId?: string;
}

export default function GenerationHistoryPanel({
  jobs,
  loading = false,
  emptyMessage,
  onDownload,
  eventId,
}: GenerationHistoryPanelProps) {
  const { getToken } = useAuth();
  const { t, localeTag } = useTranslation();
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [remarksJobId, setRemarksJobId] = useState<string | null>(null);
  const [remarksByJob, setRemarksByJob] = useState<Record<string, WorkflowState | null>>({});
  const [remarksLoading, setRemarksLoading] = useState<string | null>(null);

  const loadRemarks = useCallback(
    async (job: GenerationJob) => {
      if (remarksByJob[job.id]) {
        setRemarksJobId(remarksJobId === job.id ? null : job.id);
        return;
      }
      setRemarksLoading(job.id);
      try {
        const token = await getApiToken(getToken);
        const state = await fetchWorkflowState(token, job.id);
        setRemarksByJob((prev) => ({ ...prev, [job.id]: state }));
        setRemarksJobId(job.id);
      } catch {
        setRemarksByJob((prev) => ({ ...prev, [job.id]: null }));
      } finally {
        setRemarksLoading(null);
      }
    },
    [getToken, remarksByJob, remarksJobId],
  );

  if (loading) {
    return <div className="d-flex align-items-center justify-content-center py-5 text-muted">{t("common.loading")}</div>;
  }

  if (jobs.length === 0) {
    return (
      <div className="text-center py-5 px-3" style={{ border: "2px dashed #d2d6de" }}>
        <i className="fas fa-file-archive fa-2x text-muted" />
        <p className="text-muted mt-3 mb-0">{emptyMessage ?? t("documents.noGeneration")}</p>
        {eventId ? <p className="small text-muted mt-2 mb-0">{t("documents.historyEmptyHint")}</p> : null}
      </div>
    );
  }

  return (
    <div>
      {jobs.map((job) => {
        const workflowLink = job.workflow_status ? workflowQueueLink(job.workflow_status) : null;
        const expanded = expandedJobId === job.id;
        const remarksOpen = remarksJobId === job.id;
        const remarksState = remarksByJob[job.id];
        const centralRemark = remarksState ? getCentralRejectComment(remarksState.history) : null;
        const isApproved = job.workflow_status === "approved";
        const isRejected =
          job.workflow_status === "procedure_rejected" || job.workflow_status === "validator_rejected";

        return (
          <article key={job.id} className="card card-outline mb-3">
            <div className="card-body">
              <div className="d-flex flex-wrap align-items-start justify-content-between" style={{ gap: 12 }}>
                <div className="flex-grow-1" style={{ minWidth: 0 }}>
                  <p className="font-weight-bold mb-0">
                    {new Date(job.created_at).toLocaleString(localeTag)}
                    {job.completed_at ? (
                      <span className="ml-2 font-weight-normal text-muted">
                        → {new Date(job.completed_at).toLocaleTimeString(localeTag)}
                      </span>
                    ) : null}
                  </p>
                  {job.zip_filename ? (
                    <p className="small text-muted text-truncate mt-1 mb-0" title={job.zip_filename}>
                      {job.zip_filename}
                    </p>
                  ) : null}
                </div>

                <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
                  {isApproved && job.status === "completed" && job.zip_available !== false && onDownload ? (
                    <button type="button" className="btn btn-sm btn-success" onClick={() => onDownload(job)}>
                      <i className="fas fa-download mr-1" />
                      {t("documents.downloadValidatedPackage")}
                    </button>
                  ) : null}
                  {isApproved && job.status === "completed" && job.zip_available === false ? (
                    <span className="small text-muted">{t("documents.zipExpiredShort")}</span>
                  ) : null}
                  {isRejected && job.status === "completed" ? (
                    <Link to={`/documents/generation?event=${job.event_id}`} className="btn btn-sm btn-default">
                      {t("events.packageRegenerateLink")}
                    </Link>
                  ) : null}
                  {job.status === "completed" ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-default"
                      disabled={remarksLoading === job.id}
                      onClick={() => void loadRemarks(job)}
                    >
                      <i className="fas fa-comment-dots mr-1" />
                      {remarksOpen ? t("documents.hideRemarks") : t("documents.viewRemarks")}
                    </button>
                  ) : null}
                  {(job.logs?.length ?? 0) > 0 ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-default"
                      onClick={() => setExpandedJobId(expanded ? null : job.id)}
                    >
                      <i className="fas fa-scroll mr-1" />
                      {expanded ? t("documents.hideLogs") : t("documents.viewLogs")}
                    </button>
                  ) : null}
                  {workflowLink ? (
                    <Link to={`${workflowLink}?job=${job.id}`} className="btn btn-sm btn-default">
                      <i className="fas fa-external-link-alt mr-1" />
                      {t("documents.openWorkflow")}
                    </Link>
                  ) : null}
                </div>
              </div>

              {job.workflow_status ? (
                <div className="border-top mt-3 pt-3">
                  <p className="small text-muted text-uppercase font-weight-bold mb-2">
                    {t("documents.validationProgress")}
                  </p>
                  <WorkflowStatusStepper status={job.workflow_status} compact />
                </div>
              ) : job.status === "completed" ? (
                <div className="border-top mt-3 pt-3">
                  <p className="small text-muted mb-1">{t("documents.notSubmittedYet")}</p>
                  <Link to={`/documents/generation?event=${job.event_id}`} className="small font-weight-bold">
                    {t("documents.submitFromGeneration")}
                  </Link>
                </div>
              ) : null}

              {remarksOpen && remarksState ? (
                <div className="border-top mt-3 pt-3">
                  <PackageFileRemarksPanel
                    files={remarksState.files}
                    workflowStatus={job.workflow_status}
                    centralRemark={centralRemark}
                    jobId={job.id}
                    canEdit={job.status === "completed" && canEditPackageFiles(job)}
                    onFileCorrected={() => {
                      void (async () => {
                        try {
                          const token = await getApiToken(getToken);
                          const state = await fetchWorkflowState(token, job.id);
                          setRemarksByJob((prev) => ({ ...prev, [job.id]: state }));
                        } catch {
                          /* ignore */
                        }
                      })();
                    }}
                  />
                </div>
              ) : null}

              {expanded && (job.logs?.length ?? 0) > 0 ? (
                <div className="mt-3">
                  <GenerationLogPanel logs={job.logs ?? []} maxHeight={192} />
                </div>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
