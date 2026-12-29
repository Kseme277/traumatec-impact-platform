import { useTranslation } from "../../i18n/useTranslation";
import { PACKAGE_GENERATION_LEAD_MONTHS } from "./packageGenerationUrgency";

export default function PackageGenerationLegend() {
  const { t } = useTranslation();

  return (
    <p className="small text-muted mb-3">
      {t("events.packageDueLegend").replace("{months}", String(PACKAGE_GENERATION_LEAD_MONTHS))}
    </p>
  );
}
