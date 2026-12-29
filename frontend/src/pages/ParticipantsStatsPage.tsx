import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { VectorMap } from "@react-jvectormap/core";
import { worldMill } from "@react-jvectormap/world";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import DataTablePagination from "../components/common/DataTablePagination";
import PageMeta from "../components/common/PageMeta";
import Card from "../components/adminlte/Card";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useTipSWR } from "../lib/swr";
import { getApiToken } from "../lib/apiToken";
import { showError } from "../lib/swal";
import { useTranslation } from "../i18n/useTranslation";
import { apexThemeOptions, chartGridColor, chartMutedTextColor } from "../lib/chartTheme";
import { useCityMarkers } from "../features/dashboard/useCityMarkers";
import { resolveCoords } from "../features/events/EventsCountryMap";
import { useRoleLabel } from "../features/participants/RoleSelect";
import { RoleBadge } from "../features/participants/participantBadges";
import {
  EMPTY_FILTERS,
  exportAnalytics,
  fetchAnalytics,
  fetchAnalyticsList,
  fetchAnalyticsOptions,
  type AnalyticsFilters,
  type LabelCount,
} from "../api/participantsAnalytics";

import { GENDER_COLORS, ROLE_COLORS, STAT, type StatColor } from "../lib/statColors";

/** Palette sémantique AdminLTE (cartes et graphiques) : voir lib/statColors.ts. */
const PALETTE = [STAT.info, STAT.success, STAT.warning, STAT.danger, STAT.purple, STAT.orange, STAT.teal, STAT.navy];
const PAGE_SIZE = 15;

