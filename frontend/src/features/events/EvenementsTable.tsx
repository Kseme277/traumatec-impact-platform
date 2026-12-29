import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import type { Evenement } from "./types";
import { themeLabel } from "./types";
import type { EventSortDir, EventSortField } from "./eventSort";
import { formatDateRangeFr } from "./eventDates";
import ProjectStatusBadge from "./ProjectStatusBadge";
import Badge from "../../components/ui/badge/Badge";
import { getPackageGenerationUrgency, needsPackageGenerationHighlight } from "./packageGenerationUrgency";
import { isEventPackageApproved, isEventPackageRejected } from "../documents/eventWorkflowUi";
import { isEventOpen } from "./projectStatus";
import { downloadGenerationZip } from "../../api/docgen";
import { getApiToken } from "../../lib/apiToken";
import EventProgressBar from "./EventProgressBar";
import { showToast } from "../../lib/swal";
import "./eventsWidgets.css";

async function copyRegistrationLink(eventId: string) {
  const link = `${window.location.origin}/inscription/${eventId}`;
  try {
    await navigator.clipboard.writeText(link);
    showToast("Lien copié", "success");
  } catch {
    window.prompt("Lien d'inscription", link);
  }
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
}

function TeamAvatar({ name, role, alt = false }: { name: string; role: string; alt?: boolean }) {
  return (
    <li>
      <span className={`tip-avatar img-circle${alt ? " tip-avatar-alt" : ""}`} title={`${role} : ${name}`}>
        {initials(name)}
      </span>
    </li>
  );
}

interface EvenementsTableProps {
  events: Evenement[];
  sortBy: EventSortField;
  sortDir: EventSortDir;
  onSort: (field: EventSortField) => void;
  onClose: (event: Evenement) => void;
  onDelete: (event: Evenement) => void;
  showAdminActions?: boolean;
  showCreateAction?: boolean;
  onImportClick?: () => void;
}

type SortableColumn = {
  key: EventSortField;
  label: string;
};

function SortIcon({
  field,
  sortBy,
  sortDir,
}: {
  field: EventSortField;
  sortBy: EventSortField;
  sortDir: EventSortDir;
}) {
  if (sortBy !== field) {
    return <i className="fas fa-sort ml-1 text-white-50" aria-hidden />;
  }
  return <i className={`fas ${sortDir === "asc" ? "fa-sort-up" : "fa-sort-down"} ml-1`} aria-hidden />;
}

