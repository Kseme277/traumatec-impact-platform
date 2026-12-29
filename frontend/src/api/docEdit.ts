import { ApiError, apiFetch, parseApiDetail } from "./client";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

export type EditorKind = "package" | "certificate" | "template";

export interface EditorTarget {
  kind: EditorKind;
  id: string;
  /** package : identifiant du fichier du job */
  file?: string | null;
  /** certificat : nom du .docx dans le ZIP */
  member?: string | null;
}

export interface TextBlock {
  id: string;
  location: string;
  text: string;
  has_placeholder?: boolean;
}

export interface DocVersion {
  version: number;
  label: string;
  created_at: string | null;
  author: string | null;
  changed_blocks: number;
  is_current: boolean;
}

export interface TextBlocksResponse {
  filename: string;
  editable: boolean;
  lock_reason: string | null;
  blocks: TextBlock[];
  members?: string[];
  version: number;
  versions: DocVersion[];
}

export interface SaveResult {
  version: number;
  changed: number;
  versions: DocVersion[];
}

function q(member?: string | null): string {
  return member ? `?member=${encodeURIComponent(member)}` : "";
}

/** Préfixe d'URL (sans /api) des opérations d'édition. */
function base(t: EditorTarget): string {
  if (t.kind === "package") return `/v1/generations/${t.id}/files/${encodeURIComponent(t.file ?? "")}`;
  if (t.kind === "certificate") return `/v1/certificates/generations/${t.id}`;
  return `/v1/templates/${t.id}`;
}

export function fetchTextBlocks(token: string | null, t: EditorTarget) {
  return apiFetch<TextBlocksResponse>(`${base(t)}/text-blocks${q(t.member)}`, token);
}

export function saveTextBlocks(
  token: string | null,
  t: EditorTarget,
  blocks: { id: string; text: string }[],
  baseVersion: number,
) {
  return apiFetch<SaveResult>(`${base(t)}/text-blocks${q(t.member)}`, token, {
    method: "PUT",
    body: JSON.stringify({ blocks, base_version: baseVersion }),
  });
}

export function restoreVersion(token: string | null, t: EditorTarget, version: number) {
  return apiFetch<SaveResult>(`${base(t)}/restore-version${q(t.member)}`, token, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}

async function fetchBlob(token: string | null, path: string): Promise<{ blob: Blob; filename: string | null }> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}${path}`, { headers, cache: "no-store" });
  if (!response.ok) {
    let detail = "Téléchargement impossible";
    try {
      detail = parseApiDetail(await response.json(), detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  const m = (response.headers.get("Content-Disposition") ?? "").match(/filename="([^"]+)"/);
  return { blob: await response.blob(), filename: m?.[1] ?? null };
}

/** Fichier .docx courant (octets) pour la visionneuse / le téléchargement. */
export function fetchDocxBlob(token: string | null, t: EditorTarget) {
  if (t.kind === "certificate") return fetchBlob(token, `${base(t)}/docx-file${q(t.member)}`);
  return fetchBlob(token, `${base(t)}/download?v=${Date.now()}`);
}

/** Aperçu fidèle : le .docx est converti en PDF par LibreOffice côté serveur (docgen). */
export async function fetchPdfPreview(token: string | null, docx: Blob, signal?: AbortSignal): Promise<Blob> {
  const form = new FormData();
  form.append("file", docx, "document.docx");
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE}/v1/preview/pdf`, { method: "POST", headers, body: form, signal });
  if (!response.ok) {
    let detail = "Aperçu PDF indisponible";
    try {
      detail = parseApiDetail(await response.json(), detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(detail, response.status);
  }
  return new Blob([await response.blob()], { type: "application/pdf" });
}

/** Téléchargement du fichier tel quel (y compris .doc / ZIP non éditables). */
export function fetchRawFileBlob(token: string | null, t: EditorTarget) {
  return fetchBlob(token, `${base(t)}/download`);
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
