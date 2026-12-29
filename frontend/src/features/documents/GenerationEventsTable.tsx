import { Link } from "react-router";
import { FileArchive } from "lucide-react";
import GuidedEmptyState from "../../components/common/GuidedEmptyState";
import Badge from "../../components/ui/badge/Badge";
import type { Evenement } from "../events/types";
import { formatEventDateRange } from "../events/eventDates";
import { statusColor, statusLabel } from "../events/types";
import { useTranslation } from "../../i18n/useTranslation";

interface GenerationEventsTableProps {
  events: Evenement[];
  onOpen: (eventId: string) => void;
}

export default function GenerationEventsTable({ events, onOpen }: GenerationEventsTableProps) {
  const { t } = useTranslation();

  if (events.length === 0) {
    return (
      <GuidedEmptyState icon={FileArchive} title={t("documents.noEligible")} message={t("ux.noEventsDesc")}>
        <Link to="/evenements" className="btn btn-sm btn-default">
          {t("documents.eventList")}
        </Link>
      </GuidedEmptyState>
    );
  }

  return (
    <div className="table-responsive">
      <table className="table table-hover table-sm table-bordered mb-0" style={{ minWidth: 820 }}>
        <thead style={{ background: "#6f8fa0", color: "#fff" }}>
          <tr>
            <th style={{ width: 110 }}>{t("documents.generationTable.project")}</th>
            <th>{t("documents.generationTable.event")}</th>
            <th style={{ width: 110 }}>{t("common.status")}</th>
            <th style={{ width: 150 }}>{t("documents.generationTable.dates")}</th>
            <th style={{ width: 180 }}>{t("documents.generationTable.location")}</th>
            <th className="text-right" style={{ width: 72 }}>
              {t("common.actions")}
            </th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const place = [event.city, event.country].filter(Boolean).join(", ");
            return (
              <tr key={event.id} className="cursor-pointer" onClick={() => onOpen(event.id)}>
                <td className="align-middle text-monospace">
                  <span className="d-block text-truncate" title={event.project_number}>
                    {event.project_number}
                  </span>
                </td>
                <td className="align-middle">
                  <span className="d-block text-truncate font-weight-bold" style={{ maxWidth: 360 }} title={event.title}>
                    {event.title}
                  </span>
                </td>
                <td className="align-middle">
                  <Badge color={statusColor(event.status)} size="sm">
                    {statusLabel(event.status, t)}
                  </Badge>
                </td>
                <td className="align-middle text-muted">{formatEventDateRange(event)}</td>
                <td className="align-middle text-muted">
                  <span className="d-block text-truncate" title={place}>
                    {place || "—"}
                  </span>
                </td>
                <td className="align-middle text-right">
                  <button
                    type="button"
                    className="btn btn-xs btn-default"
                    aria-label={t("documents.generationTable.open")}
                    title={t("documents.generationTable.open")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(event.id);
                    }}
                  >
                    <i className="fas fa-play" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
