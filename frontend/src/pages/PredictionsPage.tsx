import { useState } from "react";
import PageMeta from "../components/common/PageMeta";
import MlCorrelationCharts from "../features/analytics/MlCorrelationCharts";
import PredictiveGauges from "../features/analytics/PredictiveGauges";
import { useTranslation } from "../i18n/useTranslation";

export default function PredictionsPage() {
  const { t } = useTranslation();
  const [selectedEventId, setSelectedEventId] = useState("");

  return (
    <>
      <PageMeta title={t("analytics.pageTitle")} description={t("analytics.pageDesc")} />
      <div className="mb-3">
        <h1 className="h4 mb-1">{t("analytics.pageHeading")}</h1>
        <p className="text-muted mb-0">{t("analytics.pageDesc")}</p>
      </div>
      <div className="mb-4">
        <PredictiveGauges selectedEventId={selectedEventId} onSelectedEventIdChange={setSelectedEventId} />
      </div>
      <MlCorrelationCharts
        highlightEventId={selectedEventId || undefined}
        onSelectEvent={setSelectedEventId}
      />
    </>
  );
}
