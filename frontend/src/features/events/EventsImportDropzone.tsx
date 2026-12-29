import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { useTranslation } from "../../i18n/useTranslation";
import EventsImportProgressBar from "./EventsImportProgressBar";

import type { ImportJobProgress } from "./types";

interface EventsImportDropzoneProps {
  isSubmitting?: boolean;
  importProgress?: ImportJobProgress | null;
  onImport: (file: File) => Promise<void>;
}

export default function EventsImportDropzone({
  isSubmitting = false,
  importProgress = null,
  onImport,
}: EventsImportDropzoneProps) {
  const { t } = useTranslation();

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (file) {
        void onImport(file);
      }
    },
    [onImport],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
      "application/vnd.ms-excel": [".xls"],
    },
    maxFiles: 1,
    disabled: isSubmitting,
  });

  return (
    <div>
      <div
        {...getRootProps()}
        className={`text-center p-4 border ${isDragActive ? "border-success bg-light" : "bg-light"}`}
        style={{
          borderStyle: "dashed",
          borderWidth: 2,
          cursor: isSubmitting ? "not-allowed" : "pointer",
          opacity: isSubmitting ? 0.6 : 1,
        }}
      >
        <input {...getInputProps()} />
        <div className="mb-2 text-success">
          <i className="fas fa-file-upload fa-2x" />
        </div>
        <p className="font-weight-bold mb-1">
          {isSubmitting
            ? t("common.importing")
            : isDragActive
              ? t("common.dragDropHere")
              : t("events.importDropzone")}
        </p>
        <p className="small text-muted mb-0">{t("events.importDropzoneHint")}</p>
      </div>

      {importProgress && <EventsImportProgressBar progress={importProgress} />}
    </div>
  );
}
