import Chart from "react-apexcharts";
import { ApexOptions } from "apexcharts";
import Card from "../../components/adminlte/Card";
import TableLoader from "../../components/common/TableLoader";
import { useTranslation } from "../../i18n/useTranslation";

const STATUS_COLORS: Record<string, string> = {
  Open: "#00a65a",
  Closed: "#f39c12",
  Cancelled: "#dd4b39",
  Unknown: "#999999",
};

interface EventsProjectStatusChartProps {
  byProjectStatus: Record<string, number>;
  isLoading?: boolean;
}

export default function EventsProjectStatusChart({
  byProjectStatus,
  isLoading = false,
}: EventsProjectStatusChartProps) {
  const { t, localeTag } = useTranslation();
  const labels = Object.keys(byProjectStatus);
  const series = Object.values(byProjectStatus);
  const colors = labels.map((label) => STATUS_COLORS[label] ?? STATUS_COLORS.Unknown);

  const options: ApexOptions = {
    colors,
    chart: {
      fontFamily: "Source Sans Pro, sans-serif",
      type: "donut",
      height: 300,
    },
    labels,
    legend: {
      position: "bottom",
      fontSize: "13px",
    },
    dataLabels: { enabled: true, formatter: (val) => `${Math.round(Number(val))}%` },
    plotOptions: {
      pie: {
        donut: {
          size: "62%",
          labels: {
            show: true,
            total: {
              show: true,
              label: t("charts.projects"),
              formatter: () =>
                series.reduce((sum, value) => sum + value, 0).toLocaleString(localeTag),
            },
          },
        },
      },
    },
    tooltip: { y: { formatter: (value) => `${value} ${t("charts.projectCount")}` } },
  };

  if (isLoading) {
    return (
      <Card title={t("charts.projectStatus")}>
        <p className="text-muted small">{t("charts.projectStatusDesc")}</p>
        <TableLoader message={t("charts.loadingStats")} />
      </Card>
    );
  }

  if (labels.length === 0) {
    return (
      <Card title={t("charts.projectStatus")}>
        <p className="text-muted small">{t("charts.projectStatusDesc")}</p>
        <p className="py-5 text-center text-muted mb-0">
          {t("charts.noData")}
        </p>
      </Card>
    );
  }

  return (
    <Card title={t("charts.projectStatus")}>
        <p className="text-muted small">{t("charts.projectStatusBreakdown")}</p>
      <Chart options={options} series={series} type="donut" height={300} />
    </Card>
  );
}
