import { useMemo } from "react";
import Timeline, { type TimelineItem } from "../../components/adminlte/Timeline";
import { useTranslation } from "../../i18n/useTranslation";
import type { GenerationJob } from "./types";

interface GenerationTimelineProps {
  jobs: GenerationJob[];
}

/** Historique des générations de documents (widget Timeline AdminLTE, plus récent en premier). */
export default function GenerationTimeline({ jobs }: GenerationTimelineProps) {
  const { t, localeTag } = useTranslation();

  const items = useMemo(() => {
    const fmt = (iso: string) => {
      const at = new Date(iso);
      return {
        date: at.toLocaleDateString(localeTag, { day: "numeric", month: "short", year: "numeric" }),
        time: at.toLocaleTimeString(localeTag, { hour: "2-digit", minute: "2-digit" }),
        ts: at.getTime(),
      };
    };
    const out: Array<TimelineItem & { ts: number }> = [];
    jobs.forEach((job) => {
      const created = fmt(job.completed_at ?? job.created_at);
      const files = job.certificate_count ? `${job.certificate_count} ${t("widgets.tlFiles")}` : undefined;
      const base = job.zip_filename ? [job.zip_filename, files].filter(Boolean).join(" · ") : files;
      if (job.status === "failed") {
        out.push({ id: `${job.id}-gen`, ...created, icon: "fas fa-exclamation-triangle", color: "red", title: t("widgets.tlGenerationFailed"), body: job.error_message ?? base });
      } else if (job.status === "completed") {
        out.push({ id: `${job.id}-gen`, ...created, icon: "fas fa-file-archive", color: "blue", title: t("widgets.tlGenerated"), body: base });
      } else {
        out.push({ id: `${job.id}-gen`, ...created, icon: "fas fa-cog", color: "yellow", title: t("widgets.tlGenerationRunning"), body: base });
      }
      const wf = job.workflow_status;
      if (wf) {
        const upd = fmt(job.completed_at ?? job.created_at);
        const step = (suffix: string, icon: string, color: TimelineItem["color"], title: string) =>
          out.push({ id: `${job.id}-${suffix}`, ...upd, ts: upd.ts + 1, icon, color, title });
        if (wf === "approved") {
          step("ok", "fas fa-check-double", "green", t("widgets.tlValidated"));
          if (job.zip_available !== false) step("dl", "fas fa-download", "teal", t("widgets.tlDownload"));
        } else if (wf === "procedure_rejected" || wf === "validator_rejected") {
          step("ko", "fas fa-times", "red", t("widgets.tlRejected"));
        } else if (wf === "procedure_approved" || wf === "under_final_validation") {
          step("ctl", "fas fa-clipboard-check", "green", t("widgets.tlControlled"));
        } else if (wf === "submitted" || wf === "under_procedure_review") {
          step("sub", "fas fa-paper-plane", "blue", t("widgets.tlSubmitted"));
        }
      }
    });
    return out.sort((a, b) => b.ts - a.ts);
  }, [jobs, localeTag, t]);

  if (items.length === 0) return null;
  return <Timeline items={items} />;
}
