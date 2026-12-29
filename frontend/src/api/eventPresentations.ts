import { apiFetch, ApiError } from "./client";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

export interface EventPresentation {
  id: string;
  event_id: string;
  day: string;
  position: number;
  start_time: string | null;
  end_time: string | null;
  title: string;
  speaker_participant_id: string | null;
  speaker_name: string | null;
  room: string | null;
  notes: string | null;
}

export interface EventPresentationInput {
  day?: string;
  title?: string;
  position?: number;
  start_time?: string | null;
  end_time?: string | null;
  speaker_participant_id?: string | null;
  speaker_name?: string | null;
  room?: string | null;
  notes?: string | null;
}

export interface EventSpeaker {
  id: string;
  full_name: string;
  email: string | null;
}

const base = (eventId: string) => `/v1/events/${encodeURIComponent(eventId)}/presentations`;

export const fetchEventPresentations = (token: string | null, eventId: string) =>
  apiFetch<EventPresentation[]>(base(eventId), token);

export const fetchEventSpeakers = (token: string | null, eventId: string) =>
  apiFetch<EventSpeaker[]>(`${base(eventId)}/speakers`, token);

export const createEventPresentation = (
  token: string | null,
  eventId: string,
  body: EventPresentationInput & { day: string; title: string },
) => apiFetch<EventPresentation>(base(eventId), token, { method: "POST", body: JSON.stringify(body) });

export const updateEventPresentation = (
  token: string | null,
  eventId: string,
  id: string,
  body: EventPresentationInput,
) => apiFetch<EventPresentation>(`${base(eventId)}/${id}`, token, { method: "PATCH", body: JSON.stringify(body) });

export const deleteEventPresentation = (token: string | null, eventId: string, id: string) =>
  apiFetch<void>(`${base(eventId)}/${id}`, token, { method: "DELETE" });

export const reorderEventPresentations = (token: string | null, eventId: string, day: string, ids: string[]) =>
  apiFetch<EventPresentation[]>(`${base(eventId)}/reorder`, token, {
    method: "POST",
    body: JSON.stringify({ day, ids }),
  });

export async function downloadProgrammeDocx(token: string | null, eventId: string): Promise<void> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/v1/generations/events/${encodeURIComponent(eventId)}/programme`, { headers });
  if (!response.ok) {
    let detail = "Téléchargement impossible";
    try {
      detail = ((await response.json()) as { detail?: string }).detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const filename = encoded ? decodeURIComponent(encoded) : "Programme.docx";
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
