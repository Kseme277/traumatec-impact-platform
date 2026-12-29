import { useEffect, useState } from "react";
import { useTranslation } from "../../i18n/useTranslation";

interface TipSplashLoaderProps {
  message?: string;
  className?: string;
  showMessage?: boolean;
}

/** Écran de chargement : logo TIP, spinner, barre de progression et pourcentage. */
export default function TipSplashLoader({ message, className = "", showMessage = true }: TipSplashLoaderProps) {
  const { t } = useTranslation();
  const displayMessage = message ?? t("auth.loadingWorkspace");
  const [progress, setProgress] = useState(0);

  // Progression simulée : rapide au début, ralentit vers 95 % en attendant la fin réelle du chargement.
  useEffect(() => {
    const id = window.setInterval(() => {
      setProgress((p) => Math.min(95, p + Math.max(1, (95 - p) * 0.12)));
    }, 180);
    return () => window.clearInterval(id);
  }, []);

  const pct = Math.round(progress);

  return (
    <div
      className={["tip-splash d-flex flex-column align-items-center justify-content-center p-4", className]
        .filter(Boolean)
        .join(" ")}
      style={{ minHeight: "100vh" }}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={t("auth.loadingPage")}
    >
      <div className="tip-splash-logo mb-5">
        <img src="/images/logo/tip-logo.svg" alt="TIP" />
      </div>
      <div className="tip-splash-spinner mb-4" aria-hidden />
      <div className="progress" style={{ width: 250, height: 6, borderRadius: 3 }}>
        <div
          className="progress-bar"
          style={{ width: `${pct}%`, background: "var(--tip-card-accent)", transition: "width 0.2s ease" }}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
      {showMessage && displayMessage ? <p className="mt-3 mb-1 text-muted">{displayMessage}</p> : null}
      <small className="font-weight-bold" style={{ color: "var(--tip-card-accent)" }}>
        {pct}%
      </small>
    </div>
  );
}
