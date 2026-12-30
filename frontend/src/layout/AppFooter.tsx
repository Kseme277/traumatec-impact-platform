import { useTranslation } from "../i18n/useTranslation";

export default function AppFooter() {
  const { t } = useTranslation();
  return (
    <footer className="main-footer small">
      <div className="float-right d-none d-sm-inline">v{__APP_VERSION__}</div>
      <strong>
        Copyright &copy; {new Date().getFullYear()} <a href="/">{t("common.appName")}</a>.
      </strong>{" "}
      All rights reserved.
    </footer>
  );
}
