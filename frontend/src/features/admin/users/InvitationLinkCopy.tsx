import { useState } from "react";
import { useTranslation } from "../../../i18n/useTranslation";
import { showError, showSuccess } from "../../../lib/swal";

interface InvitationLinkCopyProps {
  url: string;
  hint?: string | null;
}

export default function InvitationLinkCopy({ url, hint }: InvitationLinkCopyProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      await showSuccess(t("users.linkCopied"), t("users.linkCopiedDesc"));
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      await showError(t("common.error"), t("users.linkCopyFailed"));
    }
  };

  return (
    <div className="callout callout-info">
      <h5>{t("users.activationLinkTitle")}</h5>
      <p className="text-muted small">{t("users.inviteLinkFallback")}</p>
      <div className="input-group">
        <input
          type="text"
          readOnly
          value={url}
          aria-label={t("users.activationLinkTitle")}
          className="form-control text-monospace small"
          onFocus={(e) => e.target.select()}
        />
        <div className="input-group-append">
          <button type="button" className="btn btn-default" onClick={() => void handleCopy()}>
            <i className="far fa-copy mr-2" aria-hidden />
            {copied ? t("users.linkCopiedShort") : t("users.copyLink")}
          </button>
        </div>
      </div>
      {hint ? <p className="small text-muted mt-2 mb-0">{hint}</p> : null}
    </div>
  );
}
