import { useMemo } from "react";
import Chart from "react-apexcharts";
import { ApexOptions } from "apexcharts";
import Card from "../../components/adminlte/Card";
import TableLoader from "../../components/common/TableLoader";
import { useTranslation } from "../../i18n/useTranslation";
import { chartEntries } from "./chartLabels";

const TYPE_COLORS = ["#00a65a", "#f39c12", "#dd4b39", "#00c0ef", "#605ca8", "#487a91", "#39cccc", "#d81b60", "#3c8dbc", "#999999"];

interface EventsTypeChartProps {
  byType: Record<string, number>;
  isLoading?: boolean;
}

function truncateCenterLabel(label: string, max = 26): string {
  if (label.length <= max) return label;
  return `${label.slice(0, max - 1)}…`;
}

export default function EventsTypeChart({ byType, isLoading = false }: EventsTypeChartProps) {
  const { t, localeTag } = useTranslation();
  const { categories, values } = chartEntries(byType, t("common.notProvided"));
  const total = values.reduce((sum, value) => sum + value, 0);
  const colors = categories.map((_, index) => TYPE_COLORS[index % TYPE_COLORS.length]);

  const options: ApexOptions = useMemo(
    () => ({
      colors,
      chart: {
        fontFamily: "Source Sans Pro, sans-serif",
        type: "donut",
        height: 300,
        foreColor: "#6c757d",
      },
      labels: categories,
      legend: { show: false },
      dataLabels: { enabled: false },
      stroke: { width: 0 },
      plotOptions: {
        pie: {
          expandOnClick: false,
          donut: {
            size: "72%",
            labels: {
              show: true,
              name: {
                show: true,
                fontSize: "13px",
                offsetY: -4,
                color: "#6c757d",
                formatter: (label) => truncateCenterLabel(String(label)),
              },
              value: {
                show: true,
                fontSize: "22px",
                fontWeight: 600,
                color: "#212529",
                formatter: (value) => Number(value).toLocaleString(localeTag),
              },
              total: {
                show: true,
                showAlways: true,
                label: t("charts.total"),
                fontSize: "12px",
                color: "#6c757d",
                formatter: (w) =>
                  w.globals.seriesTotals
                    .reduce((sum: number, value: number) => sum + value, 0)
                    .toLocaleString(localeTag),
              },
            },
          },
        },
      },
      states: {
        hover: { filter: { type: "lighten", value: 0.08 } },
        active: { filter: { type: "none" } },
      },
      tooltip: {
        y: {
          formatter: (value) => {
            const count = Number(value);
            const percent = total > 0 ? Math.round((count / total) * 100) : 0;
            return `${count.toLocaleString(localeTag)} ${t("charts.eventsCount")} · ${percent}%`;
          },
        },
      },
    }),
    [categories, colors, localeTag, t, total],
  );

  if (isLoading) {
    return (
      <Card title={t("charts.eventTypes")}>
        <p className="text-muted small">{t("charts.eventTypesDesc")}</p>
        <TableLoader message={t("common.loading")} />
      </Card>
    );
  }

  if (categories.length === 0) {
    return (
      <Card title={t("charts.eventTypes")}>
        <p className="text-muted small">{t("charts.eventTypesDesc")}</p>
        <p className="py-5 text-center text-muted mb-0">
          {t("charts.noData")}
        </p>
      </Card>
    );
  }

  return (
    <Card title={t("charts.eventTypes")}>
        <p className="text-muted small">{t("charts.eventTypesDesc")}</p>
      <Chart options={options} series={values} type="donut" height={300} />
    </Card>
  );
}
