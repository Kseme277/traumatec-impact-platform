import { apiFetch } from "./client";

export interface GlobalParticipantStats {
  total: number;
  unique_people: number;
  by_role: Array<{ role: string; count: number }>;
  by_country: Array<{ country: string; count: number }>;
  available_years: Array<{ year: number; events: number; participants: number }>;
  by_city: Array<{ country: string; city: string; count: number }>;
  months_year: number;
  by_month: Array<{ month: string; participants: number; enseignants: number }>;
  top_events: Array<{ event_id: string; title: string; count: number }>;
  attendance: { present: number; expected: number; rate: number };
  payment: { paid: number; pending: number; not_required: number };
  events_total: number;
  events_open: number;
  upcoming: Array<{ event_id: string; title: string; start_date: string; city: string | null; days_left: number }>;
  recent_registrations: Array<{
    participant_id: string;
    full_name: string;
    role: string;
    event_title: string;
    created_at: string;
  }>;
}

export function fetchGlobalParticipantStats(
  token: string | null,
  filters: { year?: string; country?: string } = {},
): Promise<GlobalParticipantStats> {
  const params = new URLSearchParams();
  if (filters.year) params.set("year", filters.year);
  if (filters.country) params.set("country", filters.country);
  const qs = params.toString();
  return apiFetch<GlobalParticipantStats>(`/v1/participants/stats${qs ? `?${qs}` : ""}`, token);
}
