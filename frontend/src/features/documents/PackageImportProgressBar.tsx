import type { PackageImportProgress } from "./types";
import { useTranslation } from "../../i18n/useTranslation";

interface PackageImportProgressBarProps {
  progress: PackageImportProgress;
}

function phaseLabel(phase: string, useAi: boolean, t: (key: string) => string): string {
  switch (phase) {
    case "upload":
      return t("documents.importPhaseUpload");
    case "analyzing":
      return useAi ? t("documents.importPhaseAi") : t("documents.importPhaseAnalyze");
    case "saving":
      return t("documents.importPhaseSaving");
    case "completed":
      return t("documents.importPhaseDone");
    case "failed":
      return t("documents.importPhaseFailed");
    default:
      return t("documents.importPhaseDefault");
  }
}

export default function PackageImportProgressBar({ progress }: PackageImportProgressBarProps) {
  const { t } = useTranslation();
  const isIndeterminate = progress.total === 0 && progress.status !== "completed";
  const width = isIndeterminate ? "40%" : `${Math.max(progress.percent, 2)}%`;
  const detail = progress.current_file || progress.filename;

  return (
    <div
      className="callout callout-info mt-3 mb-0"
      role="status"
      aria-live="polite"
      aria-label={progress.message}
    >
      <div className="d-flex align-items-center justify-content-between mb-2">
        <strong>
          {phaseLabel(progress.phase, progress.use_ai, t)} — {detail}
        </strong>
        <span className="small font-weight-bold text-info">{isIndeterminate ? "…" : `${progress.percent}%`}</span>
      </div>

      <div className="progress" style={{ height: 10 }}>
        <div
          className={`progress-bar bg-success ${isIndeterminate ? "progress-bar-striped progress-bar-animated" : ""}`}
          style={{ width }}
        />
      </div>

      <p className="small text-muted mt-2 mb-0">{progress.message}</p>

      {progress.total > 0 && (
        <p className="small text-muted mt-1 mb-0">
          {progress.processed.toLocaleString("fr-FR")} / {progress.total.toLocaleString("fr-FR")}{" "}
          {t("documents.importFilesUnit")}
        </p>
      )}
    </div>
  );
}
