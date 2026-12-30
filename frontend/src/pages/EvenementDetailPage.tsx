import BackLink from "../components/common/BackLink";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "../context/AuthContext";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import PageMeta from "../components/common/PageMeta";
import SpinnerLoader from "../components/common/SpinnerLoader";
import Badge from "../components/ui/badge/Badge";
import { useEvents } from "../features/events/useEvents";
import type { PackageCandidate, PreparationTheme } from "../features/events/types";
import { themeLabel } from "../features/events/types";
import { packageTypeLabel } from "../features/events/themeOptions";
import { formatDateRangeFr } from "../features/events/eventDates";
import EventRegistrationCard from "../features/events/EventRegistrationCard";
import EventKanban from "../features/events/EventKanban";
import EventProgramme from "../features/events/EventProgramme";
import EventActivitiesPanel from "../features/events/EventActivitiesPanel";
import EventStatsPanel from "../features/events/EventStatsPanel";
import { EventCertificatesPanel, EventPeoplePanel } from "../features/events/EventPeoplePanel";
import type { EventTask } from "../api/eventTasks";
import EventProgressBar from "../features/events/EventProgressBar";
import ProjectStatusBadge from "../features/events/ProjectStatusBadge";
import { isEventOpen } from "../features/events/projectStatus";
import { useTipAuth } from "../context/TipAuthContext";
import { useTranslation } from "../i18n/useTranslation";
import { fetchEvent } from "../api/events";
import { fetchGenerationHistory, downloadGenerationZip } from "../api/docgen";
import { getApiToken } from "../lib/apiToken";
import GenerationTimeline from "../features/documents/GenerationTimeline";
import GenerationHistoryPanel from "../features/documents/GenerationHistoryPanel";
import { getApprovedGenerationJob } from "../features/documents/eventPackageLock";
import { isEventPackageApproved } from "../features/documents/eventWorkflowUi";
import type { GenerationJob } from "../features/documents/types";
import { ApiError } from "../api/client";
import { showError } from "../lib/swal";
import { revalidateTipKeys, useTipSWR } from "../lib/swr";

function DetailRow({
  label,
  children,
  multiline = false,
}: {
  label: string;
  children: React.ReactNode;
  multiline?: boolean;
}) {
  return (
    <div className="row border-bottom py-2 mx-0">
      <span className="col-sm-4 text-muted font-weight-bold">{label}</span>
      <div className={`col-sm-8 ${multiline ? "text-break" : ""}`}>{children}</div>
    </div>
  );
}

