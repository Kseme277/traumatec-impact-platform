import type { ReactNode } from "react";
import { useTranslation } from "../../i18n/useTranslation";

interface TemplateErrorPageProps {
  /** Code affiché en grand (404, 403, 500…). */
  code: string | number;
  /** warning (jaune) ou danger (rouge), comme le gabarit AdminLTE. */
  tone?: "warning" | "danger";
  title: string;
  message: ReactNode;
  actions?: ReactNode;
}

/** Page d'erreur au format AdminLTE (error-page / headline / error-content). */
export default function TemplateErrorPage({ code, tone = "warning", title, message, actions }: TemplateErrorPageProps) {
  const { t } = useTranslation();
  return (
    <div className="d-flex flex-column align-items-center justify-content-center p-4" style={{ minHeight: "100vh", background: "var(--tip-content-bg, #f4f6f9)" }}>
      <section className="content" style={{ width: "100%", maxWidth: 760 }}>
        <div className="error-page">
          <h2 className={`headline text-${tone}`}>{code}</h2>
          <div className="error-content">
            <h3>
              <i className={`fas fa-exclamation-triangle text-${tone} mr-2`} />
              {title}
            </h3>
            <p>{message}</p>
            {actions ? <div className="mt-3">{actions}</div> : null}
          </div>
        </div>
      </section>
      <p className="text-muted small mt-5">
        &copy; {new Date().getFullYear()} — {t("common.appName")}
      </p>
    </div>
  );
}