export default function EvenementsTable({
  events,
  sortBy,
  sortDir,
  onSort,
  onClose,
  onDelete,
  showAdminActions = false,
}: EvenementsTableProps) {
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();

  const handleDownloadPackage = async (event: Evenement) => {
    if (!event.latest_package_job_id) return;
    try {
      const token = await getApiToken(getToken);
      await downloadGenerationZip(
        token,
        event.latest_package_job_id,
        event.latest_package_zip_filename ?? "paquet.zip",
      );
    } catch {
      // download errors surfaced by API layer
    }
  };

  const sortableColumns: SortableColumn[] = [
    { key: "project_number", label: t("widgets.tableNumber") },
    { key: "title", label: t("widgets.tableEvent") },
  ];

  if (events.length === 0) {
    return (
<p className="text-muted text-center py-5 mb-0">{t("events.noResults")}</p>
    );
  }

  return (
    <div className="table-responsive">
      <table className="table table-hover projects mb-0" style={{ minWidth: 980 }}>
        <thead style={{ background: "var(--tip-card-accent)", color: "#fff" }}>
          <tr>
            {sortableColumns.map((column) => (
              <th key={column.key} className="border-0">
                <button
                  type="button"
                  onClick={() => onSort(column.key)}
                  className="btn btn-link p-0 text-white font-weight-bold text-decoration-none"
                  aria-label={`${t("events.sortBy")} ${column.label}`}
                >
                  <span>{column.label}</span>
                  <SortIcon field={column.key} sortBy={sortBy} sortDir={sortDir} />
                </button>
              </th>
            ))}
            <th className="border-0">{t("widgets.tableTeam")}</th>
            <th className="border-0" style={{ width: 170 }}>{t("widgets.tableProgress")}</th>
            <th className="border-0 text-center">
              <button
                type="button"
                onClick={() => onSort("project_status")}
                className="btn btn-link p-0 text-white font-weight-bold text-decoration-none"
                aria-label={`${t("events.sortBy")} ${t("widgets.tableStatus")}`}
              >
                <span>{t("widgets.tableStatus")}</span>
                <SortIcon field="project_status" sortBy={sortBy} sortDir={sortDir} />
              </button>
            </th>
            <th className="border-0 text-right">{t("common.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const packageUrgent = needsPackageGenerationHighlight(event);
            const urgency = getPackageGenerationUrgency(event);
            const validated = isEventPackageApproved(event);
            const rejected = isEventPackageRejected(event);
            const canDownloadApproved =
              validated &&
              event.latest_package_job_id &&
              event.latest_package_zip_available !== false;
            return (
              <tr
                key={event.id}
                className={validated ? "text-muted" : packageUrgent ? "tip-row-due" : ""}
                style={validated ? { opacity: 0.65 } : undefined}
              >
                <td className="text-monospace small">
                  <span className="d-block text-truncate" style={{ maxWidth: 120 }} title={event.project_number}>
                    {event.project_number}
                  </span>
                </td>
                <td>
                  <div className="d-flex flex-wrap align-items-center" style={{ gap: ".5rem" }}>
                    <Link to={`/evenements/${event.id}`} className="font-weight-bold" title={event.title}>
                      {event.title}
                    </Link>
                    {packageUrgent && (
                      <Badge color={urgency === "overdue" ? "error" : "warning"} size="sm">
                        {urgency === "overdue" ? t("events.packageOverdueBadge") : t("events.packageDueBadge")}
                      </Badge>
                    )}
                  </div>
                  {packageUrgent && (
                    <Link to={`/documents/generation?event=${event.id}`} className="small d-block">
                      {t("events.packageDueLink")}
                    </Link>
                  )}
                  {!packageUrgent && rejected && (
                    <Link to={`/documents/generation?event=${event.id}`} className="small d-block">
                      {t("events.packageRegenerateLink")}
                    </Link>
                  )}
                  {!packageUrgent && canDownloadApproved && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadPackage(event)}
                      className="btn btn-link btn-sm p-0 d-block"
                    >
                      <i className="fas fa-download mr-1" aria-hidden />
                      {t("documents.downloadValidatedPackage")}
                    </button>
                  )}
                  <small className="d-block text-muted">
                    {[
                      `${t("widgets.created")} ${new Date(event.created_at).toLocaleDateString(localeTag)}`,
                      [event.city, event.country].filter(Boolean).join(", "),
                      formatDateRangeFr(event.start_date, event.end_date),
                      event.preparation_theme ? themeLabel(event.preparation_theme) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </td>
                <td>
                  <ul className="tip-avatar-list">
                    {event.responsible_person ? (
                      <TeamAvatar name={event.responsible_person} role={t("widgets.supportManager")} />
                    ) : null}
                    {event.national_responsible_name ? (
                      <TeamAvatar name={event.national_responsible_name} role={t("widgets.nationalManager")} alt />
                    ) : null}
                    {!event.responsible_person && !event.national_responsible_name ? (
                      <li className="text-muted small">{t("widgets.noTeam")}</li>
                    ) : null}
                  </ul>
                </td>
                <td>
                  <EventProgressBar event={event} to={`/evenements/${event.id}?tab=tasks`} />
                </td>
                <td className="text-center">
                  <ProjectStatusBadge projectStatus={event.project_status} />
                </td>
                <td className="text-right text-nowrap">
                  {event.registration_open && (
                    <>
                      <span className="badge badge-success mr-1" title={t("registration.openedBadge")}>
                        <i className="fas fa-user-plus" aria-hidden /> {t("registration.openedBadge")}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline-success btn-sm mr-1"
                        title={t("registration.copyLink")}
                        aria-label={t("registration.copyLink")}
                        onClick={() => void copyRegistrationLink(event.id)}
                      >
                        <i className="fas fa-link" aria-hidden />
                      </button>
                    </>
                  )}
                  <Link className="btn btn-outline-secondary btn-sm" to={`/evenements/${event.id}`}>
                    <i className="fas fa-folder" aria-hidden /> {t("widgets.view")}
                  </Link>{" "}
                  <Link className="btn btn-outline-secondary btn-sm" to={`/evenements/${event.id}/modifier`}>
                    <i className="fas fa-pencil-alt" aria-hidden /> {t("widgets.edit")}
                  </Link>
                  {isEventOpen(event.project_status) && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm"
                        title={t("events.closeEvent")}
                        aria-label={t("events.closeEvent")}
                        onClick={() => onClose(event)}
                      >
                        <i className="fas fa-check" aria-hidden />
                      </button>
                    </>
                  )}
                  {showAdminActions && (
                    <>
                      {" "}
                      <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => onDelete(event)}>
                        <i className="fas fa-trash" aria-hidden /> {t("widgets.delete")}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
