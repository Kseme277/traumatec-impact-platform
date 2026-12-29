import { templateFileExtension } from "./templateFileExtension";

type TranslateFn = (key: string) => string;

const ICON_CLASSES: Record<string, string> = {
  document: "text-primary",
  spreadsheet: "text-success",
  pdf: "text-danger",
  presentation: "text-warning",
  image: "text-purple",
  other: "text-muted",
};

function resolveFileKind(ext: string): keyof typeof ICON_CLASSES {
  if (["doc", "docx", "odt", "rtf", "txt", "docm", "dot", "dotx"].includes(ext)) {
    return "document";
  }
  if (["xlsx", "xls", "ods", "csv"].includes(ext)) {
    return "spreadsheet";
  }
  if (ext === "pdf") return "pdf";
  if (["ppt", "pptx", "odp"].includes(ext)) {
    return "presentation";
  }
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) {
    return "image";
  }
  return "other";
}

function iconForKind(kind: keyof typeof ICON_CLASSES): string {
  if (kind === "spreadsheet") return "fas fa-file-excel";
  if (kind === "pdf") return "fas fa-file-pdf";
  if (kind === "presentation") return "fas fa-file-powerpoint";
  if (kind === "image") return "fas fa-file-image";
  if (kind === "document") return "fas fa-file-word";
  return "fas fa-file";
}

export function fileCategoryFromPath(filePath: string, t: TranslateFn): string {
  const kind = resolveFileKind(templateFileExtension(filePath));
  const key = `documents.fileCategory.${kind}`;
  const translated = t(key);
  return translated === key ? kind : translated;
}

export function formatDocumentFileDate(value: string | null | undefined, localeTag: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(localeTag, { day: "2-digit", month: "short", year: "numeric" });
}

interface FileTypeIconProps {
  filePath: string;
  className?: string;
}

export function FileTypeIcon({ filePath, className = "" }: FileTypeIconProps) {
  const ext = templateFileExtension(filePath);
  const kind = resolveFileKind(ext);
  return (
    <span
      className={`d-inline-flex align-items-center justify-content-center border bg-light flex-shrink-0 ${className}`.trim()}
      style={{ width: 36, height: 36 }}
    >
      <i className={`${iconForKind(kind)} ${ICON_CLASSES[kind]}`} aria-hidden />
    </span>
  );
}

interface DocumentFileNameCellProps {
  name: string;
  filePath: string;
  subtitle?: string;
}

export function DocumentFileNameCell({ name, filePath, subtitle }: DocumentFileNameCellProps) {
  return (
    <div className="d-flex align-items-center" style={{ minWidth: 0, gap: 10 }}>
      <FileTypeIcon filePath={filePath} />
      <div style={{ minWidth: 0 }}>
        <div className="text-truncate font-weight-bold" title={name}>
          {name}
        </div>
        {subtitle ? (
          <small className="text-muted d-block text-truncate" title={subtitle}>
            {subtitle}
          </small>
        ) : null}
      </div>
    </div>
  );
}