export default function EvenementDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { isAdmin } = useTipAuth();
  const { t, locale } = useTranslation();
  const { close, remove, update } = useEvents();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<"info" | "participants" | "tasks" | "programme" | "stats" | "activities" | "badges" | "documents" | "certificates">(
    searchParams.get("tab") === "tasks" ? "tasks" : (["stats", "activities", "badges", "participants", "certificates"] as const).find((k) => k === searchParams.get("tab")) ?? "info",
  );
  const [taskStats, setTaskStats] = useState<{ done: number; total: number } | null>(null);
  const onTasksChange = (tasks: EventTask[]) =>
    setTaskStats({ done: tasks.filter((x) => x.status === "done").length, total: tasks.length });

  const {
    data: event,
    isLoading,
    error: eventError,
    mutate: mutateEvent,
  } = useTipSWR(id ? (["event", id] as const) : null, (token) => fetchEvent(token, id!));

  const { data: generationHistoryData, isLoading: historyIsLoading } = useTipSWR(
    id ? (["generation-history", id] as const) : null,
    async (token) => {
      try {
        return await fetchGenerationHistory(token, id!);
      } catch {
        return [];
      }
    },
  );

  const generationHistory = generationHistoryData ?? [];
  const historyLoading = historyIsLoading && !generationHistoryData;
  const showLoading = isLoading && !event;

  const handleDownloadJob = async (job: GenerationJob) => {
    try {
      const token = await getApiToken(getToken);
      await downloadGenerationZip(token, job.id, job.zip_filename ?? "paquet.zip");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t("documents.downloadFailed");
      await showError(t("common.error"), message);
    }
  };

  const approvedJob = useMemo(
    () => getApprovedGenerationJob(generationHistory),
    [generationHistory],
  );

  if (showLoading) {
    return <SpinnerLoader message={t("events.loading")} />;
  }

  if (!event) {
    return (
      <div className="py-5 text-center">
        <p className="text-muted">
          {eventError instanceof ApiError && eventError.status === 403 ? t("events.forbidden") : t("events.notFound")}
        </p>
        <BackLink to="/evenements" className="btn btn-default mt-3">
          {t("events.backToList")}
        </BackLink>
      </div>
    );
  }

  const handleClose = async () => {
    const ok = await close(event);
    if (ok) {
      await mutateEvent();
    }
  };

  const handleDelete = async () => {
    const ok = await remove(event);
    if (ok) navigate("/evenements");
  };

  const packageApproved = isEventPackageApproved(event) || approvedJob !== null;
  const canDownloadValidatedPackage = Boolean(
    approvedJob && approvedJob.zip_available !== false,
  );

  return (
    <>
      <PageMeta title={`${event.title} | TIP`} description="Fiche événement Traumatec" />
      <AdminBreadcrumb
        pageTitle={event.title}
        crumbs={[{ label: t("nav.events"), to: "/evenements" }]}
      />

      <div className="d-flex flex-wrap align-items-center justify-content-between mb-4" style={{ gap: ".75rem" }}>
        <div className="d-flex align-items-center" style={{ gap: ".75rem" }}>
          <ProjectStatusBadge projectStatus={event.project_status} />
          <span className="text-muted">{formatDateRangeFr(event.start_date, event.end_date)}</span>
        </div>
        <div className="d-flex" style={{ gap: ".5rem" }}>
          <Link to={`/evenements/${event.id}/modifier`} className="btn btn-success">
            {t("events.edit")}
          </Link>
          <div className="btn-group">
            <button type="button" className="btn btn-default dropdown-toggle" onClick={() => setMenuOpen((v) => !v)}>
              {t("common.actions")}
            </button>
            <div className={`dropdown-menu dropdown-menu-right${menuOpen ? " show" : ""}`} onClick={() => setMenuOpen(false)}>
              {canDownloadValidatedPackage && approvedJob ? (
                <button type="button" className="dropdown-item" onClick={() => void handleDownloadJob(approvedJob)}>
                  {t("documents.downloadValidatedPackage")}
                </button>
              ) : null}
              {!packageApproved && (
                <Link to={`/documents/generation?event=${event.id}`} className="dropdown-item">
                  {t("nav.generation")}
                </Link>
              )}
              {event.inferred_package && (
                <Link to={`/documents/templates?type=${event.inferred_package.package_type}`} className="dropdown-item">
                  {t("nav.templates")}
                </Link>
              )}
              {isEventOpen(event.project_status) && (
                <button type="button" className="dropdown-item" onClick={() => void handleClose()}>
                  {t("events.close")}
                </button>
              )}
              {isAdmin && (
                <button type="button" className="dropdown-item text-danger" onClick={() => void handleDelete()}>
                  {t("events.delete")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-3">
        <EventProgressBar event={event} compact onClick={() => setTab("tasks")} override={taskStats ?? undefined} />
      </div>

      <ul className="nav nav-tabs mb-3">
        {(
          [
            ["info", t("events.detail")],
            ["participants", t("nav.participants")],
            ["tasks", taskStats && taskStats.total > 0 ? `Tâches (${taskStats.done}/${taskStats.total})` : "Tâches"],
            ["programme", t("programme.tab")],
            ["stats", t("attendance.statsTab")],
            ["activities", locale === "en" ? "Online activities" : "Activités en ligne"],
            ["badges", t("badges.pageTitle")],
            ["documents", t("nav.documents")],
            ["certificates", t("nav.certificates")],
          ] as const
        ).map(([key, label]) => (
          <li className="nav-item" key={key} data-tour={`event-tab-${key}`}>
            <button type="button" className={`nav-link ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>
              {label}
            </button>
          </li>
        ))}
      </ul>

      {tab === "info" && (
        <EventRegistrationCard
          event={event}
          onUpdated={(updated) => {
            setTaskStats(null);
            void mutateEvent(updated, { revalidate: true });
          }}
        />
      )}

      {tab === "info" && (
        <Card collapsible title={t("events.detail")}>
          <DetailRow label={t("events.project")}>{event.project_number}</DetailRow>
          <DetailRow label={t("events.eventTitle")} multiline>
            {event.title}
          </DetailRow>
          <DetailRow label={t("events.activity")}>{event.event_type ?? "—"}</DetailRow>
          <DetailRow label={t("events.responsible")}>{event.responsible_person ?? "—"}</DetailRow>
          <DetailRow label={t("events.responsibleEmail")}>
            {(event.metadata_json?.responsible_email as string | undefined) ?? "—"}
          </DetailRow>
          <DetailRow label={t("events.responsiblePhone")}>
            {(event.metadata_json?.responsible_phone as string | undefined) ?? "—"}
          </DetailRow>
          <DetailRow label={t("events.theme")}>
            {event.inferred_package?.activity_kind === "faculty"
              ? t("events.facultyNoTheme")
              : themeLabel(event.preparation_theme, t)}
          </DetailRow>
          {event.inferred_package && (
            <DetailRow label={t("events.inferredPackage")}>
              <span className="d-inline-flex flex-wrap align-items-center" style={{ gap: ".5rem" }}>
                <span>
                  {packageTypeLabel(event.inferred_package.package_type, t)}
                  {" ("}
                  {event.inferred_package.package_type}
                  {") · "}
                  {event.inferred_package.activity_label}
                  {" · "}
                  {event.inferred_package.duration_days} {t("documents.days")}
                </span>
                <Badge color={event.inferred_package.classifier === "nvidia" ? "primary" : "light"} size="sm">
                  {event.inferred_package.classifier === "nvidia"
                    ? t("documents.classifierNvidia")
                    : t("documents.classifierRules")}
                </Badge>
              </span>
            </DetailRow>
          )}
          {!event.preparation_theme
            && event.inferred_package?.activity_kind !== "faculty"
            && (event.inferred_package?.package_candidates?.length ?? 0) > 0 && (
            <div className="callout callout-info mt-3">
              <p className="mb-2">{t("events.suggestThemePick")}</p>
              <div className="d-flex flex-wrap" style={{ gap: ".5rem" }}>
                {(event.inferred_package?.package_candidates ?? []).map((candidate: PackageCandidate) => (
                  <button
                    type="button"
                    key={candidate.package_type}
                    className={`btn btn-sm ${candidate.suggested ? "btn-success" : "btn-default"}`}
                    onClick={() => {
                      const override =
                        candidate.package_type === "NONOP_C" ? "NONOP_C" : null;
                      void update(event.id, {
                        preparation_theme: (candidate.preparation_theme as PreparationTheme | null) || null,
                        package_type_override: override,
                      }).then((updated) => {
                        if (updated) void mutateEvent(updated, { revalidate: false });
                      });
                    }}
                  >
                    {packageTypeLabel(candidate.package_type, t)}
                    {candidate.suggested ? ` (${t("events.suggestedPackage")})` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
          <DetailRow label={t("events.location")}>
            {[event.city, event.country].filter(Boolean).join(", ") || "—"}
          </DetailRow>
          <DetailRow label={t("events.region")}>{event.region ?? "—"}</DetailRow>
          <DetailRow label={t("events.dates")}>
            {formatDateRangeFr(event.start_date, event.end_date)}
          </DetailRow>
          <DetailRow label={t("events.createdAt")}>
            {new Date(event.created_at).toLocaleString("fr-FR")}
          </DetailRow>
        </Card>
      )}

      {tab === "participants" && <EventPeoplePanel eventId={event.id} view="participants" />}

      {tab === "activities" && <EventActivitiesPanel eventId={event.id} />}

      {tab === "badges" && <EventPeoplePanel eventId={event.id} view="badges" />}

      {tab === "tasks" && (
        <Card collapsible title="Préparation de l'événement">
          {taskStats && taskStats.total > 0 && (
            <div className="mb-3" style={{ maxWidth: 360 }}>
              <div className="progress" style={{ height: ".5rem" }}>
                <div
                  className="progress-bar"
                  style={{ width: `${Math.round((taskStats.done / taskStats.total) * 100)}%`, background: "var(--tip-card-accent)" }}
                />
              </div>
              <small className="text-muted">
                {taskStats.done} / {taskStats.total} tâche(s) terminée(s)
              </small>
            </div>
          )}
          <EventKanban eventId={event.id} onOpenRegistration={() => setTab("info")} onTasksChange={onTasksChange} onChanged={() => void revalidateTipKeys("events", "event")} />
        </Card>
      )}

      {tab === "stats" && <EventStatsPanel eventId={event.id} />}

      {tab === "programme" && (
        <Card collapsible title={t("programme.title")}>
          <EventProgramme eventId={event.id} startDate={event.start_date} endDate={event.end_date} />
        </Card>
      )}

      {tab === "documents" && (
        <>
        {!historyLoading && generationHistory.length > 0 && (
          <Card collapsible title={t("widgets.timelineGenerationTitle")}>
            <GenerationTimeline jobs={generationHistory} />
          </Card>
        )}
        <Card collapsible title={t("nav.documents")}>
          <GenerationHistoryPanel
            jobs={generationHistory}
            loading={historyLoading}
            eventId={event.id}
            onDownload={(job) => void handleDownloadJob(job)}
          />
        </Card>
        </>
      )}

      {tab === "certificates" && <EventCertificatesPanel eventId={event.id} />}
    </>
  );
}
