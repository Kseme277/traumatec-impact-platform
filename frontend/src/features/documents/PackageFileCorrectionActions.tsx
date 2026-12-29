import { useAuth } from "../../context/AuthContext";
import { useRef, useState } from "react";
import Badge from "../../components/ui/badge/Badge";
import {
  downloadPackageFile,
  uploadPackageFileCorrection,
  type WorkflowFileReview,
} from "../../api/workflow";
import { getApiToken } from "../../lib/apiToken";
import { ApiError } from "../../api/client";
import { showError, showSuccess } from "../../lib/swal";
import { useTranslation } from "../../i18n/useTranslation";

interface PackageFileCorrectionActionsProps {
  jobId: string;
  file: WorkflowFileReview;
  onCorrected?: () => void;
}

export default function PackageFileCorrectionActions({
  jobId,
  file,
  onCorrected,
}: PackageFileCorrectionActionsProps) {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleDownload() {
    try {
      const token = await getApiToken(getToken);
      await downloadPackageFile(token, jobId, file.id);
    } catch (err) {
      showError(
        t("common.error"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    }
  }

  async function handleUpload(selected: File | null) {
    if (!selected) return;
    setUploading(true);
    try {
      const token = await getApiToken(getToken);
      await uploadPackageFileCorrection(token, jobId, file.id, selected);
      await showSuccess(t("documents.packageFileUploaded"), t("documents.packageFileUploadedDesc"));
      onCorrected?.();
    } catch (err) {
      showError(
        t("common.error"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const revision = file.file_revision ?? 0;

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center justify-content-end" style={{ gap: 8 }}>
        {revision > 0 ? (
          <Badge color="success" size="sm">
            {t("documents.fileCorrectedBadge")} v{revision}
          </Badge>
        ) : null}
        <button type="button" className="btn btn-sm btn-default" onClick={() => void handleDownload()}>
          <i className="fas fa-download mr-1" />
          {t("documents.downloadFile")}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-default"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <i className="fas fa-upload mr-1" />
          {uploading ? t("documents.uploadingCorrection") : t("documents.uploadCorrection")}
        </button>
        <input
          ref={inputRef}
          type="file"
          className="d-none"
          aria-label={t("documents.uploadCorrection")}
          accept={file.file_path?.match(/\.[^.]+$/)?.[0] ?? ".doc,.docx"}
          onChange={(event) => void handleUpload(event.target.files?.[0] ?? null)}
        />
      </div>
    </div>
  );
}
