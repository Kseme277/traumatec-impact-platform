import { ApiError, apiFetch } from "./client";

export type EditorKind = "package" | "certificate" | "template";

export interface EditorTarget {
  kind: EditorKind;
  id: string;
  /** package : identifiant (ou code) du fichier du paquet */
  file?: string | null;
  /** certificat : nom du .docx du lot (ZIP) à ouvrir */
  member?: string | null;
}

export interface OnlyOfficeConfig {
  document_server_url: string;
  config: Record<string, unknown>;
  file_revision?: number;
}

export interface ForceSaveResult {
  error: number;
  revision: number;
  saved?: boolean;
  no_changes?: boolean;
  timeout?: boolean;
}

const enc = encodeURIComponent;

/** Configuration ONLYOFFICE du document (le serveur signe les URL de lecture/enregistrement). */
export function fetchEditorConfig(token: string | null, t: EditorTarget, mode: "view" | "edit") {
  if (t.kind === "package") {
    return apiFetch<OnlyOfficeConfig>(`/v1/generations/${t.id}/files/${enc(t.file ?? "")}/editor-config?mode=${mode}`, token);
  }
  if (t.kind === "certificate") {
    const q = t.member ? `?member=${enc(t.member)}` : "";
    return apiFetch<OnlyOfficeConfig>(`/v1/certificates/generations/${t.id}/editor-config${q}`, token);
  }
  return apiFetch<OnlyOfficeConfig>(`/v1/templates/${t.id}/editor-config?mode=${mode}`, token);
}

/** Paquet uniquement : enregistrement forcé côté serveur (fiable aussi pour les .doc). */
export function forceSavePackageFile(token: string | null, jobId: string, file: string) {
  return apiFetch<ForceSaveResult>(`/v1/generations/${jobId}/files/${enc(file)}/onlyoffice-forcesave`, token, { method: "POST" });
}

/** Le document ne peut être édité qu'à certains stades du workflow : on bascule alors en lecture. */
export function isEditLockedError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 409 || err.status === 403);
}

/** Certificats (.docx) d'un lot de génération : on les ouvre un par un. */
export function fetchCertificateMembers(token: string | null, generationId: string) {
  return apiFetch<{ members: string[] }>(`/v1/certificates/generations/${generationId}/members`, token);
}
