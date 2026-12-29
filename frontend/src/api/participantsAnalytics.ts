import { apiFetch, ApiError } from "./client";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

export interface AnalyticsFilters {
  years: number[];
  yearFrom: string;
  yearTo: string;
  countries: string[];
  cities: string[];
  activityTypes: string[];
  eventIds: string[];
  roles: string[];
  genders: string[];
  specialties: string[];
  attendance: "" | "present" | "absent";
}

export const EMPTY_FILTERS: AnalyticsFilters = {
  years: [],
  yearFrom: "",
  yearTo: "",
  countries: [],
  cities: [],
  activityTypes: [],
  eventIds: [],
  roles: [],
  genders: [],
  specialties: [],
  attendance: "",
};

export interface LabelCount {
  label: string;
  count: number;
}
export interface SeriesPoint {
  period: string;
  total: number;
  present: number;
  teachers: number;
}
export interface ParticipantsAnalytics {
  kpis: {
    registered: number;
    unique_people: number;
    present: number;
    teachers: number;
    countries: number;
    cities: number;
    events: number;
    certified: number;
    with_email: number;
    without_email: number;
    participants: number;
    women: number;
    men: number;
    other_gender: number;
    women_rate: number;
    new_this_month: number;
    attendance_rate: number;
  };
  timeseries: { by_month: SeriesPoint[]; by_year: SeriesPoint[] };
  by_country: LabelCount[];
  by_city: Array<LabelCount & { country: string | null }>;
  by_role: LabelCount[];
  by_gender: LabelCount[];
  gender_by_role: Array<{ role: string; f: number; m: number; other: number }>;
  by_specialty: LabelCount[];
  by_activity: LabelCount[];
  attendance_by_event: Array<{ event_id: string; title: string; registered: number; present: number; rate: number }>;
  top_events: Array<{ event_id: string; title: string; count: number }>;
  funnel: Array<{ step: "registered" | "present" | "certified"; count: number }>;
}

export interface AnalyticsOptions {
  years: number[];
  countries: string[];
  cities: Array<{ city: string; country: string | null }>;
  activity_types: string[];
  events: Array<{ id: string; title: string; year: number | null; count: number }>;
  roles: string[];
  genders: string[];
  specialties: string[];
}

export interface AnalyticsRow {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  event_id: string;
  event_title: string;
  country: string | null;
  city: string | null;
  activity: string | null;
  specialty: string | null;
  gender: string | null;
  year: number | null;
  present: boolean;
  certified: boolean;
  created_at: string;
}

export function filtersToQuery(f: AnalyticsFilters): URLSearchParams {
  const qs = new URLSearchParams();
  f.years.forEach((v) => qs.append("years", String(v)));
  if (f.yearFrom) qs.set("year_from", f.yearFrom);
  if (f.yearTo) qs.set("year_to", f.yearTo);
  f.countries.forEach((v) => qs.append("countries", v));
  f.cities.forEach((v) => qs.append("cities", v));
  f.activityTypes.forEach((v) => qs.append("activity_types", v));
  f.eventIds.forEach((v) => qs.append("event_ids", v));
  f.roles.forEach((v) => qs.append("roles", v));
  f.genders.forEach((v) => qs.append("genders", v));
  f.specialties.forEach((v) => qs.append("specialties", v));
  if (f.attendance) qs.set("attendance", f.attendance);
  return qs;
}

export const fetchAnalytics = (token: string | null, f: AnalyticsFilters) =>
  apiFetch<ParticipantsAnalytics>(`/v1/participants/analytics?${filtersToQuery(f)}`, token);

export const fetchAnalyticsOptions = (token: string | null) =>
  apiFetch<AnalyticsOptions>("/v1/participants/analytics/options", token);

export const fetchAnalyticsList = (
  token: string | null,
  f: AnalyticsFilters,
  page: number,
  pageSize: number,
  sort: string,
  direction: "asc" | "desc",
) => {
  const qs = filtersToQuery(f);
  qs.set("page", String(page));
  qs.set("page_size", String(pageSize));
  qs.set("sort", sort);
  qs.set("direction", direction);
  return apiFetch<{ total: number; items: AnalyticsRow[] }>(`/v1/participants/analytics/list?${qs}`, token);
};

export async function exportAnalytics(token: string | null, f: AnalyticsFilters, format: "csv" | "xlsx"): Promise<void> {
  const qs = filtersToQuery(f);
  qs.set("format", format);
  const response = await fetch(`${API_BASE}/v1/participants/analytics/export?${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(typeof body.detail === "string" ? body.detail : "Export impossible", response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `participants-statistiques.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
