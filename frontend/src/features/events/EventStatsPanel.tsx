import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import Card from "../../components/adminlte/Card";
import SmallBox from "../../components/adminlte/SmallBox";
import { fetchEventAttendanceStats, type StatBucket } from "../../api/registration";
import { useRoleLabel } from "../participants/RoleSelect";
import { useTheme } from "../../context/ThemeContext";
import { useTranslation } from "../../i18n/useTranslation";
import { apexThemeOptions, chartMutedTextColor, CHART_COLORS } from "../../lib/chartTheme";
import { useTipSWR } from "../../lib/swr";

function baseOptions(isDark: boolean): ApexOptions {
  return {
    ...apexThemeOptions(isDark),
    chart: { toolbar: { show: false }, background: "transparent", fontFamily: "Source Sans Pro, sans-serif", foreColor: chartMutedTextColor(isDark), animations: { speed: 350 } },
    dataLabels: { enabled: false },
    grid: { borderColor: isDark ? "#4b545c" : CHART_COLORS.grid, strokeDashArray: 3 },
    legend: { position: "bottom", fontSize: "12px" },
  };
}

/** Barres horizontales empilées présents / absents par catégorie. */
function StackedBars({ rows, label, isDark, present, absent }: { rows: StatBucket[]; label: (k: string) => string; isDark: boolean; present: string; absent: string }) {
  if (rows.length === 0) return null;
  const options: ApexOptions = {
    ...baseOptions(isDark),
    chart: { ...baseOptions(isDark).chart, type: "bar", stacked: true },
    plotOptions: { bar: { horizontal: true, borderRadius: 3, barHeight: "60%" } },
    colors: [CHART_COLORS.success, isDark ? "#6c757d" : "#ced4da"],
    xaxis: { categories: rows.map((r) => label(r.key)), labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { maxWidth: 170 } },
    grid: { show: false },
    dataLabels: { enabled: true, style: { fontWeight: 700 } },
  };
  return (
    <Chart
      type="bar"
      height={Math.max(130, rows.length * 44 + 50)}
      options={options}
      series={[
        { name: present, data: rows.map((r) => r.present) },
        { name: absent, data: rows.map((r) => r.total - r.present) },
      ]}
    />
  );
}

