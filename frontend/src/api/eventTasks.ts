import { apiFetch } from "./client";

export type EventTaskStatus = "backlog" | "todo" | "doing" | "done";

export type EventTaskPriority = "low" | "normal" | "high" | "urgent";

export interface EventTask {
  id: string;
  event_id: string;
  title: string;
  description: string | null;
  status: EventTaskStatus;
  position: number;
  due_date: string | null;
  assignee_name: string | null;
  assignee_user_id?: number | null;
  priority?: EventTaskPriority;
  /** Clé de tâche de base (null = tâche personnalisée). */
  system_key?: string | null;
  is_system?: boolean;
  auto_complete?: boolean;
  created_at: string;
  updated_at: string;
}

export interface EventTaskInput {
  title?: string;
  description?: string | null;
  status?: EventTaskStatus;
  position?: number;
  due_date?: string | null;
  assignee_name?: string | null;
  assignee_user_id?: number | null;
  priority?: EventTaskPriority;
}

const base = (eventId: string) => `/v1/events/${encodeURIComponent(eventId)}/tasks`;

export const fetchEventTasks = (token: string | null, eventId: string) => apiFetch<EventTask[]>(base(eventId), token);

export const createEventTask = (token: string | null, eventId: string, body: EventTaskInput & { title: string }) =>
  apiFetch<EventTask>(base(eventId), token, { method: "POST", body: JSON.stringify(body) });

export const createDefaultEventTasks = (token: string | null, eventId: string) =>
  apiFetch<EventTask[]>(`${base(eventId)}/defaults`, token, { method: "POST" });

export const updateEventTask = (token: string | null, eventId: string, taskId: string, body: EventTaskInput) =>
  apiFetch<EventTask>(`${base(eventId)}/${taskId}`, token, { method: "PATCH", body: JSON.stringify(body) });

export const deleteEventTask = (token: string | null, eventId: string, taskId: string) =>
  apiFetch<void>(`${base(eventId)}/${taskId}`, token, { method: "DELETE" });
