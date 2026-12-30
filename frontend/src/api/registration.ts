import { apiFetch, ApiError } from "./client";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

export type RegistrationRole = "apprenant" | "enseignant" | "responsable";

export interface PublicEvent {
  id: string;
  title: string;
  start_date: string | null;
  end_date: string | null;
  city: string | null;
  country: string | null;
  location?: string | null;
  registration_open: boolean;
  registration_paid: boolean;
  registration_fee?: number | string | null;
  registration_currency?: string | null;
}

export type GenderCode = "F" | "M" | "X" | "";

export interface RegistrationPayload {
  last_name: string;
  first_name: string;
  email: string;
  phone: string;
  profession: string;
  gender?: GenderCode;
  institution: string;
  role: RegistrationRole;
  consent: true;
}

export interface RegistrationResult {
  badge_code: string;
  participant_id?: string;
  full_name?: string;
  payment_status?: string | null;
}

export function fetchPublicEvent(eventId: string) {
  return apiFetch<PublicEvent>(`/v1/public/events/${encodeURIComponent(eventId)}`, null);
}

export function registerPublic(eventId: string, payload: RegistrationPayload) {
  return apiFetch<RegistrationResult>(`/v1/public/events/${encodeURIComponent(eventId)}/register`, null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/* ---------- Public : « Mon badge » ---------- */

export interface PublicBadge {
  participant: { full_name: string; role: string; institution: string | null; badge_code: string };
  event: { title: string; start_date: string | null; end_date: string | null; city: string | null; country: string | null };
  program: { day: string; start_time: string | null; end_time: string | null; title: string; speaker_name: string | null; room: string | null }[];
  support: { title: string; url: string }[];
}

export function fetchPublicBadge(code: string) {
  return apiFetch<PublicBadge>(`/v1/public/badges/${encodeURIComponent(code)}`, null);
}

export function publicBadgePdfUrl(code: string) {
  return `${API_BASE}/v1/public/badges/${encodeURIComponent(code)}/badge.pdf`;
}

export function publicBadgePngUrl(code: string) {
  return `${API_BASE}/v1/public/badges/${encodeURIComponent(code)}/badge.png`;
}

/* ---------- Admin : participants ---------- */

export type PaymentStatus = "not_required" | "pending" | "paid";

export interface AddParticipantPayload {
  last_name: string;
  first_name: string;
  email?: string;
  phone?: string;
  profession?: string;
  gender?: GenderCode;
  institution?: string;
  role: RegistrationRole;
  payment_status?: PaymentStatus;
}

export type UpdateParticipantPayload = Omit<AddParticipantPayload, "payment_status">;

/** Crée le participant (JSON) puis envoie la photo éventuelle. Retourne le participant créé. */
export async function addParticipant(
  token: string | null,
  eventId: string,
  payload: AddParticipantPayload,
  photo?: File | null,
) {
  const body: Record<string, string> = {};
  Object.entries(payload).forEach(([k, v]) => {
    if (v !== undefined && v !== "") body[k] = String(v);
  });
  const created = await apiFetch<{ id: string }>(`/v1/events/${eventId}/participants`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (photo) await uploadParticipantPhoto(token, created.id, photo);
  return created;
}

export async function uploadParticipantPhoto(token: string | null, participantId: string, photo: File) {
  const form = new FormData();
  form.append("file", photo);
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/v1/participants/${participantId}/photo`, { method: "POST", headers, body: form });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(typeof body.detail === "string" ? body.detail : "Photo impossible", response.status);
  }
}

export function updateParticipantInfo(
  token: string | null,
  eventId: string,
  participantId: string,
  payload: UpdateParticipantPayload,
) {
  const body: Record<string, string> = {};
  Object.entries(payload).forEach(([k, v]) => {
    body[k] = String(v ?? "");
  });
  return apiFetch<unknown>(`/v1/events/${eventId}/participants/${participantId}`, token, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function updateParticipantPayment(
  token: string | null,
  eventId: string,
  participantId: string,
  paymentStatus: PaymentStatus,
) {
  return apiFetch<unknown>(`/v1/events/${eventId}/participants/${participantId}/payment`, token, {
    method: "PATCH",
    body: JSON.stringify({ payment_status: paymentStatus }),
  });
}

/** Photo protégée : récupérée avec le jeton puis exposée via une URL d'objet (null si absente). */
export async function fetchParticipantPhotoUrl(token: string | null, participantId: string): Promise<string | null> {
  const response = await fetch(`${API_BASE}/v1/participants/${participantId}/photo`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) return null;
  return URL.createObjectURL(await response.blob());
}

export async function fetchBadgePngUrl(token: string | null, eventId: string, participantId: string): Promise<string> {
  const response = await fetch(`${API_BASE}/v1/events/${eventId}/participants/${participantId}/badge.png`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError("Badge indisponible", response.status);
  return URL.createObjectURL(await response.blob());
}

export type BadgeDocxFormat = "cr80" | "large";
/** card : 1 badge par page à la taille du badge ; sheet : planche A4 (plusieurs badges par page). */
export type BadgeDocxLayout = "card" | "sheet";

/** Télécharge les badges Word (.docx) : tous, filtrés par rôle ou par sélection de participants. */
export async function downloadBadgesDocx(
  token: string | null,
  eventId: string,
  opts: { participantIds?: string[]; role?: "apprenant" | "enseignant"; size?: BadgeDocxFormat; layout?: BadgeDocxLayout } = {},
): Promise<void> {
  const params = new URLSearchParams();
  if (opts.participantIds?.length) params.set("participant_ids", opts.participantIds.join(","));
  if (opts.role) params.set("role", opts.role);
  params.set("size", opts.size ?? "cr80");
  params.set("layout", opts.layout ?? "card");
  await saveDocx(token, `${API_BASE}/v1/events/${eventId}/badges.docx?${params}`, "badges.docx");
}

export async function downloadParticipantBadgeDocx(
  token: string | null,
  eventId: string,
  participantId: string,
  size: BadgeDocxFormat = "large",
  layout: BadgeDocxLayout = "card",
): Promise<void> {
  await saveDocx(
    token,
    `${API_BASE}/v1/events/${eventId}/participants/${participantId}/badge.docx?size=${size}&layout=${layout}`,
    "badge.docx",
  );
}

export interface BadgeSendResult {
  sent: number;
  failed: number;
  skipped_no_email: number;
  total: number;
  failures: Array<{ participant_id: string; full_name: string; error: string }>;
}

/** (Ré)envoie le badge d'un participant par e-mail. */
export function sendParticipantBadge(token: string | null, eventId: string, participantId: string) {
  return apiFetch<BadgeSendResult>(`/v1/events/${eventId}/participants/${participantId}/badge/send`, token, { method: "POST" });
}

/** Envoi groupé : participantIds absent = tous les participants de l'événement (ceux sans e-mail sont ignorés). */
export function sendEventBadges(token: string | null, eventId: string, participantIds?: string[]) {
  return apiFetch<BadgeSendResult>(`/v1/events/${eventId}/badges/send`, token, {
    method: "POST",
    body: JSON.stringify({ participant_ids: participantIds?.length ? participantIds : null }),
  });
}

async function saveDocx(token: string | null, url: string, fallbackName: string): Promise<void> {
  const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    let detail = "Badges indisponibles";
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  const match = /filename="?([^";]+)"?/.exec(response.headers.get("Content-Disposition") ?? "");
  const blobUrl = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = match?.[1] ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
}

export interface ParticipantsImportSummary {
  created: number;
  skipped_duplicates: number;
  errors: Array<string | { row?: number; message?: string; detail?: string }>;
}

export async function importEventParticipants(
  token: string | null,
  eventId: string,
  file: File,
): Promise<ParticipantsImportSummary> {
  const form = new FormData();
  form.append("file", file);
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/v1/events/${eventId}/participants/import`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(typeof body.detail === "string" ? body.detail : "Import impossible", response.status);
  }
  return response.json();
}

export async function exportEventParticipants(
  token: string | null,
  eventId: string,
  format: "csv" | "xlsx",
  role?: RegistrationRole,
): Promise<void> {
  const params = new URLSearchParams({ format });
  if (role) params.set("role", role);
  const response = await fetch(`${API_BASE}/v1/events/${eventId}/participants/export?${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(typeof body.detail === "string" ? body.detail : "Export impossible", response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `participants-${role ?? "tous"}-${eventId}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- Présence ---------- */

export interface AttendanceRow {
  participant_id: string;
  full_name: string;
  role?: string | null;
  institution?: string | null;
  badge_code?: string | null;
  present: boolean;
  checked_in_at?: string | null;
}

export interface AttendanceResponse {
  day: string;
  total: number;
  present: number;
  items: AttendanceRow[];
}

export interface CheckInResult {
  status?: string; // "checked_in" | "already_checked_in"
  already_checked_in?: boolean;
  already?: boolean;
  full_name?: string;
  day?: string;
  participant?: { id?: string; full_name?: string; role?: string | null; institution?: string | null };
}

export function fetchAttendance(token: string | null, eventId: string, day: string) {
  return apiFetch<AttendanceResponse>(`/v1/events/${eventId}/attendance?day=${encodeURIComponent(day)}`, token);
}

export function checkIn(token: string | null, eventId: string, badgeCode: string, day: string) {
  return apiFetch<CheckInResult>(`/v1/events/${eventId}/attendance/check-in`, token, {
    method: "POST",
    body: JSON.stringify({ badge_code: badgeCode, day }),
  });
}

export function markAttendance(
  token: string | null,
  eventId: string,
  participantId: string,
  day: string,
  present: boolean,
) {
  return apiFetch<unknown>(`/v1/events/${eventId}/attendance/manual`, token, {
    method: "POST",
    body: JSON.stringify({ participant_id: participantId, day, present }),
  });
}

/* ---------- Badges / parcours ---------- */

export interface BadgeItem {
  participant_id?: string;
  full_name?: string;
  last_name?: string | null;
  first_name?: string | null;
  role?: string | null;
  institution?: string | null;
  badge_code: string;
  has_email?: boolean;
  badge_sent_at?: string | null;
}

export function fetchBadges(token: string | null, eventId: string) {
  return apiFetch<BadgeItem[] | { items: BadgeItem[] }>(`/v1/events/${eventId}/badges`, token);
}

export interface ActivityEvent {
  event_id: string;
  participant_id?: string;
  title?: string | null;
  project_number?: string | null;
  city?: string | null;
  country?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  role?: string | null;
  payment_status?: string | null;
  present_days?: number;
  total_days?: number;
  attendance?: Array<{ day: string; present: boolean }>;
  days?: Array<{ day: string; present: boolean }>;
}

export interface ParticipantActivity {
  participant_id?: string;
  full_name?: string;
  email?: string | null;
  events?: ActivityEvent[];
  items?: ActivityEvent[];
}

export function fetchParticipantActivity(token: string | null, participantId: string) {
  return apiFetch<ActivityEvent[] | ParticipantActivity>(`/v1/participants/${participantId}/activity`, token);
}

export function badgeName(b: BadgeItem): string {
  return b.full_name || [b.first_name, b.last_name].filter(Boolean).join(" ") || b.badge_code;
}

/** Jours (YYYY-MM-DD) entre deux dates ISO incluses. */
export function eventDays(start: string | null, end: string | null): string[] {
  if (!start) return [];
  const s = new Date(start.slice(0, 10) + "T00:00:00");
  const e = new Date((end ?? start).slice(0, 10) + "T00:00:00");
  const out: string[] = [];
  for (let d = s, i = 0; d <= e && i < 60; d = new Date(d.getTime() + 86400000), i++) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    out.push(`${y}-${m}-${day}`);
  }
  return out;
}

export interface StatBucket {
  key: string;
  total: number;
  present: number;
}

export interface EventAttendanceStats {
  total: number;
  present_unique: number;
  present_all_days: number;
  days_count: number;
  rate: number;
  by_day: Array<{ day: string; present: number; total: number; rate: number; sessions: number }>;
  by_role: StatBucket[];
  by_gender: StatBucket[];
  by_institution: StatBucket[];
  payment: Record<string, number>;
  methods: Record<string, number>;
  scanners: Array<{ user_id: number | null; name: string; total: number; scans: number; manual: number; last_at: string | null }>;
  hourly: Array<{ hour: number; n: number }>;
  first_checkin: string | null;
  last_checkin: string | null;
  sessions_total: number;
}

export function fetchEventAttendanceStats(token: string | null, eventId: string) {
  return apiFetch<EventAttendanceStats>(`/v1/events/${eventId}/attendance/stats`, token);
}

export interface RosterItem {
  id: string;
  full_name: string;
  role: string;
  institution: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  payment_status: string;
  badge_code: string | null;
  badge_sent_at: string | null;
  days_present: number;
  last_checkin: string | null;
  certificate_code: string | null;
  certificate_revoked: boolean;
}

export function fetchRoster(token: string | null, eventId: string) {
  return apiFetch<{ days_count: number; items: RosterItem[] }>(`/v1/events/${eventId}/attendance/roster`, token);
}