type ListKey = "years" | "countries" | "cities" | "activityTypes" | "eventIds" | "roles" | "genders" | "specialties";

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Liste déroulante à choix multiples (filtre global). */
function MultiFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; text: string }>;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const shown = options.filter((o) => o.text.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <div className="form-group mb-2" ref={ref} style={{ position: "relative" }}>
      <label className="small text-muted mb-1">{label}</label>
      <button
        type="button"
        className={`btn btn-sm btn-block text-left d-flex justify-content-between align-items-center ${value.length ? "btn-primary" : "btn-outline-secondary"}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="text-truncate">{value.length ? `${value.length} ${t("pStats.selected")}` : t("pStats.all")}</span>
        <i className="fas fa-caret-down ml-2" />
      </button>
      {open && (
        <div className="card shadow position-absolute w-100" style={{ zIndex: 1050, minWidth: 220, top: "100%" }}>
          <div className="p-2">
            <input
              className="form-control form-control-sm"
              placeholder={t("pStats.search")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
            />
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto" }} className="px-2 pb-2">
            {shown.map((o) => (
              <label key={o.value} className="d-flex align-items-center mb-1 small" style={{ cursor: "pointer", gap: 6 }}>
                <input type="checkbox" checked={value.includes(o.value)} onChange={() => onChange(toggle(value, o.value))} />
                <span className="text-truncate" title={o.text}>
                  {o.text}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ color, icon, value, label }: { color: StatColor; icon: string; value: ReactNode; label: string }) {
  return (
    <div className="col-6 col-md-4 col-xl">
      <div className={`small-box mb-3 tip-bg-${color}`}>
        <div className="inner">
          <h3 className="mb-1">{value}</h3>
          <p className="mb-0" style={{ fontSize: ".85rem" }}>
            {label}
          </p>
        </div>
        <div className="icon">
          <i className={icon} />
        </div>
      </div>
    </div>
  );
}

export default function ParticipantsStatsPage() {
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const roleLabel = useRoleLabel();
  const [filters, setFilters] = useState<AnalyticsFilters>(EMPTY_FILTERS);
  const [timeMode, setTimeMode] = useState<"month" | "year">("month");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("created_at");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const { data: options } = useTipSWR(["pstats-options"], (tk) => fetchAnalyticsOptions(tk));
  const { data, isLoading, error } = useTipSWR(["pstats-data", JSON.stringify(filters)], (tk) => fetchAnalytics(tk, filters));
  const { data: overviewData } = useTipSWR(["pstats-overview"], (tk) => fetchAnalytics(tk, EMPTY_FILTERS));
  const { data: list } = useTipSWR(["pstats-list", JSON.stringify(filters), page, sort, dir], (tk) =>
    fetchAnalyticsList(tk, filters, page, PAGE_SIZE, sort, dir),
  );

  useEffect(() => {
    if (error) void showError(t("pStats.loadError"), error.message);
  }, [error, t]);

  const set = (patch: Partial<AnalyticsFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const toggleList = (key: ListKey, v: string | number) => {
    setFilters((f) => ({ ...f, [key]: toggle(f[key] as Array<string | number>, v) }));
    setPage(1);
  };
  const reset = () => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const num = (n: number | undefined) => (n === undefined ? "—" : n.toLocaleString(localeTag));
  const genderLabel = (g: string) => (g === "M" ? t("pStats.genderM") : g === "F" ? t("pStats.genderF") : t("pStats.genderOther"));
  const k = data?.kpis;
  const ov = overviewData?.kpis;

  const activeCount =
    filters.years.length + filters.countries.length + filters.cities.length + filters.activityTypes.length +
    filters.eventIds.length + filters.roles.length + filters.genders.length + filters.specialties.length +
    (filters.attendance ? 1 : 0) + (filters.yearFrom ? 1 : 0) + (filters.yearTo ? 1 : 0);

  const muted = chartMutedTextColor(isDark);
  const base = (): ApexOptions => ({
    chart: { fontFamily: "inherit", toolbar: { show: false }, background: "transparent", foreColor: muted },
    ...apexThemeOptions(isDark),
    grid: { borderColor: chartGridColor(isDark), strokeDashArray: 3 },
    dataLabels: { enabled: false },
  });

  /** Barres horizontales cliquables ; la valeur sélectionnée reste en couleur, les autres s'estompent. */
  const hbar = (rows: LabelCount[], selected: string[], key: ListKey, labelFmt?: (s: string) => string, color: string = STAT.info) => {
    const colors = rows.map((r) => (selected.length === 0 || selected.includes(r.label) ? color : `${color}55`));
    const opts: ApexOptions = {
      ...base(),
      chart: {
        ...base().chart,
        type: "bar",
        events: {
          dataPointSelection: (_e, _c, cfg) => {
            const r = rows[cfg.dataPointIndex];
            if (r) toggleList(key, r.label);
          },
        },
      },
      colors,
      plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 3, barHeight: "70%" } },
      legend: { show: false },
      xaxis: { categories: rows.map((r) => (labelFmt ? labelFmt(r.label) : r.label)) },
      yaxis: { labels: { maxWidth: 160 } },
      tooltip: { ...apexThemeOptions(isDark).tooltip },
    };
    return (
      <Chart
        key={`${theme}-${key}-${rows.length}`}
        type="bar"
        height={Math.max(180, rows.length * 30 + 40)}
        options={opts}
        series={[{ name: t("pStats.registrations"), data: rows.map((r) => r.count) }]}
      />
    );
  };

  const donut = (
    rows: LabelCount[],
    selected: string[],
    key: ListKey,
    fmt: (s: string) => string,
    colorOf?: (label: string, i: number) => string,
  ) => (
    <Chart
      key={`${theme}-${key}-${rows.length}`}
      type="donut"
      height={260}
      options={{
        ...base(),
        chart: {
          ...base().chart,
          type: "donut",
          events: {
            dataPointSelection: (_e, _c, cfg) => {
              const r = rows[cfg.dataPointIndex];
              if (r) toggleList(key, r.label);
            },
          },
        },
        labels: rows.map((r) => fmt(r.label)),
        colors: rows.map((r, i) => {
          const c = colorOf ? colorOf(r.label, i) : PALETTE[i % PALETTE.length]!;
          return selected.length === 0 || selected.includes(r.label) ? c : `${c}44`;
        }),
        legend: { position: "bottom", labels: { colors: muted } },
        stroke: { width: 1, colors: [isDark ? "#343a40" : "#fff"] },
        plotOptions: { pie: { donut: { size: "62%" } } },
      }}
      series={rows.map((r) => r.count)}
    />
  );

  const series = timeMode === "month" ? data?.timeseries.by_month ?? [] : data?.timeseries.by_year ?? [];
  const timeChart = (
    <Chart
      key={`${theme}-time-${timeMode}-${series.length}`}
      height={300}
      type="line"
      options={{
        ...base(),
        chart: {
          ...base().chart,
          type: "line",
          events: {
            dataPointSelection: (_e, _c, cfg) => {
              const p = series[cfg.dataPointIndex];
              if (p) toggleList("years", Number(p.period.slice(0, 4)));
            },
          },
        },
        colors: [STAT.info, STAT.success, STAT.purple],
        stroke: { width: [0, 3, 3], curve: "smooth" },
        plotOptions: { bar: { borderRadius: 3, columnWidth: "55%" } },
        xaxis: { categories: series.map((p) => p.period), labels: { rotate: -45 } },
        legend: { position: "top", labels: { colors: muted } },
        markers: { size: [0, 4, 4] },
      }}
      series={[
        { name: t("pStats.registrations"), type: "bar", data: series.map((p) => p.total) },
        { name: t("pStats.presentLabel"), type: "line", data: series.map((p) => p.present) },
        { name: t("pStats.kpiTeachers"), type: "line", data: series.map((p) => p.teachers) },
      ]}
    />
  );

  const attEv = data?.attendance_by_event ?? [];
  const attChart = (
    <Chart
      key={`${theme}-att-${attEv.length}`}
      type="bar"
      height={Math.max(200, attEv.length * 32 + 50)}
      options={{
        ...base(),
        chart: {
          ...base().chart,
          type: "bar",
          events: {
            dataPointSelection: (_e, _c, cfg) => {
              const r = attEv[cfg.dataPointIndex];
              if (r) toggleList("eventIds", r.event_id);
            },
          },
        },
        colors: attEv.map((r) => (filters.eventIds.length === 0 || filters.eventIds.includes(r.event_id) ? STAT.success : `${STAT.success}55`)),
        plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 3, barHeight: "70%" } },
        legend: { show: false },
        dataLabels: { enabled: true, formatter: (v) => `${v}%` },
        xaxis: { categories: attEv.map((r) => (r.title.length > 36 ? `${r.title.slice(0, 35)}…` : r.title)), max: 100 },
        yaxis: { labels: { maxWidth: 190 } },
        tooltip: { ...apexThemeOptions(isDark).tooltip, y: { formatter: (v) => `${v}%` } },
      }}
      series={[{ name: t("pStats.kpiRate"), data: attEv.map((r) => r.rate) }]}
    />
  );

  const topEv = data?.top_events ?? [];
  const topEvRows = topEv.map((e) => ({ label: e.title, count: e.count }));
  const topEvChart = (
    <Chart
      key={`${theme}-top-${topEv.length}`}
      type="bar"
      height={Math.max(200, topEv.length * 32 + 50)}
      options={{
        ...base(),
        chart: {
          ...base().chart,
          type: "bar",
          events: {
            dataPointSelection: (_e, _c, cfg) => {
              const r = topEv[cfg.dataPointIndex];
              if (r) toggleList("eventIds", r.event_id);
            },
          },
        },
        colors: topEv.map((r) => (filters.eventIds.length === 0 || filters.eventIds.includes(r.event_id) ? STAT.navy : `${STAT.navy}55`)),
        plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 3, barHeight: "70%" } },
        legend: { show: false },
        xaxis: { categories: topEvRows.map((r) => (r.label.length > 36 ? `${r.label.slice(0, 35)}…` : r.label)) },
        yaxis: { labels: { maxWidth: 190 } },
      }}
      series={[{ name: t("pStats.registrations"), data: topEvRows.map((r) => r.count) }]}
    />
  );

  const funnel = data?.funnel ?? [];
  const funnelChart = (
    <Chart
      key={`${theme}-funnel`}
      type="bar"
      height={220}
      options={{
        ...base(),
        chart: {
          ...base().chart,
          type: "bar",
          events: {
            dataPointSelection: (_e, _c, cfg) => {
              const step = funnel[cfg.dataPointIndex]?.step;
              if (step === "present") set({ attendance: filters.attendance === "present" ? "" : "present" });
              if (step === "registered") set({ attendance: "" });
            },
          },
        },
        colors: [STAT.info, STAT.success, STAT.ao],
        plotOptions: { bar: { horizontal: true, distributed: true, borderRadius: 3, barHeight: "75%", isFunnel: true } },
        legend: { show: false },
        dataLabels: { enabled: true, formatter: (v) => Number(v).toLocaleString(localeTag) },
        xaxis: { categories: funnel.map((f) => t(f.step === "registered" ? "pStats.stepRegistered" : f.step === "present" ? "pStats.stepPresent" : "pStats.stepCertified")) },
      }}
      series={[{ name: t("pStats.registrations"), data: funnel.map((f) => f.count) }]}
    />
  );

  const gbr = data?.gender_by_role ?? [];
  const genderRoleChart = (
    <Chart
      key={`${theme}-gbr-${gbr.length}`}
      type="bar"
      height={260}
      options={{
        ...base(),
        chart: { ...base().chart, type: "bar", stacked: true },
        colors: [GENDER_COLORS.F, GENDER_COLORS.M, GENDER_COLORS.other],
        plotOptions: { bar: { horizontal: true, borderRadius: 3, barHeight: "60%" } },
        xaxis: { categories: gbr.map((r) => roleLabel(r.role)) },
        legend: { position: "bottom", labels: { colors: muted } },
        dataLabels: { enabled: true },
      }}
      series={[
        { name: t("pStats.genderF"), data: gbr.map((r) => r.f) },
        { name: t("pStats.genderM"), data: gbr.map((r) => r.m) },
        { name: t("pStats.genderOther"), data: gbr.map((r) => r.other) },
      ]}
    />
  );

  const cityMarkers = useCityMarkers((data?.by_city ?? []).map((c) => ({ country: c.country ?? "", city: c.label, count: c.count })));
  const markers = useMemo(() => {
    if (cityMarkers.length > 0) return cityMarkers;
    return (data?.by_country ?? []).flatMap((c) => {
      const latLng = resolveCoords(c.label);
      return latLng ? [{ latLng, name: `${c.label} (${c.count})` }] : [];
    });
  }, [cityMarkers, data?.by_country]);

  const sortBy = (col: string) => {
    if (sort === col) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(col);
      setDir("asc");
    }
    setPage(1);
  };
  const Th = ({ col, children }: { col: string; children: ReactNode }) => (
    <th style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => sortBy(col)}>
      {children} {sort === col && <i className={`fas fa-sort-${dir === "asc" ? "up" : "down"}`} />}
    </th>
  );

  const doExport = async (format: "csv" | "xlsx") => {
    try {
      await exportAnalytics(await getApiToken(getToken), filters, format);
    } catch (e) {
      void showError(t("pStats.exportError"), e instanceof Error ? e.message : undefined);
    }
  };

  const total = list?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const empty = (rows: unknown[] | undefined) => (rows ?? []).length === 0;
  const NoData = () => <div className="text-center text-muted py-4">{isLoading ? "…" : t("pStats.noData")}</div>;

  const eventOptions = (options?.events ?? []).map((e) => ({ value: e.id, text: `${e.year ?? "—"} · ${e.title}` }));
  const cityOptions = (options?.cities ?? []).map((c) => ({ value: c.city, text: c.country ? `${c.city} (${c.country})` : c.city }));
  const strOpts = (xs: string[] | undefined, fmt?: (s: string) => string) => (xs ?? []).map((v) => ({ value: v, text: fmt ? fmt(v) : v }));
  const yearOpts = (options?.years ?? []).map(String);

  return (
    <>
      <PageMeta title={t("pStats.title")} description={t("pStats.subtitle")} />
      <AdminBreadcrumb pageTitle={t("pStats.title")} crumbs={[{ label: t("nav.participants"), to: "/participants" }]} />

      <h2 className="h5 mb-2">
        <i className="fas fa-tachometer-alt mr-1" />
        {t("pStats.overview")}
      </h2>
      <div className="row">
        <Kpi color="info" icon="fas fa-users" value={num(ov?.registered)} label={t("pStats.kpiRegistered")} />
        <Kpi color="info" icon="fas fa-user" value={num(ov?.participants)} label={t("pStats.kpiParticipants")} />
        <Kpi color="info" icon="fas fa-chalkboard-teacher" value={num(ov?.teachers)} label={t("pStats.kpiTeachers")} />
        <Kpi color="success" icon="fas fa-user-check" value={ov ? `${num(ov.present)} (${ov.attendance_rate}%)` : "—"} label={t("pStats.kpiPresentRate")} />
        <Kpi color="info" icon="fas fa-globe-africa" value={num(ov?.countries)} label={t("pStats.kpiCountries")} />
      </div>
      <div className="row">
        <Kpi color="info" icon="fas fa-city" value={num(ov?.cities)} label={t("pStats.kpiCities")} />
        <Kpi color="info" icon="fas fa-calendar-alt" value={num(ov?.events)} label={t("pStats.kpiEvents")} />
        <Kpi color="success" icon="fas fa-award" value={num(ov?.certified)} label={t("pStats.kpiCertified")} />
        <Kpi color="info" icon="fas fa-envelope" value={num(ov?.with_email)} label={t("pStats.kpiEmails")} />
        <Kpi color="danger" icon="fas fa-envelope-open" value={num(ov?.without_email)} label={t("pStats.kpiNoEmail")} />
        <Kpi color="warning" icon="fas fa-user-plus" value={num(ov?.new_this_month)} label={t("pStats.kpiNewMonth")} />
      </div>
      <div className="row">
        <Kpi color="info" icon="fas fa-venus" value={num(ov?.women)} label={t("pStats.kpiWomen")} />
        <Kpi color="info" icon="fas fa-mars" value={num(ov?.men)} label={t("pStats.kpiMen")} />
        <Kpi color="info" icon="fas fa-percentage" value={ov ? `${ov.women_rate}%` : "—"} label={t("pStats.kpiWomenRate")} />
      </div>

      <Card
        title={
          <>
            <i className="fas fa-filter mr-1" />
            {t("pStats.filters")}
            {activeCount > 0 && <span className="badge badge-primary ml-2">{activeCount}</span>}
          </>
        }
        tools={
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={reset} disabled={activeCount === 0}>
            <i className="fas fa-undo mr-1" />
            {t("pStats.reset")}
          </button>
        }
        collapsible
      >
        <div className="row">
          <div className="col-6 col-md-3 col-xl-2">
            <label className="small text-muted mb-1">{t("pStats.yearFrom")}</label>
            <select className="form-control form-control-sm mb-2" value={filters.yearFrom} onChange={(e) => set({ yearFrom: e.target.value })}>
              <option value="">{t("pStats.all")}</option>
              {yearOpts.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <label className="small text-muted mb-1">{t("pStats.yearTo")}</label>
            <select className="form-control form-control-sm mb-2" value={filters.yearTo} onChange={(e) => set({ yearTo: e.target.value })}>
              <option value="">{t("pStats.all")}</option>
              {yearOpts.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.country")} options={strOpts(options?.countries)} value={filters.countries} onChange={(v) => set({ countries: v })} />
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.city")} options={cityOptions} value={filters.cities} onChange={(v) => set({ cities: v })} />
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.activity")} options={strOpts(options?.activity_types)} value={filters.activityTypes} onChange={(v) => set({ activityTypes: v })} />
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.event")} options={eventOptions} value={filters.eventIds} onChange={(v) => set({ eventIds: v })} />
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.role")} options={strOpts(options?.roles, roleLabel)} value={filters.roles} onChange={(v) => set({ roles: v })} />
          </div>
          <div className="col-6 col-md-3 col-xl-2">
            <MultiFilter label={t("pStats.gender")} options={strOpts(["F", "M", "other"], genderLabel)} value={filters.genders} onChange={(v) => set({ genders: v })} />
          </div>
          {(options?.specialties ?? []).length > 0 && (
            <div className="col-6 col-md-3 col-xl-2">
              <MultiFilter label={t("pStats.specialty")} options={strOpts(options?.specialties)} value={filters.specialties} onChange={(v) => set({ specialties: v })} />
            </div>
          )}
          <div className="col-6 col-md-3 col-xl-2">
            <label className="small text-muted mb-1">{t("pStats.attendance")}</label>
            <select
              className="form-control form-control-sm mb-2"
              value={filters.attendance}
              onChange={(e) => set({ attendance: e.target.value as AnalyticsFilters["attendance"] })}
            >
              <option value="">{t("pStats.all")}</option>
              <option value="present">{t("pStats.present")}</option>
              <option value="absent">{t("pStats.absent")}</option>
            </select>
          </div>
        </div>
        {activeCount > 0 && (
          <div className="d-flex flex-wrap align-items-center" style={{ gap: 6 }}>
            <small className="text-muted">{t("pStats.activeFilters")} :</small>
            {filters.years.map((y) => (
              <button key={`y${y}`} className="badge badge-info border-0" onClick={() => toggleList("years", y)}>{y} &times;</button>
            ))}
            {filters.countries.map((v) => (
              <button key={`c${v}`} className="badge badge-info border-0" onClick={() => toggleList("countries", v)}>{v} &times;</button>
            ))}
            {filters.cities.map((v) => (
              <button key={`v${v}`} className="badge badge-info border-0" onClick={() => toggleList("cities", v)}>{v} &times;</button>
            ))}
            {filters.activityTypes.map((v) => (
              <button key={`a${v}`} className="badge badge-info border-0" onClick={() => toggleList("activityTypes", v)}>{v} &times;</button>
            ))}
            {filters.eventIds.map((v) => (
              <button key={`e${v}`} className="badge badge-info border-0" onClick={() => toggleList("eventIds", v)}>
                {(options?.events.find((e) => e.id === v)?.title ?? v).slice(0, 30)} &times;
              </button>
            ))}
            {filters.roles.map((v) => (
              <button key={`r${v}`} className="badge badge-info border-0" onClick={() => toggleList("roles", v)}>{roleLabel(v)} &times;</button>
            ))}
            {filters.genders.map((v) => (
              <button key={`g${v}`} className="badge badge-info border-0" onClick={() => toggleList("genders", v)}>{genderLabel(v)} &times;</button>
            ))}
            {filters.specialties.map((v) => (
              <button key={`s${v}`} className="badge badge-info border-0" onClick={() => toggleList("specialties", v)}>{v} &times;</button>
            ))}
            {filters.attendance && (
              <button className="badge badge-info border-0" onClick={() => set({ attendance: "" })}>
                {t(filters.attendance === "present" ? "pStats.present" : "pStats.absent")} &times;
              </button>
            )}
          </div>
        )}
      </Card>

      <div className="row">
        <Kpi color="info" icon="fas fa-users" value={num(k?.registered)} label={t("pStats.kpiRegistered")} />
        <Kpi color="success" icon="fas fa-user-check" value={num(k?.present)} label={t("pStats.kpiPresent")} />
        <Kpi color="info" icon="fas fa-percentage" value={k ? `${k.attendance_rate}%` : "—"} label={t("pStats.kpiRate")} />
        <Kpi color="info" icon="fas fa-chalkboard-teacher" value={num(k?.teachers)} label={t("pStats.kpiTeachers")} />
        <Kpi color="info" icon="fas fa-globe-africa" value={num(k?.countries)} label={t("pStats.kpiCountries")} />
        <Kpi color="info" icon="fas fa-calendar-alt" value={num(k?.events)} label={t("pStats.kpiEvents")} />
        <Kpi color="success" icon="fas fa-award" value={num(k?.certified)} label={t("pStats.kpiCertified")} />
        <Kpi color="info" icon="fas fa-envelope" value={num(k?.with_email)} label={t("pStats.kpiEmails")} />
        <Kpi color="danger" icon="fas fa-envelope-open" value={num(k?.without_email)} label={t("pStats.kpiNoEmail")} />
        <Kpi color="info" icon="fas fa-venus" value={num(k?.women)} label={t("pStats.kpiWomen")} />
        <Kpi color="info" icon="fas fa-mars" value={num(k?.men)} label={t("pStats.kpiMen")} />
        <Kpi color="info" icon="fas fa-percentage" value={k ? `${k.women_rate}%` : "—"} label={t("pStats.kpiWomenRate")} />
      </div>

      <div className="row">
        <div className="col-lg-8">
          <Card
            title={<><i className="fas fa-chart-line mr-1" />{t("pStats.evolution")}</>}
            tools={
              <div className="btn-group btn-group-sm">
                <button className={`btn ${timeMode === "month" ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setTimeMode("month")}>{t("pStats.byMonth")}</button>
                <button className={`btn ${timeMode === "year" ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setTimeMode("year")}>{t("pStats.byYear")}</button>
              </div>
            }
          >
            {empty(series) ? <NoData /> : timeChart}
          </Card>
        </div>
        <div className="col-lg-4">
          <Card title={<><i className="fas fa-filter mr-1" />{t("pStats.funnel")}</>}>
            {k && k.registered > 0 ? funnelChart : <NoData />}
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-6">
          <Card title={<><i className="fas fa-flag mr-1" />{t("pStats.byCountry")}</>}>
            {empty(data?.by_country) ? <NoData /> : hbar(data!.by_country.slice(0, 12), filters.countries, "countries")}
          </Card>
        </div>
        <div className="col-lg-6">
          <Card title={<><i className="fas fa-map-marker-alt mr-1" />{t("pStats.map")}</>}>
            {markers.length === 0 ? (
              <NoData />
            ) : (
              <div style={{ height: 320 }}>
                <VectorMap
                  key={`${markers.length}-${theme}`}
                  map={worldMill}
                  backgroundColor="transparent"
                  zoomOnScroll={false}
                  markersSelectable={false}
                  markers={markers}
                  regionStyle={{ initial: { fill: isDark ? "#4b545c" : "#dbe6eb", stroke: "none" } }}
                  markerStyle={{ initial: { fill: STAT.info, stroke: "#fff", "stroke-width": 1, r: 6 } as Record<string, string | number> }}
                />
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="row">
        <div className="col-lg-4">
          <Card title={<><i className="fas fa-city mr-1" />{t("pStats.byCity")}</>}>
            {empty(data?.by_city) ? <NoData /> : hbar(data!.by_city.slice(0, 10), filters.cities, "cities", undefined, STAT.teal)}
          </Card>
        </div>
        <div className="col-md-6 col-lg-4">
          <Card title={<><i className="fas fa-user-tag mr-1" />{t("pStats.byRole")}</>}>
            {empty(data?.by_role) ? <NoData /> : donut(data!.by_role, filters.roles, "roles", roleLabel, (l, i) => ROLE_COLORS[l] ?? PALETTE[i % PALETTE.length]!)}
          </Card>
        </div>
        {!empty(data?.by_gender) && (
          <div className="col-md-6 col-lg-4">
            <Card title={<><i className="fas fa-venus-mars mr-1" />{t("pStats.byGender")}</>}>
              {donut(data!.by_gender, filters.genders, "genders", genderLabel, (l) => GENDER_COLORS[l as keyof typeof GENDER_COLORS] ?? STAT.secondary)}
            </Card>
          </div>
        )}
        {!empty(gbr) && (
          <div className="col-md-6 col-lg-4">
            <Card title={<><i className="fas fa-venus-mars mr-1" />{t("pStats.genderByRole")}</>}>{genderRoleChart}</Card>
          </div>
        )}
        {!empty(data?.by_activity) && (
          <div className="col-lg-4">
            <Card title={<><i className="fas fa-tags mr-1" />{t("pStats.byActivity")}</>}>
              {hbar(data!.by_activity.slice(0, 10), filters.activityTypes, "activityTypes", (s) => (s.length > 32 ? `${s.slice(0, 31)}…` : s), STAT.orange)}
            </Card>
          </div>
        )}
      </div>

      <div className="row">
        {!empty(data?.by_specialty) && (
          <div className="col-lg-4">
            <Card title={<><i className="fas fa-stethoscope mr-1" />{t("pStats.bySpecialty")}</>}>
              {hbar(data!.by_specialty.slice(0, 10), filters.specialties, "specialties", undefined, STAT.purple)}
            </Card>
          </div>
        )}
        <div className="col-lg-4">
          <Card title={<><i className="fas fa-user-check mr-1" />{t("pStats.attendanceByEvent")}</>}>
            {empty(attEv) ? <NoData /> : attChart}
          </Card>
        </div>
        <div className="col-lg-4">
          <Card title={<><i className="fas fa-trophy mr-1" />{t("pStats.topEvents")}</>}>
            {empty(topEv) ? <NoData /> : topEvChart}
          </Card>
        </div>
      </div>

      <Card
        title={<><i className="fas fa-table mr-1" />{t("pStats.table")} ({total.toLocaleString(localeTag)})</>}
        tools={
          <>
            <button className="btn btn-sm btn-outline-success mr-1" onClick={() => void doExport("csv")}>
              <i className="fas fa-file-csv mr-1" />{t("pStats.exportCsv")}
            </button>
            <button className="btn btn-sm btn-outline-success" onClick={() => void doExport("xlsx")}>
              <i className="fas fa-file-excel mr-1" />{t("pStats.exportXlsx")}
            </button>
          </>
        }
        noPadding
      >
        <div className="table-responsive">
          <table className="table table-sm table-hover mb-0">
            <thead>
              <tr>
                <Th col="full_name">{t("pStats.colName")}</Th>
                <th>{t("pStats.colEmail")}</th>
                <Th col="role">{t("pStats.colRole")}</Th>
                <Th col="gender">{t("pStats.colGender")}</Th>
                <Th col="event">{t("pStats.colEvent")}</Th>
                <Th col="year">{t("pStats.colYear")}</Th>
                <Th col="country">{t("pStats.colCountry")}</Th>
                <Th col="city">{t("pStats.colCity")}</Th>
                <th>{t("pStats.colSpecialty")}</th>
                <Th col="present">{t("pStats.colPresent")}</Th>
                <Th col="certified">{t("pStats.colCertified")}</Th>
              </tr>
            </thead>
            <tbody>
              {(list?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td>{r.full_name}</td>
                  <td className="text-muted">{r.email ?? ""}</td>
                  <td><RoleBadge role={r.role} /></td>
                  <td>
                    {r.gender ? (
                      <span className="badge text-white" style={{ background: GENDER_COLORS[r.gender as keyof typeof GENDER_COLORS] ?? STAT.secondary }}>
                        {genderLabel(r.gender)}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="text-truncate" style={{ maxWidth: 220 }} title={r.event_title}>{r.event_title}</td>
                  <td>{r.year ?? ""}</td>
                  <td>{r.country ?? ""}</td>
                  <td>{r.city ?? ""}</td>
                  <td>{r.specialty ?? ""}</td>
                  <td><span className={`badge badge-${r.present ? "success" : "danger"}`}>{r.present ? t("pStats.yes") : t("pStats.no")}</span></td>
                  <td><span className={`badge badge-${r.certified ? "success" : "secondary"}`}>{r.certified ? t("pStats.yes") : t("pStats.no")}</span></td>
                </tr>
              ))}
              {(list?.items ?? []).length === 0 && (
                <tr>
                  <td colSpan={11} className="text-center text-muted py-4">{t("pStats.noData")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 pb-2">
          <DataTablePagination
            page={page}
            totalPages={totalPages}
            totalItems={total}
            rangeStart={(page - 1) * PAGE_SIZE + 1}
            rangeEnd={Math.min(page * PAGE_SIZE, total)}
            onPageChange={setPage}
          />
        </div>
      </Card>
    </>
  );
}
