import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import { useState } from "react";
import Card from "../components/adminlte/Card";
import PageMeta from "../components/common/PageMeta";
import PackageTemplatesManager from "../features/documents/PackageTemplatesManager";
import TemplateVariablesGuide from "../features/documents/TemplateVariablesGuide";
import { useTipAuth } from "../context/TipAuthContext";
import { useTranslation } from "../i18n/useTranslation";

export default function DocumentsTemplatesPage() {
  const { t } = useTranslation();
  const { isAdmin } = useTipAuth();
  const [showVars, setShowVars] = useState(false);

  return (
    <>
      <PageMeta
        title={`${t("documents.templatesTitle")} | TIP`}
        description={t("documents.templatesMeta")}
      />
      <AdminBreadcrumb
        pageTitle={t("documents.templatesTitle")}
        crumbs={[{ label: t("nav.documents"), to: "/documents/templates" }]}
      />

      <Card bodyClassName="p-4" className="mb-4">
        <PackageTemplatesManager isAdmin={isAdmin} />
      </Card>

      <div className="mb-4">
        <button
          type="button"
          className="btn btn-link p-0"
          aria-expanded={showVars}
          onClick={() => setShowVars((v) => !v)}
        >
          <i className={`fas fa-chevron-${showVars ? "down" : "right"} mr-1`} aria-hidden />
          {t("documents.variablesTitle")}
        </button>
        {showVars ? (
          <Card className="mt-2" bodyClassName="p-4">
            <TemplateVariablesGuide />
          </Card>
        ) : null}
      </div>
    </>
  );
}
