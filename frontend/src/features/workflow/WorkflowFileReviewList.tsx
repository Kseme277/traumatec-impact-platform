import { canOpenInEditor, canViewInEditor, editorHref } from "../documents/docEditorLinks";
import { useAuth } from "../../context/AuthContext";
import { useCallback, useEffect, useRef, useState } from "react";
import Badge from "../../components/ui/badge/Badge";
import TableIconButton from "../../components/common/TableIconButton";
import {
  downloadPackageFile,
  reviewFile,
  saveFileComment,
} from "../../api/workflow";
import type { WorkflowFileReview, WorkflowState } from "../../api/workflow";
import { getApiToken } from "../../lib/apiToken";
import { ApiError } from "../../api/client";
import { confirmAction, showError, showSuccess } from "../../lib/swal";
import { useTranslation } from "../../i18n/useTranslation";
import { DocumentFileNameCell } from "../documents/documentFilePresentation";

interface WorkflowFileReviewListProps {
  jobId: string;
  files: WorkflowFileReview[];
  canReview: boolean;
  onUpdated: (state: WorkflowState) => void;
}

function fileStatusColor(status: WorkflowFileReview["status"]) {
  if (status === "approved") return "success" as const;
  if (status === "rejected") return "error" as const;
  return "warning" as const;
}

