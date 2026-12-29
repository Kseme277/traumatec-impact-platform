import Badge from "../../components/ui/badge/Badge";
import type { WorkflowFileReview } from "../../api/workflow";
import { workflowStatusLabel, type WorkflowStatus } from "../auth/types";
import { isWorkflowRejected } from "./eventPackageLock";
import TableIconButton from "../../components/common/TableIconButton";
import { canOpenInEditor, canViewInEditor, editorHref } from "./docEditorLinks";
import PackageFileCorrectionActions from "./PackageFileCorrectionActions";
import { useTranslation } from "../../i18n/useTranslation";
import {
  DocumentFileNameCell,
  fileCategoryFromPath,
  formatDocumentFileDate,
} from "./documentFilePresentation";

interface PackageFileRemarksPanelProps {
  files: WorkflowFileReview[];
  workflowStatus?: string | null;
  centralRemark?: string | null;
  jobId?: string | null;
  canEdit?: boolean;
  onFileCorrected?: () => void;
}

function fileStatusColor(status: WorkflowFileReview["status"]) {
  if (status === "approved") return "success" as const;
  if (status === "rejected") return "error" as const;
  return "warning" as const;
}

export default function PackageFileRemarksPanel({
  files,
  workflowStatus,
  centralRemark,
  jobId,
  canEdit = false,
  onFileCorrected,
}: PackageFileRemarksPanelProps) {
  const { t, locale } = useTranslation();
  const localeTag = locale.startsWith("en") ? "en-GB" : "fr-FR";

  if (files.length === 0 && !centralRemark) {
    return <p className="text-muted mb-0">{t("documents.fileRemarksEmpty")}</p>;
  }

  const withRemarks = files.filter((file) => file.comment?.trim());
  const reviewed = files.filter((file) => file.status !== "pending").length;
  const rejectedCount = files.filter((file) => file.status === "rejected").length;
  const workflowRejected = isWorkflowRejected(
    (workflowStatus ?? null) as WorkflowStatus | null,
  );
  const showEditActions = Boolean(jobId && rejectedCount > 0 && (canEdit || workflowRejected));
  // Colonne d'actions toujours visible dès qu'un job existe (édition en ligne disponible pour tout .docx).
  const showActions = Boolean(jobId);
  const backHref = `${window.location.pathname}${window.location.search}`;

  return (
    <div>
      {centralRemark ? (
        <div className="callout callout-danger py-2 mb-3">
          <h6 className="font-weight-bold text-danger mb-1">{t("workflow.centralRemark")}</h6>
          <p className="mb-0">{centralRemark}</p>
        </div>
      ) : null}

      {showEditActions && rejectedCount > 0 ? (
        <p className="small text-muted mb-3">
          <i className="fas fa-info-circle mr-1" aria-hidden />
          <strong>{t("documents.packageCorrectionTitle")}</strong> — {t("documents.packageCorrectionDesc")}
        </p>
      ) : null}

      <p className="small text-muted mb-2">
        {reviewed}/{files.length} {t("workflow.filesReviewed")}
        {workflowStatus && workflowStatus !== "generated"
          ? ` · ${workflowStatusLabel(workflowStatus as WorkflowStatus, t)}`
          : null}
      </p>

      <div className="table-responsive">
        <table
          className="table table-hover table-sm mb-0"
          style={{ minWidth: showEditActions ? 1080 : showActions ? 1000 : 920 }}
        >
          <thead className="tip-thead">
            <tr>
              <th>{t("documents.fileTable.fileName")}</th>
              <th style={{ width: 120 }}>{t("documents.fileTable.category")}</th>
              <th className="d-none d-sm-table-cell" style={{ width: 90 }}>
                {t("documents.fileTable.format")}
              </th>
              <th style={{ width: 110 }}>{t("workflow.filesTable.status")}</th>
              <th style={{ width: showEditActions ? 200 : 240 }}>{t("workflow.filesTable.remark")}</th>
              <th style={{ width: 120 }}>{t("documents.fileTable.modified")}</th>
              {showActions ? (
                <th className="text-right" style={{ width: showEditActions ? 280 : 140 }}>
                  {t("common.actions")}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {files.map((file) => {
              const displayName = file.file_path || file.template_code;
              const filePath = file.file_path || `${file.template_code}.doc`;
              const remark = file.comment?.trim();
              const canEditFile = showEditActions && file.status === "rejected";
              return (
                <tr key={file.id}>
                  <td className="align-middle">
                    <DocumentFileNameCell name={displayName} filePath={filePath} subtitle={file.template_code} />
                  </td>
                  <td className="align-middle text-muted">{fileCategoryFromPath(filePath, t)}</td>
                  <td className="align-middle text-muted text-uppercase d-none d-sm-table-cell">
                    {filePath.includes(".") ? filePath.split(".").pop()?.toLowerCase() ?? "—" : "—"}
                  </td>
                  <td className="align-middle">
                    <Badge color={fileStatusColor(file.status)} size="sm">
                      {t(`workflow.fileStatus.${file.status}`)}
                    </Badge>
                  </td>
                  <td className="align-middle">
                    {remark ? (
                      <small className="text-truncate-2 d-block">{remark}</small>
                    ) : (
                      <small className="text-muted font-italic">{t("workflow.noRemarkYet")}</small>
                    )}
                  </td>
                  <td className="align-middle text-muted">
                    {formatDocumentFileDate(file.reviewed_at ?? file.created_at, localeTag)}
                  </td>
                  {showActions && jobId ? (
                    <td className="align-top text-right">
                      <div className="d-flex flex-wrap align-items-center justify-content-end" style={{ gap: 6 }}>
                        {canViewInEditor(filePath) ? (
                          <TableIconButton
                            label={t("docEditor.view")}
                            href={editorHref("package", jobId, { file: file.id, view: true, back: backHref })}
                          >
                            <i className="fas fa-eye" />
                          </TableIconButton>
                        ) : null}
                        {canOpenInEditor(filePath) ? (
                          <TableIconButton
                            label={t("docEditor.editOnline")}
                            href={editorHref("package", jobId, { file: file.id, back: backHref })}
                          >
                            <i className="fas fa-pencil-alt" />
                          </TableIconButton>
                        ) : null}
                        {canEditFile ? (
                          <PackageFileCorrectionActions jobId={jobId} file={file} onCorrected={onFileCorrected} />
                        ) : null}
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {withRemarks.length === 0 ? <p className="small text-muted mt-2 mb-0">{t("documents.fileRemarksNoComments")}</p> : null}
    </div>
  );
}
