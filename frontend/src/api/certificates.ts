import { apiFetch } from "./client";

export interface IssuedCertificate {
  code: string;
  event_id: string;
  event_title: string;
  full_name: string;
  role: string;
  issued_at: string;
  revoked: boolean;
}

export function fetchIssuedCertificates(token: string | null, fullName: string, eventIds: string[]) {
  const qs = new URLSearchParams({ full_name: fullName, event_ids: eventIds.join(",") });
  return apiFetch<IssuedCertificate[]>(`/v1/certificates/issued?${qs.toString()}`, token);
}

export interface EventCertificate {
  code: string;
  full_name: string;
  role: string;
  issued_at: string;
  revoked: boolean;
}

export function fetchEventCertificates(token: string | null, eventId: string) {
  return apiFetch<{ items: EventCertificate[]; total: number; revoked: number }>(
    `/v1/certificates/events/${eventId}/issued`,
    token,
  );
}
