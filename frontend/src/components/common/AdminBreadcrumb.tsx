import { Link } from "react-router";
import { useTranslation } from "../../i18n/useTranslation";

type Crumb = {
  label: string;
  to?: string;
};

interface AdminBreadcrumbProps {
  pageTitle: string;
  crumbs?: Crumb[];
}

function truncateBreadcrumbLabel(label: string | undefined, max = 42): string {
  if (!label) return "";
  if (label.length <= max) return label;
  return `${label.slice(0, max - 1)}…`;
}

export default function AdminBreadcrumb({ pageTitle, crumbs = [] }: AdminBreadcrumbProps) {
  const { t } = useTranslation();
  const shortTitle = truncateBreadcrumbLabel(pageTitle);

  return (
    <nav className="tip-breadcrumb" aria-label={t("common.breadcrumb")} style={{ flexWrap: "wrap" }}>
      <Link to="/dashboard" className="tip-breadcrumb-home" title={t("nav.home")}>
        <i className="fas fa-home" aria-hidden="true" />
      </Link>
      {crumbs.map((crumb) => (
        <span key={crumb.label} className="tip-breadcrumb-title text-truncate" style={{ maxWidth: "16rem" }}>
          {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : crumb.label}
          <i className="fas fa-angle-right text-muted ml-3" aria-hidden="true" />
        </span>
      ))}
      <span className="tip-breadcrumb-title text-truncate font-weight-bold" style={{ maxWidth: "28rem" }} title={pageTitle}>
        {shortTitle}
      </span>
    </nav>
  );
}
