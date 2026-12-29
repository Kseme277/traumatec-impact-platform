import type { EditorKind } from "../../api/onlyoffice";

/** Extensions pour lesquelles l'éditeur en ligne est proposé (.doc affiche un message explicite). */
export function canOpenInEditor(path: string | null | undefined): boolean {
  const ext = (path ?? "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext === "docx" || ext === "doc";
}

export function editorHref(kind: EditorKind, id: string, opts?: { file?: string | null; member?: string | null; back?: string; view?: boolean }): string {
  const params = new URLSearchParams();
  if (opts?.file) params.set("file", opts.file);
  if (opts?.member) params.set("member", opts.member);
  if (opts?.back) params.set("back", opts.back);
  if (opts?.view) params.set("mode", "view");
  const qs = params.toString();
  return `/documents/edition/${kind}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`;
}
