import type { EditorKind } from "../../api/onlyoffice";

const OFFICE_EXTENSIONS = new Set(["docx", "doc", "odt", "xlsx", "xls", "ods", "pptx", "ppt", "odp"]);

function extensionOf(path: string | null | undefined): string | undefined {
  return (path ?? "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
}

/** Formats modifiables en ligne : Word, Excel et PowerPoint (et équivalents OpenDocument). */
export function canOpenInEditor(path: string | null | undefined): boolean {
  const ext = extensionOf(path);
  return !!ext && OFFICE_EXTENSIONS.has(ext);
}

/** Formats qu'on peut au moins consulter dans l'éditeur (les PDF s'ouvrent en lecture seule). */
export function canViewInEditor(path: string | null | undefined): boolean {
  return canOpenInEditor(path) || extensionOf(path) === "pdf";
}

export function editorHref(kind: EditorKind, id: string, opts?: { file?: string | null; member?: string | null; back?: string; view?: boolean; review?: boolean }): string {
  const params = new URLSearchParams();
  if (opts?.file) params.set("file", opts.file);
  if (opts?.member) params.set("member", opts.member);
  if (opts?.back) params.set("back", opts.back);
  if (opts?.view) params.set("mode", "view");
  if (opts?.review) params.set("review", "1");
  const qs = params.toString();
  return `/documents/edition/${kind}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`;
}
