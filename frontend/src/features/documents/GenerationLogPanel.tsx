import { useEffect, useRef } from "react";
import type { GenerationLogEntry } from "./types";
import { useTranslation } from "../../i18n/useTranslation";

function levelClass(level: string): string {
  if (level === "error") return "text-danger";
  if (level === "warn" || level === "warning") return "text-warning";
  return "text-secondary";
}

interface GenerationLogPanelProps {
  logs: GenerationLogEntry[];
  title?: string;
  emptyMessage?: string;
  /** Hauteur maximale de la zone défilante, en pixels. */
  maxHeight?: number;
}

export default function GenerationLogPanel({
  logs,
  title,
  emptyMessage,
  maxHeight = 256,
}: GenerationLogPanelProps) {
  const { t, localeTag } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="card card-outline mb-0" style={{ borderTopWidth: 1 }}>
      <div className="card-header py-2">
        <h3 className="card-title small font-weight-bold text-uppercase text-muted">
          {title ?? t("documents.generationLogs")}
        </h3>
      </div>
      <div ref={scrollRef} className="card-body py-2 text-monospace small bg-light" style={{ overflowY: "auto", maxHeight }}>
        {logs.length === 0 ? (
          <p className="text-muted mb-0">{emptyMessage ?? t("documents.noGenerationLogs")}</p>
        ) : (
          <ul className="list-unstyled mb-0">
            {logs.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="d-flex flex-wrap">
                <span className="text-muted mr-2 flex-shrink-0">{new Date(entry.at).toLocaleTimeString(localeTag)}</span>
                <span className={levelClass(entry.level)}>{entry.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
