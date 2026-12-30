import { apiFetch } from "./client";

export type ProviderId = "moodle" | "surveymonkey";

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  icon: string;
  description: string;
  capabilities: string[];
  configured: boolean;
  enabled: boolean;
  base_url: string;
  env: string[];
  vars: Array<{ name: string; set: boolean; secret: boolean; masked: string; source: "ui" | "env" | "ui_unreadable" | null }>;
}

export interface ActivityState {
  status: "invited" | "started" | "completed";
  score: number | null;
  completed_at: string | null;
}

export interface EventProviderInfo {
  provider: ProviderId;
  name: string;
  icon: string;
  configured: boolean;
  enabled: boolean;
  link: { external_id: string | null; url: string | null; title: string | null } | null;
  metrics: {
    participants: number;
    invited: number;
    started: number;
    completed: number;
    completion_rate: number;
    coverage: number;
    avg_score: number | null;
  };
}

export interface EventIntegrations {
  providers: EventProviderInfo[];
  participants: Array<{
    participant_id: string;
    full_name: string;
    role: string;
    institution: string | null;
    activities: Partial<Record<ProviderId, ActivityState>>;
  }>;
}

export const fetchProviders = (token: string | null) => apiFetch<ProviderInfo[]>("/v1/integrations/providers", token);
export const testProvider = (token: string | null, id: ProviderId) =>
  apiFetch<{ ok: boolean; detail: string }>(`/v1/integrations/providers/${id}/test`, token, { method: "POST" });
export const fetchEventIntegrations = (token: string | null, eventId: string) =>
  apiFetch<EventIntegrations>(`/v1/events/${eventId}/integrations`, token);
export const saveIntegrationLink = (
  token: string | null,
  eventId: string,
  provider: ProviderId,
  body: { external_id?: string; url?: string; title?: string },
) => apiFetch<unknown>(`/v1/events/${eventId}/integrations/${provider}`, token, { method: "PUT", body: JSON.stringify(body) });
export const removeIntegrationLink = (token: string | null, eventId: string, provider: ProviderId) =>
  apiFetch<unknown>(`/v1/events/${eventId}/integrations/${provider}`, token, { method: "DELETE" });
export const inviteAll = (token: string | null, eventId: string, provider: ProviderId) =>
  apiFetch<{ invited: number }>(`/v1/events/${eventId}/integrations/${provider}/invite`, token, { method: "POST", body: JSON.stringify({}) });
export const setParticipation = (
  token: string | null,
  eventId: string,
  provider: ProviderId,
  participantId: string,
  body: { status: ActivityState["status"]; score?: number | null },
) =>
  apiFetch<unknown>(`/v1/events/${eventId}/integrations/${provider}/participants/${participantId}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });

export const toggleProvider = (token: string | null, id: ProviderId, enabled: boolean) =>
  apiFetch<{ enabled: boolean }>(`/v1/integrations/providers/${id}`, token, { method: "PUT", body: JSON.stringify({ enabled }) });

export interface ProviderOverview {
  events: Array<{ id: string; title: string; project_number: string | null; link_title: string | null; url: string | null; invited: number; started: number; completed: number; avg_score: number | null }>;
  totals: { events: number; invited: number; completed: number; completion_rate: number; avg_score: number | null };
  activity: Array<{ at: string; action: string; actor: string; payload: Record<string, unknown> | null }>;
}
export const fetchProviderOverview = (token: string | null, id: ProviderId) =>
  apiFetch<ProviderOverview>(`/v1/integrations/providers/${id}/overview`, token);

export const saveCredentials = (token: string | null, id: ProviderId, values: Record<string, string>) =>
  apiFetch<{ saved: string[] }>(`/v1/integrations/providers/${id}/credentials`, token, { method: "PUT", body: JSON.stringify({ values }) });
export const clearCredential = (token: string | null, id: ProviderId, name: string) =>
  apiFetch<unknown>(`/v1/integrations/providers/${id}/credentials/${name}`, token, { method: "DELETE" });
