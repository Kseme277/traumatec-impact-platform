import { useTranslation } from "../../i18n/useTranslation";

export type CertificateGenerationPhase =
  | "preparing"
  | "generating"
  | "uploading"
  | "downloading"
  | "completed"
  | "failed";

export interface CertificateGenerationProgress {
  phase: CertificateGenerationPhase;
  percent: number;
  message: string;
  certificateCount?: number;
}

interface CertificateGenerationProgressBarProps {
  progress: CertificateGenerationProgress;
}

function phaseLabel(phase: CertificateGenerationPhase, t: (key: string) => string): string {
  switch (phase) {
    case "preparing":
      return t("participants.genPhasePreparing");
    case "generating":
      return t("participants.genPhaseGenerating");
    case "uploading":
      return t("participants.genPhaseUploading");
    case "downloading":
      return t("participants.genPhaseDownloading");
    case "completed":
      return t("participants.genPhaseCompleted");
    case "failed":
      return t("participants.genPhaseFailed");
    default:
      return t("participants.generating");
  }
}

export default function CertificateGenerationProgressBar({
  progress,
}: CertificateGenerationProgressBarProps) {
  const { t } = useTranslation();
  // La largeur suit toujours le pourcentage (jamais de saut en arrière) ; l'animation rayée indique « en cours ».
  const busy = progress.phase !== "completed" && progress.phase !== "failed";
  const width = `${Math.min(100, Math.max(progress.percent, 3))}%`;

  return (
    <div className="callout callout-info mt-3" role="status" aria-live="polite" aria-label={progress.message}>
      <div className="d-flex align-items-center justify-content-between mb-2">
        <strong>
          {phaseLabel(progress.phase, t)}
          {progress.certificateCount != null && progress.certificateCount > 0
            ? ` — ${progress.certificateCount} ${t("participants.certificatesLabel")}`
            : ""}
        </strong>
        <span className="small font-weight-bold text-info">{`${Math.round(progress.percent)}%`}</span>
      </div>

      <div className="progress progress-sm">
        <div
          className={`progress-bar bg-success ${busy ? "progress-bar-striped progress-bar-animated" : ""}`}
          style={{ width, transition: "width .6s ease" }}
        />
      </div>

      <p className="small text-muted mt-2 mb-0">{progress.message}</p>
    </div>
  );
}
