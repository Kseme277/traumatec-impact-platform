import { apiFetch } from "./client";

export interface ApiKeyItem {
  id: string;
  name: string;
  masked: string;
  scopes: string[];
  enabled: boolean;
  created_at: string;
  last_used_at: string | null;
  /** Clé complète : présente seulement dans la réponse de création / régénération. */
  key?: string;
}

export const fetchApiKeys = (token: string | null) => apiFetch<{ items: ApiKeyItem[]; scopes: Record<string, string> }>("/v1/api-keys", token);
export const createApiKey = (token: string | null, body: { name: string; scopes: string[] }) =>
  apiFetch<ApiKeyItem>("/v1/api-keys", token, { method: "POST", body: JSON.stringify(body) });
export const regenerateApiKey = (token: string | null, id: string) => apiFetch<ApiKeyItem>(`/v1/api-keys/${id}/regenerate`, token, { method: "POST" });
export const toggleApiKey = (token: string | null, id: string, enabled: boolean) =>
  apiFetch<{ enabled: boolean }>(`/v1/api-keys/${id}`, token, { method: "PATCH", body: JSON.stringify({ enabled }) });
export const deleteApiKey = (token: string | null, id: string) => apiFetch<unknown>(`/v1/api-keys/${id}`, token, { method: "DELETE" });
