import { useTranslation } from "../i18n/useTranslation";

export default function AppFooter() {
  const { t } = useTranslation();
  return (
    <footer className="main-footer text-center text-muted small py-2">
      {t("common.appName")} — &copy; {new Date().getFullYear()} Traumatec
    </footer>
  );
}
