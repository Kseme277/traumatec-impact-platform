import BackLink from "../components/common/BackLink";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useAuth } from "../context/AuthContext";
import PageMeta from "../components/common/PageMeta";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import SpinnerLoader from "../components/common/SpinnerLoader";
import { fetchDeliveryDraft, fetchWorkflowState, sendDelivery } from "../api/workflow";
import { downloadGenerationZip } from "../api/docgen";
import { ApiError } from "../api/client";
import { getApiToken } from "../lib/apiToken";
import { confirmAction, showError, showSuccess } from "../lib/swal";
import { useTranslation } from "../i18n/useTranslation";
import { formatWorkflowPackageTitle } from "../features/workflow/workflowPackageTitle";
import { revalidateTipKeys, useTipSWR } from "../lib/swr";

type Folder = "compose" | "sent";

function formatSize(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Page « Nouveau message » (gabarit AdminLTE mailbox/compose) pour livrer le paquet au responsable national. */
export default function WorkflowDeliveryComposePage() {
  const { jobId } = useParams();
  const { getToken } = useAuth();
  const { t, localeTag } = useTranslation();
  const navigate = useNavigate();

  const [folder, setFolder] = useState<Folder>("compose");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [initialised, setInitialised] = useState(false);

  const detailPath = `/workflow/validation/${jobId ?? ""}`;

  const { data: state } = useTipSWR(
    jobId ? (["workflow-state", jobId, "validation"] as const) : null,
    (token) => fetchWorkflowState(token, jobId!),
  );
  const {
    data: draft,
    isLoading,
    error,
    mutate: mutateDraft,
  } = useTipSWR(
    jobId ? (["workflow-delivery-draft", jobId] as const) : null,
    (token) => fetchDeliveryDraft(token, jobId!),
    { revalidateOnFocus: false },
  );

  useEffect(() => {
    if (draft && !initialised) {
      setTo(draft.recipient_email);
      setCc(draft.cc);
      setSubject(draft.subject);
      setBody(draft.body);
      setInitialised(true);
    }
  }, [draft, initialised]);

  if (!jobId) return <Navigate to="/workflow/validation" replace />;
  if (isLoading && !draft) return <SpinnerLoader message={t("common.loading")} />;

  if (error || !draft) {
    return (
      <div className="py-5 text-center">
        <p className="text-muted">
          {error instanceof ApiError ? error.message : t("workflow.packageNotFound")}
        </p>
        <BackLink to={detailPath} className="btn btn-default mt-3">
          {t("workflow.backToPackage")}
        </BackLink>
      </div>
    );
  }

  const packageTitle = state ? formatWorkflowPackageTitle(state.project_number, state.event_title) : "";

  function resetDraft() {
    if (!draft) return;
    setTo(draft.recipient_email);
    setCc(draft.cc);
    setSubject(draft.subject);
    setBody(draft.body);
  }

  async function handleDownload() {
    try {
      const token = await getApiToken(getToken);
      await downloadGenerationZip(token, jobId!, draft?.attachment_filename ?? "paquet.zip");
    } catch (err) {
      showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    }
  }

  async function handleSend() {
    if (!to.trim() || !subject.trim() || !body.trim()) {
      showError(t("workflow.mail.sendFailed"), t("workflow.mail.requiredFields"));
      return;
    }
    const confirmed = await confirmAction({
      title: t("confirm.sendMailtoTitle"),
      text: t("confirm.sendMailtoText"),
      confirmText: t("workflow.mail.send"),
      cancelText: t("common.cancel"),
    });
    if (!confirmed.isConfirmed) return;
    setSending(true);
    try {
      const token = await getApiToken(getToken);
      const result = await sendDelivery(token, jobId!, {
        to: to.trim(),
        cc: cc.trim() || null,
        subject: subject.trim(),
        body,
      });
      if (result.sent) {
        void showSuccess(t("workflow.mail.sentOk"));
        await mutateDraft();
        await revalidateTipKeys("workflow-state", "workflow-queue", "workflow-stats");
        setFolder("sent");
      } else {
        const open = await confirmAction({
          title: t("workflow.mail.smtpDisabledTitle"),
          text: t("workflow.mail.smtpDisabledText"),
          confirmText: t("workflow.mail.openMailClient"),
          cancelText: t("common.cancel"),
          icon: "info",
        });
        if (open.isConfirmed && result.mailto_url) window.location.href = result.mailto_url;
      }
    } catch (err) {
      showError(t("workflow.mail.sendFailed"), err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageMeta title={`${t("workflow.mail.composeTitle")} | TIP`} description={t("workflow.deliveryHint")} />
      <AdminBreadcrumb
        pageTitle={t("workflow.mail.composeTitle")}
        crumbs={[
          { label: t("nav.workflowValidation"), to: "/workflow/validation" },
          { label: packageTitle || t("workflow.packageDetail"), to: detailPath },
        ]}
      />

      <div className="row">
        <div className="col-md-3">
          <BackLink to={detailPath} className="btn btn-primary btn-block mb-3">
            <i className="fas fa-arrow-left mr-1" />
            {t("workflow.backToPackage")}
          </BackLink>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">{t("workflow.mail.folders")}</h3>
            </div>
            <div className="card-body p-0">
              <ul className="nav nav-pills flex-column">
                <li className="nav-item">
                  <button
                    type="button"
                    className={`nav-link btn btn-link text-left w-100 ${folder === "compose" ? "active" : ""}`}
                    onClick={() => setFolder("compose")}
                  >
                    <i className="fas fa-inbox mr-2" />
                    {t("workflow.mail.outbox")}
                  </button>
                </li>
                <li className="nav-item">
                  <button
                    type="button"
                    className={`nav-link btn btn-link text-left w-100 ${folder === "sent" ? "active" : ""}`}
                    onClick={() => setFolder("sent")}
                  >
                    <i className="far fa-envelope mr-2" />
                    {t("workflow.mail.sent")}
                    {draft.sent.length > 0 ? (
                      <span className="badge bg-primary float-right">{draft.sent.length}</span>
                    ) : null}
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="col-md-9">
          {folder === "compose" ? (
            <div className="card card-primary card-outline">
              <div className="card-header">
                <h3 className="card-title">{t("workflow.mail.composeTitle")}</h3>
              </div>
              <div className="card-body">
                {!draft.smtp_enabled ? (
                  <div className="alert alert-warning py-2 small">
                    <i className="fas fa-exclamation-triangle mr-1" />
                    {t("workflow.mail.smtpOffNotice")}
                  </div>
                ) : null}
                <div className="form-group">
                  <label className="small text-muted mb-1" htmlFor="mail-to">
                    {t("workflow.mail.to")}
                  </label>
                  <input
                    id="mail-to"
                    type="text"
                    className="form-control"
                    placeholder={t("workflow.mail.toPlaceholder")}
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                  {!draft.recipient_email ? (
                    <small className="text-warning">{t("workflow.mail.noRecipientHint")}</small>
                  ) : null}
                </div>
                <div className="form-group">
                  <label className="small text-muted mb-1" htmlFor="mail-cc">
                    {t("workflow.mail.cc")}
                  </label>
                  <input
                    id="mail-cc"
                    type="text"
                    className="form-control"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="small text-muted mb-1" htmlFor="mail-subject">
                    {t("workflow.mail.subject")}
                  </label>
                  <input
                    id="mail-subject"
                    type="text"
                    className="form-control"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <textarea
                    className="form-control"
                    rows={12}
                    aria-label={t("workflow.mail.message")}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
                <div className="form-group mb-0">
                  <div
                    className="d-flex flex-wrap align-items-center justify-content-between border rounded px-3 py-2"
                    style={{ gap: 8, background: "var(--tip-surface-2)", borderColor: "var(--tip-border)" }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <i className="fas fa-paperclip mr-2 text-muted" />
                      {draft.attachment_filename ? (
                        <>
                          <span className="font-weight-bold" style={{ overflowWrap: "anywhere" }}>
                            {draft.attachment_filename}
                          </span>
                          {draft.attachment_size_bytes != null ? (
                            <small className="text-muted ml-2">({formatSize(draft.attachment_size_bytes)})</small>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted">{t("workflow.mail.noAttachment")}</span>
                      )}
                    </div>
                    {draft.attachment_filename ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => void handleDownload()}
                      >
                        <i className="fas fa-download mr-1" />
                        {t("common.download")}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="card-footer d-flex flex-wrap justify-content-between" style={{ gap: 8 }}>
                <button type="button" className="btn btn-default" onClick={() => navigate(detailPath)}>
                  <i className="fas fa-times mr-1" />
                  {t("common.cancel")}
                </button>
                <div>
                  <button type="button" className="btn btn-default mr-2" onClick={resetDraft}>
                    <i className="fas fa-undo mr-1" />
                    {t("workflow.mail.reset")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={sending}
                    onClick={() => void handleSend()}
                  >
                    <i className="far fa-envelope mr-1" />
                    {sending ? t("workflow.mail.sending") : t("workflow.mail.send")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="card card-primary card-outline">
              <div className="card-header">
                <h3 className="card-title">{t("workflow.mail.sent")}</h3>
              </div>
              <div className="card-body p-0">
                {draft.sent.length === 0 ? (
                  <p className="text-muted p-4 mb-0">{t("workflow.mail.sentEmpty")}</p>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-hover mb-0">
                      <tbody>
                        {draft.sent.map((item) => (
                          <tr key={item.id}>
                            <td style={{ whiteSpace: "nowrap" }} className="font-weight-bold">
                              {item.to}
                            </td>
                            <td>
                              {item.subject}
                              {item.cc ? <small className="text-muted d-block">Cc : {item.cc}</small> : null}
                            </td>
                            <td className="text-muted small text-right" style={{ whiteSpace: "nowrap" }}>
                              {item.actor_name ? `${item.actor_name} · ` : ""}
                              {new Date(item.sent_at).toLocaleString(localeTag, {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
