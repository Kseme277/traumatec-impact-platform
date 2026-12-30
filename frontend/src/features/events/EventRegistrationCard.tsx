import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Card from "../../components/adminlte/Card";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { updateEventRegistration } from "../../api/events";
import { revalidateTipKeys } from "../../lib/swr";
import { useTranslation } from "../../i18n/useTranslation";
import { showError } from "../../lib/swal";
import type { Evenement } from "./types";
import EventRegistrationPoster from "./EventRegistrationPoster";
import "./EventRegistrationCard.css";

interface Props {
  event: Evenement;
  /** Appelé avec l'événement mis à jour (SWR du détail). */
  onUpdated: (event: Evenement) => void;
}

export function registrationLink(eventId: string): string {
  return `${window.location.origin}/inscription/${eventId}`;
}

/** Carte « Inscription en ligne » : interrupteur, lien public, QR, tarif. */
export default function EventRegistrationCard({ event, onUpdated }: Props) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [poster, setPoster] = useState(false);
  const [paid, setPaid] = useState(Boolean(event.registration_paid));
  const [fee, setFee] = useState(event.registration_fee != null ? String(event.registration_fee) : "");
  const [currency, setCurrency] = useState(event.registration_currency || "XAF");

  useEffect(() => {
    setPaid(Boolean(event.registration_paid));
    setFee(event.registration_fee != null ? String(event.registration_fee) : "");
    setCurrency(event.registration_currency || "XAF");
  }, [event.registration_paid, event.registration_fee, event.registration_currency]);

  const open = Boolean(event.registration_open);
  const link = registrationLink(event.id);

  const patch = async (payload: Parameters<typeof updateEventRegistration>[2]) => {
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      const updated = await updateEventRegistration(token, event.id, payload);
      onUpdated(updated);
      // La tâche Kanban « Ouvrir les inscriptions » et la progression changent avec l'interrupteur.
      await revalidateTipKeys("event-tasks", "events", "event");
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

  return (
    <Card title={t("registration.onlineCardTitle")}>
      <div className="d-flex align-items-center flex-wrap" style={{ gap: ".75rem 1.25rem" }}>
        <div className="custom-control custom-switch tip-reg-switch">
          <input
            id="event-reg-open"
            type="checkbox"
            className="custom-control-input"
            checked={open}
            disabled={saving}
            onChange={(e) => void patch({ registration_open: e.target.checked })}
          />
          <label className="custom-control-label" htmlFor="event-reg-open">
            {t("registration.onlineSwitchLabel")}
          </label>
        </div>
        <span className="text-muted small">
          <i className={`fas fa-circle mr-1 ${open ? "text-success" : "text-secondary"}`} style={{ fontSize: ".5rem", verticalAlign: "middle" }} />
          {open ? t("registration.onlineOpenMsg") : t("registration.onlineClosedMsg")}
        </span>
      </div>

      {open && (
        <div className="row mt-3">
          <div className="col-md-8">
            <label className="tip-reg-label">{t("registration.linkLabel")}</label>
            <div className="input-group mb-3">
              <div className="input-group-prepend">
                <span className="input-group-text tip-reg-prefix">
                  <i className="fas fa-link" />
                </span>
              </div>
              <input className="form-control" readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="input-group-append">
                <button type="button" className="btn btn-tip" onClick={() => void copy()}>
                  <i className={`fas ${copied ? "fa-check" : "fa-copy"} mr-1`} />
                  {copied ? t("registration.copied") : t("registration.copyLink")}
                </button>
                <a className="btn btn-default" href={link} target="_blank" rel="noreferrer">
                  <i className="fas fa-external-link-alt mr-1" />
                  {t("registration.openLink")}
                </a>
              </div>
            </div>
            <div className="tip-reg-count">
              <i className="fas fa-users" />
              <span>{t("registration.onlineCount")}</span>
              <strong>{event.online_registrations_count ?? 0}</strong>
            </div>

            <div className="custom-control custom-switch mb-2">
              <input
                id="event-reg-paid"
                type="checkbox"
                className="custom-control-input"
                checked={paid}
                disabled={saving}
                onChange={(e) => {
                  setPaid(e.target.checked);
                  if (!e.target.checked) void patch({ registration_paid: false });
                }}
              />
              <label className="custom-control-label" htmlFor="event-reg-paid">
                {t("registration.paidSwitch")}
              </label>
            </div>
            {paid ? (
              <>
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
                      void patch({
                        registration_paid: true,
                        registration_fee: Number(fee),
                        registration_currency: currency.trim() || "XAF",
                      })
                    }
                  >
                    {t("common.save")}
                  </button>
                </div>
                <small className="text-muted">{t("registration.paidHint")}</small>
              </>
            ) : null}
          </div>
          <div className="col-md-4 text-center">
            <div className="tip-reg-qr">
              <QRCodeSVG value={link} size={150} marginSize={0} fgColor="#2f5566" />
            </div>
            <div className="small text-muted mt-2 mb-2">{t("registration.qrHint")}</div>
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setPoster(true)}>
              <i className="fas fa-download mr-1" />
              {t("registration.posterButton")}
            </button>
          </div>
        </div>
      )}
      {poster && <EventRegistrationPoster event={event} link={link} onClose={() => setPoster(false)} />}
    </Card>
  );
}
