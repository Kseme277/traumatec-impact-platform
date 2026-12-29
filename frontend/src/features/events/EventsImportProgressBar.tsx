import type { ImportJobProgress } from "./types";

interface EventsImportProgressBarProps {
  progress: ImportJobProgress;
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case "upload":
      return "Envoi";
    case "parsing":
      return "Analyse";
    case "importing":
      return "Enregistrement";
    case "completed":
      return "Terminé";
    case "failed":
      return "Échec";
    default:
      return "Import";
  }
}

export default function EventsImportProgressBar({ progress }: EventsImportProgressBarProps) {
  const isIndeterminate = progress.total === 0 && progress.status !== "completed";
  const width = isIndeterminate ? "40%" : `${Math.max(progress.percent, 2)}%`;

  return (
    <div className="callout callout-info mt-3" role="status" aria-live="polite" aria-label={progress.message}>
      <div className="d-flex align-items-center justify-content-between mb-2">
        <strong>
          {phaseLabel(progress.phase)} — {progress.filename}
        </strong>
        <span className="small font-weight-bold text-info">{isIndeterminate ? "…" : `${progress.percent}%`}</span>
      </div>

      <div className="progress progress-sm">
        <div
          className={`progress-bar bg-success ${isIndeterminate ? "progress-bar-striped progress-bar-animated" : ""}`}
          style={{ width }}
        />
      </div>

      <p className="small text-muted mt-2 mb-0">{progress.message}</p>

      {progress.total > 0 && (
        <p className="small text-muted mb-0">
          {progress.processed.toLocaleString("fr-FR")} / {progress.total.toLocaleString("fr-FR")} lignes
        </p>
      )}
    </div>
  );
}