/** Métriques d'un événement : inscrits, présents par jour / rôle / institution, qui a pointé, rythme d'arrivée. */
export default function EventStatsPanel({ eventId }: { eventId: string }) {
  const { t, localeTag } = useTranslation();
  const roleLabel = useRoleLabel();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const { data, isLoading } = useTipSWR(
    ["event-attendance-stats", eventId] as const,
    (token) => fetchEventAttendanceStats(token, eventId),
    { refreshInterval: 15000 },
  );

  if (isLoading && !data) return <p className="text-muted">{t("common.loading")}</p>;
  if (!data) return <p className="text-muted">{t("attendance.statsNoData")}</p>;

  const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(localeTag, { weekday: "short", day: "2-digit", month: "short" });
  const genderLabel = (k: string) => (k === "F" ? t("attendance.statsFemale") : k === "M" ? t("attendance.statsMale") : t("attendance.statsOther"));
  const present = t("attendance.statsPresent");
  const absent = t("attendance.statsAbsent");
  const base = baseOptions(isDark);

  const donut: ApexOptions = {
    ...base,
    chart: { ...base.chart, type: "donut" },
    labels: [present, absent],
    colors: [CHART_COLORS.success, isDark ? "#6c757d" : "#ced4da"],
    plotOptions: {
      pie: {
        donut: {
          size: "72%",
          labels: { show: true, total: { show: true, label: t("attendance.rate"), formatter: () => `${data.rate} %` } },
        },
      },
    },
    stroke: { width: 0 },
  };

  const dayOptions: ApexOptions = {
    ...base,
    chart: { ...base.chart, type: "bar" },
    plotOptions: { bar: { columnWidth: "45%", borderRadius: 4 } },
    colors: [CHART_COLORS.success, isDark ? "#6c757d" : "#ced4da"],
    xaxis: { categories: data.by_day.map((d) => fmtDay(d.day)) },
    yaxis: { labels: { formatter: (v: number) => String(Math.round(v)) }, min: 0 },
    dataLabels: { enabled: true },
  };

  const hourOptions: ApexOptions = {
    ...base,
    chart: { ...base.chart, type: "area" },
    stroke: { curve: "smooth", width: 3 },
    fill: { type: "gradient", gradient: { shadeIntensity: 1, opacityFrom: 0.45, opacityTo: 0.05 } },
    colors: [CHART_COLORS.primary],
    xaxis: { categories: data.hourly.map((h) => `${h.hour}h`) },
    yaxis: { labels: { formatter: (v: number) => String(Math.round(v)) }, min: 0 },
    markers: { size: 4 },
  };

  return (
    <>
      <div className="row">
        <div className="col-6 col-lg-3">
          <SmallBox icon="fas fa-users" color="info" label={t("attendance.statsRegistered")} value={data.total} />
        </div>
        <div className="col-6 col-lg-3">
          <SmallBox icon="fas fa-user-check" color="success" label={t("attendance.statsPresent")} value={`${data.present_unique} / ${data.total}`} />
        </div>
        <div className="col-6 col-lg-3">
          <SmallBox icon="fas fa-percentage" color="orange" label={t("attendance.rate")} value={`${data.rate} %`} />
        </div>
        <div className="col-6 col-lg-3">
          <SmallBox
            icon="fas fa-calendar-check"
            color="purple"
            label={t("attendance.statsAllDays").replace("{n}", String(data.days_count))}
            value={data.present_all_days}
          />
        </div>
      </div>

      <div className="row">
        <div className="col-lg-4">
          <Card title={t("attendance.statsPresenceDonut")}>
            <Chart type="donut" height={260} options={donut} series={[data.present_unique, Math.max(0, data.total - data.present_unique)]} />
          </Card>
        </div>
        <div className="col-lg-8">
          <Card title={t("attendance.statsByDay")}>
            <Chart
              type="bar"
              height={260}
              options={dayOptions}
              series={[
                { name: present, data: data.by_day.map((d) => d.present) },
                { name: absent, data: data.by_day.map((d) => d.total - d.present) },
              ]}
            />
            <p className="small text-muted mb-0">
              {t("attendance.statsSessions")} : {data.by_day.map((d) => `${fmtDay(d.day)} (${d.sessions})`).join(" · ")}
            </p>
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-7">
          <Card title={t("attendance.statsArrival")}>
            {data.hourly.length === 0 ? (
              <p className="text-muted mb-0">{t("attendance.statsNoData")}</p>
            ) : (
              <Chart type="area" height={240} options={hourOptions} series={[{ name: present, data: data.hourly.map((h) => h.n) }]} />
            )}
            {data.first_checkin && data.last_checkin ? (
              <p className="small text-muted mb-0">
                {new Date(data.first_checkin).toLocaleString(localeTag)} → {new Date(data.last_checkin).toLocaleString(localeTag)}
              </p>
            ) : null}
          </Card>

          <Card title={t("attendance.statsScanners")}>
            {data.scanners.length === 0 ? (
              <p className="text-muted mb-0">{t("attendance.statsNoData")}</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm mb-0">
                  <thead>
                    <tr>
                      <th>{t("attendance.statsScannedBy")}</th>
                      <th className="text-right">{t("attendance.statsScans")}</th>
                      <th className="text-right">{t("attendance.statsManual")}</th>
                      <th className="text-right">{t("attendance.statsLast")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.scanners.map((s) => (
                      <tr key={s.user_id ?? "none"}>
                        <td>
                          <span className="tip-avatar-initials mr-2">{s.name.slice(0, 1).toUpperCase()}</span>
                          {s.name}
                        </td>
                        <td className="text-right">{s.scans}</td>
                        <td className="text-right">{s.manual}</td>
                        <td className="text-right small text-muted">{s.last_at ? new Date(s.last_at).toLocaleTimeString(localeTag) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="col-lg-5">
          <Card title={t("attendance.statsRoleChart")}>
            <StackedBars rows={data.by_role} label={(k) => roleLabel(k)} isDark={isDark} present={present} absent={absent} />
          </Card>
          <Card title={t("attendance.statsByGender")}>
            <StackedBars rows={data.by_gender} label={genderLabel} isDark={isDark} present={present} absent={absent} />
          </Card>
          <Card title={t("attendance.statsByInstitution")}>
            <StackedBars rows={data.by_institution} label={(k) => k} isDark={isDark} present={present} absent={absent} />
          </Card>
          {Object.keys(data.payment).length > 0 ? (
            <Card title={t("attendance.statsPayment")}>
              {Object.entries(data.payment).map(([k, n]) => (
                <div key={k} className="d-flex justify-content-between small mb-1">
                  <span>{t(`pm.payment${k.charAt(0).toUpperCase()}${k.slice(1)}`)}</span>
                  <strong>{n}</strong>
                </div>
              ))}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