export default function WorkflowFileReviewList({
  jobId,
  files,
  canReview,
  onUpdated,
}: WorkflowFileReviewListProps) {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [savingRemark, setSavingRemark] = useState<string | null>(null);
  const [localFiles, setLocalFiles] = useState(files);
  const [missingRemark, setMissingRemark] = useState<string | null>(null);
  const textareas = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const syncRemarksFromFiles = useCallback((fileList: WorkflowFileReview[]) => {
    setRemarks((prev) => {
      const next = { ...prev };
      for (const file of fileList) {
        next[file.template_code] = file.comment ?? "";
      }
      return next;
    });
  }, []);

  useEffect(() => {
    setLocalFiles(files);
    syncRemarksFromFiles(files);
  }, [files, syncRemarksFromFiles]);

  async function handleDownload(fileReviewId: string) {
    try {
      const token = await getApiToken(getToken);
      await downloadPackageFile(token, jobId, fileReviewId);
    } catch (err) {
      showError(
        t("common.error"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    }
  }

  async function handleSaveRemark(fileReviewId: string, templateCode: string) {
    const comment = (remarks[templateCode] ?? "").trim();
    const saved = localFiles.find((f) => f.id === fileReviewId)?.comment?.trim() ?? "";
    if (comment === saved) return;

    setSavingRemark(fileReviewId);
    try {
      const token = await getApiToken(getToken);
      const state = await saveFileComment(token, jobId, fileReviewId, comment || null);
      setLocalFiles(state.files);
      syncRemarksFromFiles(state.files);
      onUpdated(state);
      void showSuccess(t("workflow.remarkSaved"));
    } catch (err) {
      showError(
        t("common.error"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    } finally {
      setSavingRemark(null);
    }
  }

  async function handleReview(fileReviewId: string, templateCode: string, status: "approved" | "rejected") {
    const comment = (remarks[templateCode] ?? "").trim();
    if (status === "rejected" && !comment) {
      // Pas de fenêtre d'erreur : on met le champ en évidence et on y place le curseur.
      setMissingRemark(fileReviewId);
      textareas.current[fileReviewId]?.focus();
      return;
    }
    const confirmed = await confirmAction({
      title: status === "approved" ? t("confirm.approveFileTitle") : t("confirm.rejectFileTitle"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
      icon: status === "approved" ? "question" : "warning",
    });
    if (!confirmed.isConfirmed) return;
    setSubmitting(fileReviewId);
    try {
      const token = await getApiToken(getToken);
      const state = await reviewFile(token, jobId, fileReviewId, status, comment || undefined);
      setLocalFiles(state.files);
      syncRemarksFromFiles(state.files);
      onUpdated(state);
      void showSuccess(status === "approved" ? t("workflow.fileApproved") : t("workflow.fileRejected"));
    } catch (err) {
      showError(
        t("common.error"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    } finally {
      setSubmitting(null);
    }
  }

  if (localFiles.length === 0) {
    return <p className="text-muted mb-0">{t("workflow.noFiles")}</p>;
  }

  const accent = (status: WorkflowFileReview["status"]) =>
    status === "approved" ? "#28a745" : status === "rejected" ? "#dc3545" : "#ffc107";

  return (
    <div className="tip-review-list">
      {localFiles.map((file) => {
        const displayName = file.file_path || file.template_code;
        const savedRemark = file.comment?.trim() ?? "";
        const draftRemark = remarks[file.template_code] ?? savedRemark;
        const dirty = draftRemark.trim() !== savedRemark;
        const missing = missingRemark === file.id;
        const busy = submitting === file.id;
        return (
          <div key={file.id} className="tip-review-item" style={{ borderLeftColor: accent(file.status) }}>
            <div className="tip-review-head">
              <div className="tip-review-name">
                <DocumentFileNameCell
                  name={displayName}
                  filePath={file.file_path || `${file.template_code}.doc`}
                  subtitle={file.template_code}
                />
              </div>
              <Badge color={fileStatusColor(file.status)} size="sm">
                {t(`workflow.fileStatus.${file.status}`)}
              </Badge>
              <div className="tip-review-tools">
                {canViewInEditor(file.file_path || file.template_code) ? (
                  <TableIconButton
                    label={t("docEditor.view")}
                    href={editorHref("package", jobId, {
                      file: file.id,
                      view: true,
                      review: canReview,
                      back: `${window.location.pathname}${window.location.search}`,
                    })}
                  >
                    <i className="fas fa-eye" />
                  </TableIconButton>
                ) : null}
                {canOpenInEditor(file.file_path || file.template_code) ? (
                  <TableIconButton
                    label={t("docEditor.editOnline")}
                    href={editorHref("package", jobId, {
                      file: file.id,
                      back: `${window.location.pathname}${window.location.search}`,
                    })}
                  >
                    <i className="fas fa-pencil-alt" />
                  </TableIconButton>
                ) : null}
                <TableIconButton label={t("common.download")} onClick={() => void handleDownload(file.id)}>
                  <i className="fas fa-download" />
                </TableIconButton>
              </div>
            </div>

            <div className="tip-review-body">
              {canReview ? (
                <>
                  <div className="d-flex justify-content-between align-items-baseline">
                    <label className="tip-review-label" htmlFor={`remark-${file.id}`}>
                      <i className="far fa-comment-dots mr-1" />
                      {t("workflow.filesTable.remark")}
                    </label>
                    <small className={missing ? "text-danger font-weight-bold" : "text-muted"}>{t("workflow.remarkHint")}</small>
                  </div>
                  <textarea
                    id={`remark-${file.id}`}
                    ref={(el) => {
                      textareas.current[file.id] = el;
                    }}
                    className={`form-control tip-review-textarea ${missing ? "is-invalid" : ""}`}
                    rows={2}
                    placeholder={t("workflow.remarkPlaceholder")}
                    value={draftRemark}
                    onChange={(e) => {
                      setMissingRemark(null);
                      setRemarks((prev) => ({ ...prev, [file.template_code]: e.target.value }));
                    }}
                    onBlur={() => void handleSaveRemark(file.id, file.template_code)}
                  />
                  <div className="d-flex align-items-center justify-content-between flex-wrap" style={{ gap: 8, marginTop: 8 }}>
                    <small className={dirty ? "text-warning" : "text-muted"} aria-live="polite">
                      {savingRemark === file.id ? (
                        <><i className="fas fa-spinner fa-spin mr-1" />{t("common.saving")}</>
                      ) : dirty ? (
                        <><i className="fas fa-pen mr-1" />{t("workflow.remarkDirty")}</>
                      ) : savedRemark ? (
                        <><i className="fas fa-check text-success mr-1" />{t("workflow.remarkSavedShort")}</>
                      ) : null}
                    </small>
                    <div className="d-flex" style={{ gap: 8 }}>
                      {dirty ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-default"
                          disabled={savingRemark === file.id}
                          onClick={() => void handleSaveRemark(file.id, file.template_code)}
                        >
                          {t("workflow.saveRemark")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        disabled={busy}
                        onClick={() => void handleReview(file.id, file.template_code, "rejected")}
                      >
                        <i className="fas fa-times mr-1" />
                        {t("workflow.rejectBtn")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-success"
                        disabled={busy}
                        onClick={() => void handleReview(file.id, file.template_code, "approved")}
                      >
                        <i className="fas fa-check mr-1" />
                        {t("workflow.approveBtn")}
                      </button>
                    </div>
                  </div>
                </>
              ) : savedRemark ? (
                <div className="tip-review-remark">
                  <i className="far fa-comment-dots mr-1" />
                  {savedRemark}
                </div>
              ) : (
                <small className="text-muted font-italic">{t("workflow.noRemarkYet")}</small>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
