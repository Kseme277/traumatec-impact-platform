import { useCallback, useEffect, useRef, useState } from "react";
import Badge from "../../components/ui/badge/Badge";
import { ApiError } from "../../api/client";
import { fetchWorkflowState, reviewFile, saveFileComment, type WorkflowFileReview, type WorkflowState } from "../../api/workflow";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { confirmAction, showError, showSuccess } from "../../lib/swal";
import { useTranslation } from "../../i18n/useTranslation";

const REVIEWABLE = ["submitted", "under_procedure_review", "under_final_validation"];

interface Props {
  jobId: string;
  /** Identifiant (ou code) du fichier ouvert dans l'éditeur. */
  fileKey: string;
  /** Appelé une fois le fichier validé ou rejeté (retour à la liste). */
  onDone: () => void;
}

/**
 * Remarque et décision (valider / rejeter) à côté du document ouvert : le relecteur lit le fichier et
 * décide au même endroit. La remarque est facultative ; elle n'est obligatoire que pour un rejet.
 */
export default function FileReviewSidePanel({ jobId, fileKey, onDone }: Props) {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const [state, setState] = useState<WorkflowState | null>(null);
  const [file, setFile] = useState<WorkflowFileReview | null>(null);
  const [remark, setRemark] = useState("");
  const [saved, setSaved] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const apply = useCallback(
    (s: WorkflowState) => {
      setState(s);
      const f = s.files.find((x) => x.id === fileKey || x.template_code === fileKey) ?? null;
      setFile(f);
      setRemark(f?.comment ?? "");
      setSaved((f?.comment ?? "").trim());
    },
    [fileKey],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await getApiToken(getToken);
        const s = await fetchWorkflowState(token, jobId);
        if (!cancelled) apply(s);
      } catch {
        /* panneau masqué si l'état est inaccessible */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apply, getToken, jobId]);

  if (!state || !file) return null;
  const canReview = REVIEWABLE.includes(state.workflow_status);
  const dirty = remark.trim() !== saved;

  const persist = async () => {
    if (!dirty) return;
    try {
      const token = await getApiToken(getToken);
      apply(await saveFileComment(token, jobId, file.id, remark.trim() || null));
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    }
  };

  const decide = async (status: "approved" | "rejected") => {
    const comment = remark.trim();
    if (status === "rejected" && !comment) {
      setMissing(true);
      area.current?.focus();
      return;
    }
    const res = await confirmAction({
      title: status === "approved" ? t("confirm.approveFileTitle") : t("confirm.rejectFileTitle"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
      icon: status === "approved" ? "question" : "warning",
    });
    if (!res.isConfirmed) return;
    setBusy(true);
    try {
      const token = await getApiToken(getToken);
      await reviewFile(token, jobId, file.id, status, comment || undefined);
      void showSuccess(status === "approved" ? t("workflow.fileApproved") : t("workflow.fileRejected"));
      onDone();
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="tip-review-side">
      <div className="d-flex align-items-center justify-content-between mb-2">
        <strong>{t("workflow.reviewThisFile")}</strong>
        <Badge color={file.status === "approved" ? "success" : file.status === "rejected" ? "error" : "warning"} size="sm">
          {t(`workflow.fileStatus.${file.status}`)}
        </Badge>
      </div>

      {canReview ? (
        <>
          <label className="tip-review-label" htmlFor="side-remark">
            <i className="far fa-comment-dots mr-1" />
            {t("workflow.filesTable.remark")} <span className="text-muted font-weight-normal">({t("workflow.optional")})</span>
          </label>
          <textarea
            id="side-remark"
            ref={area}
            className={`form-control ${missing ? "is-invalid" : ""}`}
            rows={6}
            placeholder={t("workflow.remarkPlaceholder")}
            value={remark}
            onChange={(e) => {
              setRemark(e.target.value);
              setMissing(false);
            }}
            onBlur={() => void persist()}
          />
          {missing ? <div className="text-danger small mt-1">{t("workflow.remarkRequired")}</div> : <div className="text-muted small mt-1">{t("workflow.remarkRule")}</div>}
          <div className="d-flex mt-3" style={{ gap: 8 }}>
            <button type="button" className="btn btn-outline-danger flex-fill" disabled={busy} onClick={() => void decide("rejected")}>
              <i className="fas fa-times mr-1" />
              {t("workflow.rejectBtn")}
            </button>
            <button type="button" className="btn btn-success flex-fill" disabled={busy} onClick={() => void decide("approved")}>
              <i className="fas fa-check mr-1" />
              {t("workflow.approveBtn")}
            </button>
          </div>
        </>
      ) : (
        <div className="tip-review-remark">{file.comment || <span className="text-muted font-italic">{t("workflow.noRemarkYet")}</span>}</div>
      )}
    </aside>
  );
}
