import { Link } from "react-router";
import { useTranslation } from "../../i18n/useTranslation";
import type { Evenement } from "./types";
import { computeEventProgress, serverEventProgress } from "./eventProgress";
import "./eventsWidgets.css";

interface EventProgressBarProps {
  event: Evenement;
  /** Version fine (en-tête de la page de détail). */
  compact?: boolean;
  /** Lien vers l'onglet Tâches (liste). */
  to?: string;
  /** Ou action au clic (page de détail : ouvre l'onglet Tâches). */
  onClick?: () => void;
  /** Surcharge « X / Y » (mise à jour immédiate depuis le Kanban). */
  override?: { done: number; total: number };
}

/** Barre de progression AdminLTE : tâches faites / total, cliquable vers l'onglet Tâches. */
export default function EventProgressBar({ event, compact = false, to, onClick, override }: EventProgressBarProps) {
  const { t } = useTranslation();
  const server = override && override.total > 0
    ? (() => {
        const percent = Math.round((override.done / override.total) * 100);
        return { ...override, percent, color: serverEventProgress({ ...event, tasks_total: override.total, tasks_done: override.done, progress_percent: percent })!.color };
      })()
    : serverEventProgress(event);
  const fallback = server ? null : computeEventProgress(event);
  const progress = server ?? fallback!;
  const tooltip = server
    ? `${t("widgets.tasksDoneLabel")} : ${server.done} / ${server.total}`
    : `${t("widgets.progressStepsLabel")} : ${progress.done}/${progress.total}\n${fallback!.steps
        .map((s) => `${s.done ? "✓" : "○"} ${t(s.labelKey)}`)
        .join("\n")}`;
  const body = (
    <>
      <div className="progress progress-sm">
        <div
          className={`progress-bar bg-${progress.color}`}
          role="progressbar"
          style={{ width: `${progress.percent}%` }}
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
      <small className="text-muted">
        {progress.percent} {t("widgets.progressDone")}
        {server ? ` · ${server.done} / ${server.total} ${t("widgets.tasksShort")}` : ""}
      </small>
    </>
  );
  const cls = `tip-event-progress ${compact ? "tip-event-progress-compact" : ""}`;
  if (to) {
    return (
      <Link className={`${cls} tip-event-progress-link`} to={to} title={tooltip}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={`${cls} tip-event-progress-link`} onClick={onClick} title={tooltip}>
        {body}
      </button>
    );
  }
  return (
    <div className={cls} title={tooltip}>
      {body}
    </div>
  );
}
