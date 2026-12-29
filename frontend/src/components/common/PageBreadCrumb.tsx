import { Link } from "react-router";
import { useTranslation } from "../../i18n/useTranslation";

interface BreadcrumbProps {
  pageTitle: string;
}

const PageBreadcrumb: React.FC<BreadcrumbProps> = ({ pageTitle }) => {
  const { t } = useTranslation();

  return (
    <nav className="tip-breadcrumb" aria-label={t("common.breadcrumb")}>
      <Link to="/dashboard" className="tip-breadcrumb-home" title={t("nav.home")}>
        <i className="fas fa-home" aria-hidden="true" />
      </Link>
      <span className="tip-breadcrumb-title">{pageTitle}</span>
    </nav>
  );
};

export default PageBreadcrumb;
