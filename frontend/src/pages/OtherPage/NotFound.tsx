import { Link } from "react-router";
import PageMeta from "../../components/common/PageMeta";
import TemplateErrorPage from "../../components/common/TemplateErrorPage";
import { useTranslation } from "../../i18n/useTranslation";

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <>
      <PageMeta title={`${t("notFound.title")} | ${t("common.appName")}`} description={t("notFound.message")} />
      <TemplateErrorPage
        code={404}
        tone="warning"
        title={t("notFound.error")}
        message={t("notFound.message")}
        actions={
          <Link to="/" className="btn btn-tip">
            {t("notFound.backHome")}
          </Link>
        }
      />
    </>
  );
}
