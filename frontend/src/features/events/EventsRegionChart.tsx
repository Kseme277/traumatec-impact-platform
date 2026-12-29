import Chart from "react-apexcharts";
import { ApexOptions } from "apexcharts";
import Card from "../../components/adminlte/Card";
import TableLoader from "../../components/common/TableLoader";
import { useTranslation } from "../../i18n/useTranslation";
import { chartEntries, truncateLabel } from "./chartLabels";

interface EventsRegionChartProps {
  byRegion: Record<string, number>;
  isLoading?: boolean;
}

export default function EventsRegionChart({ byRegion, isLoading = false }: EventsRegionChartProps) {
  const { t, localeTag } = useTranslation();
  const { categories, values } = chartEntries(byRegion, t("common.notProvided"));
  const chartHeight = Math.max(280, categories.length * 32);

  const options: ApexOptions = {
    colors: ["#487a91"],
    chart: {
      fontFamily: "Source Sans Pro, sans-serif",
      type: "bar",
      height: chartHeight,
      toolbar: { show: false },
    },
    plotOptions: {
      bar: {
        horizontal: true,
        barHeight: "70%",
        borderRadius: 6,
        borderRadiusApplication: "end",
      },
    },
    dataLabels: { enabled: false },
    xaxis: {
      categories,
      labels: {
        formatter: (val) => {
          const n = Number(val);
          return Number.isFinite(n) ? Math.round(n).toLocaleString(localeTag) : "";
        },
      },
    },
    yaxis: {
      labels: {
        style: { fontSize: "12px" },
        maxWidth: 160,
        formatter: (val) => truncateLabel(String(val), 28),
      },
    },
    grid: { strokeDashArray: 4, padding: { left: 8 } },
    tooltip: {
      y: {
        formatter: (_value, opts) => {
          const label = categories[opts.dataPointIndex] ?? "";
          const count = values[opts.dataPointIndex] ?? 0;
          return `${label} : ${count.toLocaleString(localeTag)} ${t("charts.eventsCount")}`;
        },
      },
    },
  };

  if (isLoading) {
    return (
      <Card title={t("charts.regions")}>
        <p className="text-muted small">{t("charts.regionsDesc")}</p>
        <TableLoader message={t("charts.loadingStats")} />
      </Card>
    );
  }

  if (categories.length === 0) {
    return (
      <Card title={t("charts.regions")}>
        <p className="text-muted small">{t("charts.regionsDesc")}</p>
        <p className="py-5 text-center text-muted mb-0">
          {t("charts.noRegion")}
        </p>
      </Card>
    );
  }

  return (
    <Card title={t("charts.regions")}>
        <p className="text-muted small">{t("charts.regionsTop")}</p>
      <Chart
        options={options}
        series={[{ name: t("charts.events"), data: values }]}
        type="bar"
        height={chartHeight}
      />
    </Card>
  );
}
