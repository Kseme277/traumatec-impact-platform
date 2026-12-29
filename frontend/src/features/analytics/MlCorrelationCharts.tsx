import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { useMemo } from "react";
import Card from "../../components/adminlte/Card";
import { fetchCorrelationDataset } from "../../api/analytics";
import { ApiError } from "../../api/client";
import { useTranslation } from "../../i18n/useTranslation";
import {
  apexThemeOptions,
  chartMutedTextColor,
  chartGridColor,
  chartPrimaryTextColor,
} from "../../lib/chartTheme";
import { useTheme } from "../../context/ThemeContext";
import { useTipSWR } from "../../lib/swr";
import { formatChfCompact } from "./chartFormat";
import MlEventsTable from "./MlEventsTable";

// Palette AdminLTE : vert, violet, cyan, orange, rouge.
const SCATTER_COLORS = ["#00a65a", "#605ca8", "#00c0ef", "#f39c12", "#dd4b39"];

interface MlCorrelationChartsProps {
  highlightEventId?: string;
  onSelectEvent?: (eventId: string) => void;
}

function formatR(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

function rTone(value: number | null | undefined): string {
  if (value === null || value === undefined) return "text-muted";
  const abs = Math.abs(value);
  if (abs >= 0.6) return "text-success";
  if (abs >= 0.35) return "text-warning";
  return "text-secondary";
}

const SCATTER_HEIGHT = 380;

export default function MlCorrelationCharts({
  highlightEventId,
  onSelectEvent,
}: MlCorrelationChartsProps) {
  const { t, localeTag } = useTranslation();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const {
    data: dataset,
    isLoading,
    error: swrError,
  } = useTipSWR(["analytics-correlation"] as const, (token) =>
    fetchCorrelationDataset(token),
  );

  const error = swrError
    ? swrError instanceof ApiError
      ? swrError.message
      : t("analytics.correlationLoadError")
    : null;

  const showLoading = isLoading && !dataset;

  const baseChart = useMemo(
    () => ({
      ...apexThemeOptions(isDark),
      chart: {
        fontFamily: "Source Sans Pro, sans-serif",
        foreColor: chartMutedTextColor(isDark),
        toolbar: {
          show: true,
          tools: {
            download: true,
            selection: false,
            zoom: true,
            zoomin: true,
            zoomout: true,
            pan: true,
            reset: true,
          },
        },
      },
      grid: { borderColor: chartGridColor(isDark), strokeDashArray: 4 },
    }),
    [isDark],
  );

  const scatterOptions = (
    xLabel: string,
    yLabel: string,
    opts?: { budgetXAxis?: boolean; percentXAxis?: boolean },
  ): ApexOptions => ({
    ...baseChart,
    chart: {
      ...baseChart.chart,
      type: "scatter",
      zoom: { enabled: true },
      toolbar: {
        show: true,
        tools: {
          download: true,
          selection: false,
          zoom: true,
          zoomin: true,
          zoomout: true,
          pan: true,
          reset: true,
        },
      },
    },
    colors: [SCATTER_COLORS[0], SCATTER_COLORS[4]],
    grid: {
      ...baseChart.grid,
      padding: {
        left: 8,
        right: 16,
        top: 8,
        bottom: opts?.budgetXAxis ? 12 : 4,
      },
    },
    xaxis: {
      title: {
        text: xLabel,
        style: { color: chartMutedTextColor(isDark), fontSize: "12px" },
      },
      tickAmount: opts?.budgetXAxis ? 5 : 6,
      labels: {
        rotate: opts?.budgetXAxis ? -35 : 0,
        rotateAlways: Boolean(opts?.budgetXAxis),
        hideOverlappingLabels: true,
        trim: true,
        maxHeight: opts?.budgetXAxis ? 72 : 40,
        style: { fontSize: "11px" },
        formatter: (v) => {
          const n = Number(v);
          if (opts?.budgetXAxis) return formatChfCompact(n, localeTag);
          if (opts?.percentXAxis) return `${Math.round(n)}%`;
          return n.toLocaleString(localeTag, { maximumFractionDigits: 0 });
        },
      },
      tooltip: { enabled: false },
    },
    yaxis: {
      title: {
        text: yLabel,
        style: { color: chartMutedTextColor(isDark), fontSize: "12px" },
      },
      labels: {
        formatter: (v) => {
          const n = Number(v);
          if (yLabel.includes("%") || yLabel.toLowerCase().includes("risque"))
            return `${Math.round(n)}%`;
          return n.toLocaleString(localeTag, { maximumFractionDigits: 0 });
        },
      },
    },
    legend: { show: true, position: "top" },
    markers: { size: 6, strokeWidth: 0, hover: { size: 9 } },
    tooltip: {
      ...baseChart.tooltip,
      x: {
        formatter: (v) => {
          const n = Number(v);
          if (opts?.budgetXAxis) return formatChfCompact(n, localeTag);
          if (opts?.percentXAxis) return `${n.toFixed(1)}%`;
          return String(v);
        },
      },
    },
  });

  const budgetRiskSeries = useMemo(() => {
    if (!dataset) return [];
    const normal = dataset.items.filter((i) => i.event_id !== highlightEventId);
    const highlighted = dataset.items.filter(
      (i) => i.event_id === highlightEventId,
    );
    return [
      {
        name: t("analytics.correlationAllEvents"),
        data: normal.map(
          (i) => [i.amount_chf, i.risk_score] as [number, number],
        ),
      },
      {
        name: t("analytics.correlationSelected"),
        data: highlighted.map(
          (i) => [i.amount_chf, i.risk_score] as [number, number],
        ),
      },
    ];
  }, [dataset, highlightEventId, t]);

  const budgetParticipantsSeries = useMemo(() => {
    if (!dataset) return [];
    return [
      {
        name: t("analytics.predictedParticipants"),
        data: dataset.items.map(
          (i) => [i.amount_chf, i.predicted_participants] as [number, number],
        ),
      },
    ];
  }, [dataset, t]);

  const riskParticipantsSeries = useMemo(() => {
    if (!dataset) return [];
    return [
      {
        name: t("analytics.correlationRiskVsAffluence"),
        data: dataset.items.map(
          (i) => [i.risk_score, i.predicted_participants] as [number, number],
        ),
      },
    ];
  }, [dataset, t]);

  const themeBarOptions: ApexOptions = useMemo(
    () => ({
      ...baseChart,
      chart: { ...baseChart.chart, type: "bar", stacked: false },
      colors: [SCATTER_COLORS[0], SCATTER_COLORS[2]],
      plotOptions: {
        bar: { horizontal: false, columnWidth: "55%", borderRadius: 4 },
      },
      xaxis: { categories: dataset?.by_theme.map((x) => x.theme) ?? [] },
      legend: { position: "top" },
    }),
    [baseChart, dataset?.by_theme, t],
  );

  const themeBarSeries = useMemo(
    () =>
      dataset
        ? [
            {
              name: t("analytics.avgRisk"),
              type: "column",
              data: dataset.by_theme.map((x) => x.avg_risk),
            },
            {
              name: t("analytics.avgParticipants"),
              type: "column",
              data: dataset.by_theme.map((x) => x.avg_predicted_participants),
            },
          ]
        : [],
    [dataset, t],
  );

  const cityBarOptions: ApexOptions = useMemo(
    () => ({
      ...baseChart,
      chart: { ...baseChart.chart, type: "bar" },
      colors: [SCATTER_COLORS[1]],
      plotOptions: {
        bar: { horizontal: true, barHeight: "65%", borderRadius: 4 },
      },
      xaxis: {
        labels: {
          formatter: (v) =>
            Number(v).toLocaleString(localeTag, { maximumFractionDigits: 0 }),
        },
      },
      yaxis: {
        labels: {
          maxWidth: 120,
          style: { fontSize: "11px" },
        },
      },
      dataLabels: { enabled: false },
    }),
    [baseChart, localeTag],
  );

  const heatmapOptions: ApexOptions = useMemo(() => {
    const labels = [
      t("analytics.corrBudget"),
      t("analytics.budgetRisk"),
      t("analytics.predictedParticipants"),
      t("analytics.corrRealParticipants"),
    ];
    const options = {
      ...baseChart,
      chart: { ...baseChart.chart, type: "heatmap" },
      dataLabels: {
        enabled: true,
        style: { colors: [chartPrimaryTextColor(isDark)] },
        formatter: (val: number | null | undefined) =>
          val === null || val === undefined ? "—" : Number(val).toFixed(2),
      },
      plotOptions: {
        heatmap: {
          shadeIntensity: 0.5,
          colorScale: {
            ranges: [
              {
                from: -1,
                to: -0.35,
                color: "#dd4b39",
                name: t("analytics.corrNegative"),
              },
              {
                from: -0.34,
                to: 0.34,
                color: "#adb5bd",
                name: t("analytics.corrWeak"),
              },
              {
                from: 0.35,
                to: 1,
                color: "#00a65a",
                name: t("analytics.corrPositive"),
              },
            ],
          },
        },
      },
      xaxis: { categories: labels },
      yaxis: { categories: labels },
    };
    return options as unknown as ApexOptions;
  }, [baseChart, isDark, t]);

  const heatmapSeries = useMemo(() => {
    if (!dataset) return [];
    const c = dataset.coefficients;
    const vals = [
      [
        1,
        c.budget_risk,
        c.budget_predicted_participants,
        c.budget_real_participants,
      ],
      [c.budget_risk, 1, c.risk_predicted_participants, null],
      [c.budget_predicted_participants, c.risk_predicted_participants, 1, null],
      [c.budget_real_participants, null, null, 1],
    ];
    const labels = [
      t("analytics.corrBudget"),
      t("analytics.budgetRisk"),
      t("analytics.predictedParticipants"),
      t("analytics.corrRealParticipants"),
    ];
    return labels.map((name, rowIdx) => ({
      name,
      data: labels.map((_, colIdx) => ({
        x: labels[colIdx],
        y: vals[rowIdx][colIdx] ?? 0,
      })),
    }));
  }, [dataset, t]);

  const emptyMonthSeries = {
    months: [] as number[],
    risk: [] as number[],
    parts: [] as number[],
  };

  const monthSeries = useMemo(() => {
    if (!dataset) return emptyMonthSeries;
    const byMonth = new Map<number, { risk: number[]; parts: number[] }>();
    for (const item of dataset.items) {
      if (!item.event_month) continue;
      const bucket = byMonth.get(item.event_month) ?? { risk: [], parts: [] };
      bucket.risk.push(item.risk_score);
      bucket.parts.push(item.predicted_participants);
      byMonth.set(item.event_month, bucket);
    }
    const months = [...byMonth.keys()].sort((a, b) => a - b);
    return {
      months,
      risk: months.map((m) => {
        const b = byMonth.get(m)!;
        return (
          Math.round((b.risk.reduce((a, v) => a + v, 0) / b.risk.length) * 10) /
          10
        );
      }),
      parts: months.map((m) => {
        const b = byMonth.get(m)!;
        return Math.round(b.parts.reduce((a, v) => a + v, 0) / b.parts.length);
      }),
    };
  }, [dataset]);

  const monthOptions: ApexOptions = useMemo(
    () => ({
      ...baseChart,
      chart: { ...baseChart.chart, type: "line" },
      colors: [SCATTER_COLORS[0], SCATTER_COLORS[3]],
      stroke: { width: [3, 3], curve: "smooth" },
      xaxis: {
        categories: (monthSeries.months ?? []).map((m) =>
          new Date(2026, m - 1, 1).toLocaleString(localeTag, {
            month: "short",
          }),
        ),
      },
      yaxis: [
        { title: { text: t("analytics.avgRisk") } },
        { opposite: true, title: { text: t("analytics.avgParticipants") } },
      ],
    }),
    [baseChart, localeTag, monthSeries.months, t],
  );

  if (showLoading) {
    return (
      <div className="d-flex align-items-center justify-content-center py-5 text-muted">
        <i className="fas fa-spinner fa-spin mr-2" />
        {t("analytics.correlationLoading")}
      </div>
    );
  }

  if (error || !dataset || dataset.items.length === 0) {
    return (
      <Card title={t("analytics.correlationTitle")} color="info">
        <p className="text-muted">{t("analytics.correlationDesc")}</p>
        <p className="py-4 text-center text-muted mb-0">
          {error ?? t("analytics.correlationNoData")}
        </p>
      </Card>
    );
  }

  const coeffs = [
    {
      label: t("analytics.corrBudgetRisk"),
      value: dataset.coefficients.budget_risk,
    },
    {
      label: t("analytics.corrBudgetPredicted"),
      value: dataset.coefficients.budget_predicted_participants,
    },
    {
      label: t("analytics.corrRiskPredicted"),
      value: dataset.coefficients.risk_predicted_participants,
    },
    {
      label: t("analytics.corrBudgetReal"),
      value: dataset.coefficients.budget_real_participants,
    },
  ];

  return (
    <div>
      <div className="mb-3">
        <h2 className="h4 font-weight-bold mb-1">
          {t("analytics.correlationTitle")}
        </h2>
        <p className="text-muted mb-0">{t("analytics.correlationDesc")}</p>
      </div>

      <div className="row">
        {coeffs.map((c) => (
          <div key={c.label} className="col-sm-6 col-xl-3">
            <div className="info-box">
              <div className="info-box-content">
                <span className="info-box-text">{c.label}</span>
                <span
                  className={`info-box-number ${rTone(c.value)}`}
                  style={{ fontSize: "1.6rem" }}
                >
                  {formatR(c.value)}
                </span>
                <small className="text-muted">{t("analytics.pearsonR")}</small>
              </div>
            </div>
          </div>
        ))}
      </div>

      {onSelectEvent && (
        <MlEventsTable
          items={dataset.items}
          selectedEventId={highlightEventId}
          onSelectEvent={onSelectEvent}
        />
      )}

      <div className="row">
        <div className="col-xl-6">
          <Card title={t("analytics.scatterBudgetRisk")}>
            <p className="text-muted">{t("analytics.scatterBudgetRiskDesc")}</p>
            <div style={{ minWidth: 0, overflowX: "auto" }}>
              <Chart
                options={scatterOptions(
                  t("analytics.corrBudgetChf"),
                  t("analytics.budgetRiskPct"),
                  { budgetXAxis: true },
                )}
                series={budgetRiskSeries}
                type="scatter"
                height={SCATTER_HEIGHT}
                width="100%"
              />
            </div>
          </Card>
        </div>
        <div className="col-xl-6">
          <Card title={t("analytics.scatterBudgetParticipants")}>
            <p className="text-muted">
              {t("analytics.scatterBudgetParticipantsDesc")}
            </p>
            <div style={{ minWidth: 0, overflowX: "auto" }}>
              <Chart
                options={scatterOptions(
                  t("analytics.corrBudgetChf"),
                  t("analytics.participantsCount"),
                  { budgetXAxis: true },
                )}
                series={budgetParticipantsSeries}
                type="scatter"
                height={SCATTER_HEIGHT}
                width="100%"
              />
            </div>
          </Card>
        </div>
        <div className="col-xl-6">
          <Card title={t("analytics.scatterRiskParticipants")}>
            <p className="text-muted">
              {t("analytics.scatterRiskParticipantsDesc")}
            </p>
            <div style={{ minWidth: 0, overflowX: "auto" }}>
              <Chart
                options={scatterOptions(
                  t("analytics.budgetRiskPct"),
                  t("analytics.participantsCount"),
                  { percentXAxis: true },
                )}
                series={riskParticipantsSeries}
                type="scatter"
                height={SCATTER_HEIGHT}
                width="100%"
              />
            </div>
          </Card>
        </div>
        <div className="col-xl-6">
          <Card title={t("analytics.heatmapTitle")}>
            <p className="text-muted">{t("analytics.heatmapDesc")}</p>
            <div style={{ minWidth: 0, overflowX: "auto" }}>
              <Chart
                options={heatmapOptions}
                series={heatmapSeries}
                type="heatmap"
                height={SCATTER_HEIGHT}
                width="100%"
              />
            </div>
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-xl-6">
          <Card title={t("analytics.byThemeTitle")}>
            <p className="text-muted">{t("analytics.byThemeDesc")}</p>
            <Chart
              options={themeBarOptions}
              series={themeBarSeries}
              type="bar"
              height={320}
            />
          </Card>
        </div>
        <div className="col-xl-6">
          <Card title={t("analytics.byCityTitle")}>
            <p className="text-muted">{t("analytics.byCityDesc")}</p>
            <Chart
              options={cityBarOptions}
              series={[
                {
                  name: t("analytics.avgParticipants"),
                  data: dataset.by_city.map((x) => ({
                    x: x.city,
                    y: x.avg_predicted_participants,
                  })),
                },
              ]}
              type="bar"
              height={320}
            />
          </Card>
        </div>
      </div>

      {monthSeries.months.length > 1 && (
        <Card title={t("analytics.byMonthTitle")}>
          <p className="text-muted">{t("analytics.byMonthDesc")}</p>
          <Chart
            options={monthOptions}
            series={[
              {
                name: t("analytics.avgRisk"),
                type: "line",
                data: monthSeries.risk,
              },
              {
                name: t("analytics.avgParticipants"),
                type: "line",
                data: monthSeries.parts,
              },
            ]}
            type="line"
            height={300}
          />
        </Card>
      )}
    </div>
  );
}
