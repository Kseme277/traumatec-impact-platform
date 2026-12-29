import { Link } from "react-router";
import Card from "../../components/adminlte/Card";
import { DOCS_URL, isDocsConfigured } from "../../config/docs";
import { useTranslation } from "../../i18n/useTranslation";

export default function DocumentsModuleCard({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const docsConfigured = isDocsConfigured();

  return (
    <Card className={className}>
      <div className="d-flex align-items-start">
        <div
          className="d-flex align-items-center justify-content-center mr-3 flex-shrink-0 text-white"
          style={{ width: 48, height: 48, background: "var(--tip-card-accent)" }}
        >
          <i className="fas fa-file-alt fa-lg" />
        </div>
        <div className="flex-grow-1" style={{ minWidth: 0 }}>
          <h3 className="h5 font-weight-bold mb-1">{t("documents.moduleTitle")}</h3>
          <p className="text-muted mb-3">{t("documents.moduleDesc")}</p>
          <div className="d-flex flex-wrap" style={{ gap: 8 }}>
            {docsConfigured ? (
              <a
                href={DOCS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm btn-success"
              >
                {t("docs.open")}
              </a>
            ) : null}
            <Link to="/documents/templates" className={`btn btn-sm ${docsConfigured ? "btn-default" : "btn-success"}`}>
              {t("documents.templatesTip")}
            </Link>
            <Link to="/documents/generation" className="btn btn-sm btn-default">
              <i className="fas fa-file mr-1" />
              {t("documents.generationTip")}
            </Link>
          </div>
        </div>
      </div>
    </Card>
  );
}
