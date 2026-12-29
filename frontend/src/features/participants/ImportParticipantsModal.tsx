import { useState } from "react";
import { Modal } from "../../components/ui/modal";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { importEventParticipants, type ParticipantsImportSummary } from "../../api/registration";
import { useTranslation } from "../../i18n/useTranslation";
import { showError } from "../../lib/swal";

interface Props {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

function errorText(e: ParticipantsImportSummary["errors"][number]): string {
  if (typeof e === "string") return e;
  const msg = e.message ?? e.detail ?? "";
  return e.row != null ? `#${e.row} — ${msg}` : msg;
}

export default function ImportParticipantsModal({ eventId, isOpen, onClose, onImported }: Props) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ParticipantsImportSummary | null>(null);

  const close = () => {
    setFile(null);
    setSummary(null);
    onClose();
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const token = await getApiToken(getToken);
      const res = await importEventParticipants(token, eventId, file);
      setSummary(res);
      onImported();
    } catch (err) {
      await showError(t("registration.importError"), err instanceof Error ? err.message : "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close}>
      <div className="modal-header">
        <h5 className="modal-title">{t("registration.importTitle")}</h5>
      </div>
      <div className="modal-body">
        <p className="text-muted small">{t("registration.importHint")}</p>
        <input
          type="file"
          accept=".csv,.xlsx,.xls"
          className="form-control-file mb-3"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setSummary(null);
          }}
        />
        {summary ? (
          <div className="alert alert-success mb-0">
            <div>
              {t("registration.importCreated")} : <strong>{summary.created}</strong>
            </div>
            <div>
              {t("registration.importSkipped")} : <strong>{summary.skipped_duplicates}</strong>
            </div>
            <div>
              {t("registration.importErrors")} : <strong>{summary.errors?.length ?? 0}</strong>
            </div>
            {summary.errors?.length ? (
              <ul className="small mt-2 mb-0" style={{ maxHeight: 150, overflowY: "auto" }}>
                {summary.errors.map((er, i) => (
                  <li key={i}>{errorText(er)}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-default" onClick={close}>
          {t("registration.close")}
        </button>
        <button type="button" className="btn btn-tip" disabled={!file || busy} onClick={run}>
          {busy ? t("registration.importing") : t("registration.importRun")}
        </button>
      </div>
    </Modal>
  );
}
