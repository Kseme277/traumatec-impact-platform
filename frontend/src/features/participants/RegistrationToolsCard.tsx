import { useEffect, useState } from "react";
import { Link } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import Card from "../../components/adminlte/Card";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { useTipSWR } from "../../lib/swr";
import { fetchEvent, updateEvent } from "../../api/events";
import { exportEventParticipants } from "../../api/registration";
import { useTranslation } from "../../i18n/useTranslation";
import { showError } from "../../lib/swal";
import { BadgeWordMenu, useBadgeActions } from "./BadgeActions";
import AddParticipantModal from "./AddParticipantModal";
import ImportParticipantsModal from "./ImportParticipantsModal";

interface Props {
  eventId: string;
  onChanged: () => void;
}

/** Outils d'inscription : ajout / import / export, lien public + QR, ouverture des inscriptions. */
export default function RegistrationToolsCard({ eventId, onChanged }: Props) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { busy: wordBusy, sending, downloadWord, sendBadges } = useBadgeActions(eventId, onChanged);
  const [saving, setSaving] = useState(false);
  const [paid, setPaid] = useState(false);
  const [fee, setFee] = useState("");
  const [currency, setCurrency] = useState("XAF");

  const { data: event, mutate } = useTipSWR(["event-registration", eventId] as const, (token) => fetchEvent(token, eventId));

  useEffect(() => {
    if (!event) return;
    setPaid(Boolean(event.registration_paid));
    setFee(event.registration_fee != null ? String(event.registration_fee) : "");
    setCurrency(event.registration_currency || "XAF");
  }, [event]);

  const link = `${window.location.origin}/inscription/${eventId}`;

  const patch = async (payload: Parameters<typeof updateEvent>[2]) => {
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      const updated = await updateEvent(token, eventId, payload);
      await mutate(updated, { revalidate: false });
    } catch (err) {
      await showError(t("registration.saveError"), err instanceof Error ? err.message : "");
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("registration.linkLabel"), link);
    }
  };

  const doExport = async (format: "csv" | "xlsx", role?: "enseignant") => {
    try {
      const token = await getApiToken(getToken);
      await exportEventParticipants(token, eventId, format, role);
    } catch (err) {
      await showError(t("registration.exportError"), err instanceof Error ? err.message : "");
    }
  };

  const open = Boolean(event?.registration_open);

  return (
    <>
      <Card title={t("registration.toolsTitle")} color="info">
        <div className="mb-3">
          <button type="button" className="btn btn-tip mr-2 mb-2" onClick={() => setAddOpen(true)}>
            <i className="fas fa-user-plus mr-1" />
            {t("registration.addParticipant")}
          </button>
          <button type="button" className="btn btn-default mr-2 mb-2" onClick={() => setImportOpen(true)}>
            <i className="fas fa-file-import mr-1" />
            {t("registration.importButton")}
          </button>
          <div className="btn-group mr-2 mb-2">
            <button type="button" className="btn btn-default dropdown-toggle" onClick={() => setExportOpen((v) => !v)}>
              <i className="fas fa-file-export mr-1" />
              {t("registration.export")}
            </button>
            <div className={`dropdown-menu${exportOpen ? " show" : ""}`} onClick={() => setExportOpen(false)}>
              <button type="button" className="dropdown-item" onClick={() => void doExport("csv")}>CSV</button>
              <button type="button" className="dropdown-item" onClick={() => void doExport("xlsx")}>Excel (.xlsx)</button>
              <div className="dropdown-divider" />
              <button type="button" className="dropdown-item" onClick={() => void doExport("csv", "enseignant")}>{t("registration.exportTeachers")} (CSV)</button>
              <button type="button" className="dropdown-item" onClick={() => void doExport("xlsx", "enseignant")}>{t("registration.exportTeachers")} (xlsx)</button>
            </div>
          </div>
          <Link to={`/evenements/${eventId}/presence`} className="btn btn-default mr-2 mb-2">
            <i className="fas fa-clipboard-check mr-1" />
            {t("registration.attendance")}
          </Link>
          <Link to={`/evenements/${eventId}/badges`} className="btn btn-default mr-2 mb-2">
            <i className="fas fa-id-badge mr-1" />
            {t("registration.badges")}
          </Link>
          <BadgeWordMenu className="mr-2 mb-2" busy={wordBusy} onPick={(layout, size) => void downloadWord(layout, size)} />
          <button type="button" className="btn btn-default mb-2" disabled={sending} onClick={() => void sendBadges()}>
            <i className={`fas ${sending ? "fa-spinner fa-spin" : "fa-paper-plane"} mr-1`} />
            {t("badges.sendAll")}
          </button>
        </div>

        <div className="row">
          <div className="col-md-8">
            <label className="font-weight-bold">{t("registration.linkLabel")}</label>
            <div className="input-group mb-3">
              <input className="form-control" readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="input-group-append">
                <button type="button" className="btn btn-default" onClick={copy}>
                  <i className={`fas ${copied ? "fa-check" : "fa-copy"} mr-1`} />
                  {copied ? t("registration.copied") : t("registration.copy")}
                </button>
              </div>
            </div>

            <div className="custom-control custom-switch mb-3">
              <input
                id="reg-open-switch"
                type="checkbox"
                className="custom-control-input"
                checked={open}
                disabled={saving || !event}
                onChange={(e) => void patch({ registration_open: e.target.checked })}
              />
              <label className="custom-control-label" htmlFor="reg-open-switch">
                {open ? t("registration.open") : t("registration.closedSwitch")}
              </label>
            </div>

            <div className="custom-control custom-switch mb-2">
              <input
                id="reg-paid-switch"
                type="checkbox"
                className="custom-control-input"
                checked={paid}
                disabled={saving || !event}
                onChange={(e) => {
                  setPaid(e.target.checked);
                  if (!e.target.checked) void patch({ registration_paid: false });
                }}
              />
              <label className="custom-control-label" htmlFor="reg-paid-switch">
                {t("registration.paidSwitch")}
              </label>
            </div>
            {paid ? (
              <div className="form-inline">
                <input
                  type="number"
                  min="0"
                  step="any"
                  className="form-control mr-2 mb-2"
                  style={{ width: 140 }}
                  placeholder={t("registration.fee")}
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                />
                <input
                  className="form-control mr-2 mb-2"
                  style={{ width: 90 }}
                  maxLength={8}
                  placeholder={t("registration.currency")}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  className="btn btn-tip mb-2"
                  disabled={saving || !fee}
                  onClick={() =>
                    void patch({ registration_paid: true, registration_fee: Number(fee), registration_currency: currency.trim() || "XAF" })
                  }
                >
                  {t("common.save")}
                </button>
              </div>
            ) : null}
          </div>
          <div className="col-md-4 text-center">
            <QRCodeSVG value={link} size={140} marginSize={1} />
            <div className="small text-muted mt-1">{t("registration.qrHint")}</div>
          </div>
        </div>
      </Card>

      <AddParticipantModal eventId={eventId} isOpen={addOpen} onClose={() => setAddOpen(false)} onAdded={onChanged} />
      <ImportParticipantsModal eventId={eventId} isOpen={importOpen} onClose={() => setImportOpen(false)} onImported={onChanged} />
    </>
  );
}
