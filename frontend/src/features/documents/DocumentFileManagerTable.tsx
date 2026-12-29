import type { ReactNode } from "react";
import { useTranslation } from "../../i18n/useTranslation";
import {
  DocumentFileNameCell,
  fileCategoryFromPath,
  formatDocumentFileDate,
} from "./documentFilePresentation";
import { templateFileExtension } from "./templateFileExtension";

export interface DocumentFileManagerRow {
  id: string;
  name: string;
  filePath: string;
  subtitle?: string;
  category?: string;
  modifiedAt?: string | null;
  isActive?: boolean;
}

interface DocumentFileManagerTableProps {
  rows: DocumentFileManagerRow[];
  renderActions?: (row: DocumentFileManagerRow) => ReactNode;
  emptyMessage?: string;
  minWidthClass?: string;
}

export default function DocumentFileManagerTable({
  rows,
  renderActions,
  emptyMessage,
  minWidthClass = "",
}: DocumentFileManagerTableProps) {
  const { t, locale } = useTranslation();
  const localeTag = locale.startsWith("en") ? "en-GB" : "fr-FR";
  const hasActions = Boolean(renderActions);

  if (rows.length === 0) {
    return <p className="text-muted px-3 py-3 mb-0">{emptyMessage ?? t("documents.fileTableEmpty")}</p>;
  }

  return (
    <div className="table-responsive">
      <table className={`table table-hover table-sm table-bordered mb-0 ${minWidthClass}`.trim()}>
        <thead style={{ background: "#6f8fa0", color: "#fff" }}>
          <tr>
            <th>{t("documents.fileTable.fileName")}</th>
            <th>{t("documents.fileTable.category")}</th>
            <th className="d-none d-sm-table-cell">{t("documents.fileTable.format")}</th>
            <th>{t("documents.fileTable.modified")}</th>
            {hasActions ? <th className="text-right">{t("documents.fileTable.action")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={row.isActive ? "table-info" : ""}>
              <td className="align-middle">
                <DocumentFileNameCell name={row.name} filePath={row.filePath} subtitle={row.subtitle} />
              </td>
              <td className="align-middle text-muted">{row.category ?? fileCategoryFromPath(row.filePath, t)}</td>
              <td className="align-middle text-muted text-uppercase d-none d-sm-table-cell">
                {templateFileExtension(row.filePath) || "—"}
              </td>
              <td className="align-middle text-muted">{formatDocumentFileDate(row.modifiedAt, localeTag)}</td>
              {hasActions ? (
                <td className="align-middle text-right">
                  <div className="d-flex flex-wrap align-items-center justify-content-end" style={{ gap: 6 }}>
                    {renderActions?.(row)}
                  </div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
