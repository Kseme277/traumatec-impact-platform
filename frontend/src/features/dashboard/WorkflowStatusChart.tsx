import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import type { WorkflowStats } from "../../api/workflow";
import type { WorkflowStatus } from "../documents/types";
import { useTheme } from "../../context/ThemeContext";
import { useTranslation } from "../../i18n/useTranslation";
import { apexThemeOptions, chartMutedTextColor, CHART_COLORS } from "../../lib/chartTheme";
import { workflowStatusLabel } from "../auth/types";

const COLORS: Record<WorkflowStatus, string> = {
  generated: CHART_COLORS.info,
  submitted: CHART_COLORS.primary,
  under_procedure_review: CHART_COLORS.warning,
  procedure_rejected: CHART_COLORS.danger,
  procedure_approved: CHART_COLORS.teal,
  under_final_validation: CHART_COLORS.orange,
  validator_rejected: CHART_COLORS.purple,
  approved: CHART_COLORS.success,
};

/** Répartition des paquets par statut (barres horizontales, une couleur par statut). */
export default function WorkflowStatusChart({ stats, statuses }: { stats: WorkflowStats | null; statuses: WorkflowStatus[] }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const rows = statuses.map((s) => ({ s, n: stats?.[s] ?? 0 }));
  const options: ApexOptions = {
    ...apexThemeOptions(isDark),
    chart: { type: "bar", toolbar: { show: false }, background: "transparent", fontFamily: "Source Sans Pro, sans-serif", foreColor: chartMutedTextColor(isDark) },
    plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 3, barHeight: "62%" } },
    colors: rows.map((r) => COLORS[r.s]),
    dataLabels: { enabled: true, style: { fontWeight: 700 } },
    legend: { show: false },
    grid: { show: false },
    xaxis: { categories: rows.map((r) => workflowStatusLabel(r.s, t)), labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 160 } },
  };
  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <i className="fas fa-tasks mr-1" />
          {t("dashStats.packagesByStatus")}
        </h3>
      </div>
      <div className="card-body">
        {stats ? (
          <Chart key={`wf-${theme}`} options={options} type="bar" height={Math.max(220, rows.length * 44)} series={[{ name: t("dashStats.packages"), data: rows.map((r) => r.n) }]} />
        ) : (
          <div className="text-center text-muted py-5">—</div>
        )}
      </div>
    </div>
  );
}
