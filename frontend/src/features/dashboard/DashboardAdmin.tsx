import { useCityMarkers } from "./useCityMarkers";
import { VectorMap } from "@react-jvectormap/core";
import { worldMill } from "@react-jvectormap/world";
import { resolveCoords } from "../events/EventsCountryMap";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import PageMeta from "../../components/common/PageMeta";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useTranslation } from "../../i18n/useTranslation";
import { apexThemeOptions, chartGridColor, chartMutedTextColor, CHART_COLORS } from "../../lib/chartTheme";
import { formatRelativeTime } from "../../lib/formatRelativeTime";
import { useEvents } from "../events/useEvents";
import { useRoleLabel } from "../participants/RoleSelect";
import { Knob, StatBox } from "./DashboardBoxes";
import MiniCalendarCard from "./MiniCalendarCard";
import { useParticipantStats } from "./useParticipantStats";

const DASH = "—";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** `children` : bloc propre au rôle (file de travail, workflow), affiché sous l'en-tête avant les statistiques communes. */
export default function DashboardAdmin({ children }: { children?: ReactNode } = {}) {
  const { t, localeTag } = useTranslation();
  const { tipUser } = useTipAuth();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const roleLabel = useRoleLabel();
  const [year, setYear] = useState("");
  const [tab, setTab] = useState<"area" | "donut">("area");
  const { stats, isLoading, error } = useParticipantStats(year);
  const { stats: eventStats } = useEvents({ withStats: true });

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const fromApi = stats?.available_years ?? [];
    if (fromApi.length > 0) return fromApi.map((y) => ({ value: String(y.year), label: `${y.year} (${y.participants.toLocaleString(localeTag)})` }));
    return Array.from({ length: 6 }, (_, i) => ({ value: String(currentYear - i), label: String(currentYear - i) }));
  }, [stats?.available_years, currentYear, localeTag]);

  // Première ouverture : année la plus récente qui contient des participants.
  const [yearInitialized, setYearInitialized] = useState(false);
  useEffect(() => {
    if (yearInitialized || !stats) return;
    setYearInitialized(true);
    const withData = stats.available_years.find((y) => y.participants > 0);
    if (withData) setYear(String(withData.year));
  }, [stats, yearInitialized]);
  const num = (n: number | undefined) => (stats && n !== undefined ? n.toLocaleString(localeTag) : DASH);

  const roleCount = (role: string) => stats?.by_role.find((r) => r.role === role)?.count ?? 0;
  const learners = stats ? stats.by_role.filter((r) => r.role !== "enseignant").reduce((a, r) => a + r.count, 0) : 0;
  const teachers = roleCount("enseignant");
  const total = stats?.total ?? 0;
  const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

  const months = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(localeTag, { month: "short" });
    return (stats?.by_month ?? []).map((m) => fmt.format(new Date(`${m.month}-01T00:00:00`)));
  }, [stats, localeTag]);

  const base: ApexOptions = {
    ...apexThemeOptions(isDark),
    chart: {
      fontFamily: "Source Sans Pro, sans-serif",
      foreColor: chartMutedTextColor(isDark),
      toolbar: { show: false },
      background: "transparent",
    },
    dataLabels: { enabled: false },
    grid: { borderColor: chartGridColor(isDark), strokeDashArray: 4 },
  };

  const areaOptions: ApexOptions = {
    ...base,
    chart: { ...base.chart, type: "area" },
    colors: [CHART_COLORS.info, CHART_COLORS.warning],
    stroke: { curve: "smooth", width: 2 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.45, opacityTo: 0.05 } },
    xaxis: { categories: months },
    yaxis: { labels: { formatter: (v) => String(Math.round(v)) } },
    legend: { position: "top", horizontalAlign: "right" },
  };

  const donutOptions: ApexOptions = {
    ...base,
    chart: { ...base.chart, type: "donut" },
    labels: (stats?.by_role ?? []).map((r) => roleLabel(r.role)),
    colors: [CHART_COLORS.info, CHART_COLORS.warning, CHART_COLORS.success, CHART_COLORS.purple],
    stroke: { colors: [isDark ? "#343a40" : "#ffffff"] },
    legend: { position: "bottom" },
  };

  const evolutionOptions: ApexOptions = {
    chart: {
      type: "line",
      fontFamily: "Source Sans Pro, sans-serif",
      foreColor: "rgba(255,255,255,.85)",
      toolbar: { show: false },
      background: "transparent",
    },
    theme: { mode: "dark" },
    tooltip: { theme: "dark" },
    colors: ["#ffffff"],
    stroke: { curve: "smooth", width: 3 },
    dataLabels: { enabled: false },
    grid: { borderColor: "rgba(255,255,255,.25)", strokeDashArray: 4 },
    xaxis: { categories: months, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { formatter: (v) => String(Math.round(v)) } },
  };

  const cityMarkers = useCityMarkers(stats?.by_city);
  const countryMarkers = cityMarkers.length > 0 ? cityMarkers : (stats?.by_country ?? []).flatMap((c) => {
    const latLng = resolveCoords(c.country);
    return latLng ? [{ latLng, name: `${c.country} (${c.count})` }] : [];
  });
  const attendanceValue = stats && stats.attendance.expected > 0 ? `${stats.attendance.rate}` : null;

  return (
    <>
      <PageMeta title={t("dashboard.adminMeta")} description={t("dashboard.metaDesc")} />
      <div className="d-flex flex-wrap align-items-center justify-content-between mb-3" style={{ gap: ".5rem" }}>
        <h1 className="h4 mb-0">
          {t("dashboard.greeting")}, {tipUser?.prenom}
        </h1>
        <select
          className="form-control form-control-sm w-auto"
          aria-label={t("dashStats.year")}
          value={year}
          onChange={(e) => setYear(e.target.value)}
        >
          <option value="">{t("dashStats.allYears")}</option>
          {yearOptions.map((y) => (
            <option key={y.value} value={y.value}>
              {y.label}
            </option>
          ))}
        </select>
      </div>

      {children}

      <div className="row">
        <div className="col-lg-3 col-6">
          <StatBox
            color="info"
            icon="fas fa-calendar-alt"
            to="/evenements"
            label={t("dashStats.openEvents")}
            value={
              stats ? (
                <>
                  {num(stats.events_open)}
                  <sup style={{ fontSize: "1rem" }}> / {num(stats.events_total)}</sup>
                </>
              ) : (
                DASH
              )
            }
          />
        </div>
        <div className="col-lg-3 col-6">
          <StatBox
            color="success"
            icon="fas fa-users"
            to="/participants"
            label={t("dashStats.participants")}
            value={num(stats?.total)}
            sub={stats ? t("dashStats.uniquePeople").replace("{n}", num(stats.unique_people)) : undefined}
          />
        </div>
        <div className="col-lg-3 col-6">
          <StatBox
            color="warning"
            icon="fas fa-user-check"
            to="/participants"
            label={t("dashStats.attendanceRate")}
            value={
              attendanceValue !== null ? (
                <>
                  {Number(attendanceValue).toLocaleString(localeTag)}
                  <sup style={{ fontSize: "1rem" }}>%</sup>
                </>
              ) : (
                DASH
              )
            }
            sub={stats && stats.attendance.expected > 0 ? `${num(stats.attendance.present)} / ${num(stats.attendance.expected)}` : undefined}
          />
        </div>
        <div className="col-lg-3 col-6">
          <StatBox
            color="danger"
            icon="fas fa-chalkboard-teacher"
            to="/participants"
            label={t("dashStats.teachers")}
            value={stats ? num(teachers) : DASH}
          />
        </div>
      </div>

      <div className="row">
        <section className="col-lg-7">
          <div className="card">
            <div className="card-header d-flex align-items-center">
              <h3 className="card-title">
                <i className="fas fa-chart-pie mr-1" />
                {t("dashStats.registrations")}
                {stats ? ` ${stats.months_year}` : ""}
              </h3>
              <ul className="nav nav-pills ml-auto">
                <li className="nav-item">
                  <button type="button" className={`nav-link${tab === "area" ? " active" : ""}`} onClick={() => setTab("area")}>
                    {t("dashStats.area")}
                  </button>
                </li>
                <li className="nav-item">
                  <button type="button" className={`nav-link${tab === "donut" ? " active" : ""}`} onClick={() => setTab("donut")}>
                    {t("dashStats.donut")}
                  </button>
                </li>
              </ul>
            </div>
            <div className="card-body">
              {isLoading || error || !stats ? (
                <div className="text-center text-muted py-5">{DASH}</div>
              ) : tab === "area" ? (
                <Chart
                  key={`area-${theme}`}
                  options={areaOptions}
                  type="area"
                  height={300}
                  series={[
                    { name: t("dashStats.learners"), data: stats.by_month.map((m) => m.participants) },
                    { name: t("dashStats.teachers"), data: stats.by_month.map((m) => m.enseignants) },
                  ]}
                />
              ) : stats.by_role.length === 0 ? (
                <div className="text-center text-muted py-5">{DASH}</div>
              ) : (
                <Chart
                  key={`donut-${theme}`}
                  options={donutOptions}
                  type="donut"
                  height={300}
                  series={stats.by_role.map((r) => r.count)}
                />
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <i className="ion ion-clipboard mr-1" />
                {t("dashStats.toPrepare")}
              </h3>
            </div>
            <div className="card-body p-0">
              <ul className="todo-list list-unstyled mb-0">
                {(stats?.upcoming ?? []).map((ev) => {
                  const color = ev.days_left <= 3 ? "danger" : ev.days_left <= 14 ? "warning" : "info";
                  const badge =
                    ev.days_left === 0
                      ? t("dashStats.today")
                      : ev.days_left === 1
                        ? t("dashStats.tomorrow")
                        : t("dashStats.daysLeft").replace("{n}", String(ev.days_left));
                  return (
                    <li key={ev.event_id} className="d-flex align-items-center px-3 py-2 border-bottom">
                      <i className="far fa-calendar-alt text-muted mr-3" />
                      <Link to={`/evenements/${ev.event_id}`} className="text">
                        {ev.title}
                        {ev.city ? <small className="text-muted"> — {ev.city}</small> : null}
                      </Link>
                      <small className={`badge badge-${color} ml-auto`}>
                        <i className="far fa-clock mr-1" />
                        {badge}
                      </small>
                    </li>
                  );
                })}
                {!stats || stats.upcoming.length === 0 ? (
                  <li className="px-3 py-3 text-muted text-center">{DASH}</li>
                ) : null}
              </ul>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <i className="fas fa-user-plus mr-1" />
                {t("dashStats.recent")}
              </h3>
            </div>
            <div className="card-body p-0">
              <ul className="list-unstyled mb-0">
                {(stats?.recent_registrations ?? []).map((r) => (
                  <li key={r.participant_id} className="d-flex align-items-center px-3 py-2 border-bottom">
                    <span
                      className="d-inline-flex align-items-center justify-content-center rounded-circle bg-info mr-3 flex-shrink-0"
                      style={{ width: "2.2rem", height: "2.2rem", fontSize: ".8rem", fontWeight: 700 }}
                    >
                      {initials(r.full_name)}
                    </span>
                    <div className="min-w-0">
                      <Link to={`/participants/${r.participant_id}`} className="font-weight-bold">
                        {r.full_name}
                      </Link>
                      <div className="text-muted small text-truncate">
                        {roleLabel(r.role)} · {r.event_title}
                      </div>
                    </div>
                    <small className="text-muted ml-auto pl-2 text-nowrap">
                      {formatRelativeTime(r.created_at, localeTag)}
                    </small>
                  </li>
                ))}
                {!stats || stats.recent_registrations.length === 0 ? (
                  <li className="px-3 py-3 text-muted text-center">{DASH}</li>
                ) : null}
              </ul>
            </div>
          </div>
        </section>

        <section className="col-lg-5">
          <div className="card bg-gradient-primary">
            <div className="card-header border-0">
              <h3 className="card-title">
                <i className="fas fa-map-marker-alt mr-1" />
                {t("dashStats.byCountry")}
              </h3>
            </div>
            <div className="card-body">
              {(stats?.by_country ?? []).length === 0 ? (
                <div className="text-center py-3">{DASH}</div>
              ) : (
                <>
                  <div style={{ height: 230 }}>
                    <VectorMap
                      key={countryMarkers.length}
                      map={worldMill}
                      backgroundColor="transparent"
                      zoomOnScroll={false}
                      markersSelectable={false}
                      markers={countryMarkers}
                      regionStyle={{ initial: { fill: "rgba(255,255,255,.85)", stroke: "none" } }}
                      markerStyle={{ initial: { fill: "#2f5566", stroke: "#fff", "stroke-width": 1, r: 6 } as Record<string, string | number> }}
                    />
                  </div>
                  <div className="mt-2">
                    {stats!.by_country.slice(0, 5).map((c) => (
                      <div key={c.country} className="d-flex justify-content-between small">
                        <span>{c.country}</span>
                        <strong>{c.count.toLocaleString(localeTag)}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card bg-gradient-info">
            <div className="card-header border-0">
              <h3 className="card-title">
                <i className="fas fa-th mr-1" />
                {t("dashStats.evolution")}
              </h3>
            </div>
            <div className="card-body">
              {stats ? (
                <Chart
                  key={`evo-${theme}`}
                  options={evolutionOptions}
                  type="line"
                  height={180}
                  series={[
                    {
                      name: t("dashStats.registrations"),
                      data: stats.by_month.map((m) => m.participants + m.enseignants),
                    },
                  ]}
                />
              ) : (
                <div className="text-center py-5">{DASH}</div>
              )}
            </div>
            <div className="card-footer bg-transparent border-top-0">
              <div className="row">
                <div className="col-4">
                  <Knob label={t("dashStats.learners")} percent={pct(learners, total)} />
                </div>
                <div className="col-4">
                  <Knob label={t("dashStats.teachers")} percent={pct(teachers, total)} />
                </div>
                <div className="col-4">
                  <Knob label={t("dashStats.payers")} percent={pct(stats?.payment.paid ?? 0, total)} />
                </div>
              </div>
            </div>
          </div>

          <MiniCalendarCard calendar={eventStats?.calendar ?? []} />
        </section>
      </div>
    </>
  );
}
