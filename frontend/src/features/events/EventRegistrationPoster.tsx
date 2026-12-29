import { useEffect } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "../../i18n/useTranslation";
import { formatDateRangeFr } from "./eventDates";
import type { Evenement } from "./types";
import "./EventRegistrationPoster.css";

interface Props {
  event: Evenement;
  link: string;
  onClose: () => void;
}

/** Aperçu + impression de l'affiche d'inscription (sans tarif). */
export default function EventRegistrationPoster({ event, link, onClose }: Props) {
  const { t } = useTranslation();
  const place = [event.city, event.country].filter(Boolean).join(", ");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.classList.add("tip-poster-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("tip-poster-open");
    };
  }, [onClose]);

  return createPortal(
    <div className="tip-poster-overlay" role="dialog" aria-modal="true" aria-label={t("registration.posterTitle")}>
      <div className="tip-poster-toolbar">
        <strong>{t("registration.posterTitle")}</strong>
        <span className="tip-poster-actions">
          <button type="button" className="btn btn-sm btn-tip" onClick={() => window.print()}>
            <i className="fas fa-print mr-1" />
            {t("registration.posterPrint")}
          </button>
          <button type="button" className="btn btn-sm btn-default" onClick={onClose}>
            {t("common.close")}
          </button>
        </span>
      </div>
      <div className="tip-poster-scroll">
        <article className="tip-poster">
          <header className="tip-poster-head">
            <span className="tip-poster-logo">
              <img src="/images/logo/tip-logo.svg" alt="TIP" />
            </span>
            <span className="tip-poster-brand">Traumatec Impact Platform</span>
          </header>
          <div className="tip-poster-body">
            <p className="tip-poster-kicker">{t("registration.posterKicker")}</p>
            <h1 className="tip-poster-title">{event.title}</h1>
            <p className="tip-poster-meta">
              <i className="far fa-calendar-alt" /> {formatDateRangeFr(event.start_date, event.end_date)}
            </p>
            {place && (
              <p className="tip-poster-meta">
                <i className="fas fa-map-marker-alt" /> {place}
              </p>
            )}
            <div className="tip-poster-qr">
              <QRCodeSVG value={link} size={360} marginSize={0} fgColor="#0D416B" />
            </div>
            <p className="tip-poster-scan">{t("registration.posterScan")}</p>
            <p className="tip-poster-link">{link}</p>
          </div>
          <footer className="tip-poster-foot" />
        </article>
      </div>
    </div>,
    document.body,
  );
}
