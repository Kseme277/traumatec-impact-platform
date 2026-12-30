import { editorHref } from "../features/documents/docEditorLinks";
import { useAuth } from "../context/AuthContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import SmallBox from "../components/adminlte/SmallBox";
import PageMeta from "../components/common/PageMeta";
import Input from "../components/form/input/InputField";
import TextArea from "../components/form/input/TextArea";
import Label from "../components/form/Label";
import Select from "../components/form/Select";
import SearchSelect from "../components/form/SearchSelect";
import Badge from "../components/ui/badge/Badge";
import {
  type CertificateGeneration,
  type CertificateRoleFilter,
  downloadCertificateGeneration,
  downloadParticipantImportTemplate,
  fetchCertificateGenerations,
  fetchCertificateTitleSuggestion,
  fetchParticipantStats,
  generateCertificates,
  importParticipants,
} from "../api/participants";
import CertificateGenerationProgressBar, {
  type CertificateGenerationProgress,
} from "../features/certificates/CertificateGenerationProgressBar";
import { fetchPackageTypes } from "../api/catalog";
import {
  eventMatchesPackageType,
  FALLBACK_PACKAGE_TYPES,
  mergePackageCatalog,
  packageTypeFilterOptions,
  preparationThemeForPackageType,
} from "../features/documents/eventPackageTypes";
import { eventMatchesSearch, formatEventDateRange } from "../features/events/eventDates";
import { isEventOpen } from "../features/events/projectStatus";
import { useSelectableEvents } from "../features/events/useSelectableEvents";
import type { Evenement } from "../features/events/types";
import { ApiError } from "../api/client";
import { getApiToken } from "../lib/apiToken";
import { useTranslation } from "../i18n/useTranslation";
import { showError, showSuccess, showWarning } from "../lib/swal";
import { useTipSWR } from "../lib/swr";

function eventOptionLabel(event: Evenement): string {
  const dates = formatEventDateRange(event);
  const shortTitle = event.title.length > 40 ? `${event.title.slice(0, 40)}…` : event.title;
  return [event.project_number, shortTitle, dates].filter(Boolean).join(" — ");
}

export default function CertificatesPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);

  const urlEventId = searchParams.get("event") ?? "";
  const [selectedEventId, setSelectedEventId] = useState(urlEventId);
  const [pinnedEvent, setPinnedEvent] = useState<Evenement | null>(null);
  const [eventSearchQuery, setEventSearchQuery] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<CertificateGenerationProgress | null>(null);
  const genProgressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [certificateTitle, setCertificateTitle] = useState("");
  const [isTitleLoading, setIsTitleLoading] = useState(false);
  const [roleFilter, setRoleFilter] = useState<CertificateRoleFilter>("all");

  const { data: catalogData } = useTipSWR(["package-catalog"] as const, async (token) => {
    try {
      return await fetchPackageTypes(token);
    } catch {
      return null;
    }
  });
  const packageCatalog = useMemo(
    () => (catalogData ? mergePackageCatalog(catalogData) : FALLBACK_PACKAGE_TYPES),
    [catalogData],
  );

  const preparationThemeFilter = useMemo(
    () => preparationThemeForPackageType(eventTypeFilter, packageCatalog),
    [eventTypeFilter, packageCatalog],
  );

  const { events, total, isLoading: eventsLoading, loadEvent } = useSelectableEvents({
    projectStatus: "Open",
    search: eventSearchQuery,
    preparationTheme: preparationThemeFilter,
    sortBy: "start_date",
    sortDir: "asc",
  });

  useEffect(() => {
    if (!urlEventId) {
      setPinnedEvent(null);
      return;
    }
    setSelectedEventId(urlEventId);
    let cancelled = false;
    void (async () => {
      try {
        const event = await loadEvent(urlEventId);
        if (!cancelled) setPinnedEvent(event);
      } catch {
        if (!cancelled) setPinnedEvent(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [urlEventId, loadEvent]);

  const openEvents = useMemo(
    () =>
      events
        .filter((event) => isEventOpen(event.project_status))
        .sort((a, b) => (a.start_date ?? "").localeCompare(b.start_date ?? "")),
    [events],
  );

  const eventTypeOptions = useMemo(
    () => packageTypeFilterOptions(packageCatalog, t),
    [packageCatalog, t],
  );

  const filteredEvents = useMemo(
    () =>
      openEvents.filter((event) => {
        if (eventTypeFilter && !eventMatchesPackageType(event, eventTypeFilter, packageCatalog)) {
          return false;
        }
        return eventMatchesSearch(event, eventSearchQuery);
      }),
    [eventSearchQuery, eventTypeFilter, openEvents, packageCatalog],
  );

  const selectedEvent = useMemo(() => {
    if (pinnedEvent?.id === selectedEventId) return pinnedEvent;
    return events.find((event) => event.id === selectedEventId) ?? pinnedEvent;
  }, [pinnedEvent, events, selectedEventId]);

  const eventOptions = useMemo(() => {
    const list =
      selectedEvent && !filteredEvents.some((event) => event.id === selectedEvent.id)
        ? [selectedEvent, ...filteredEvents]
        : filteredEvents;
    return list.map((event) => ({
      value: event.id,
      label: eventOptionLabel(event),
    }));
  }, [filteredEvents, selectedEvent]);

  const handleEventChange = (eventId: string) => {
    setSelectedEventId(eventId);
    const fromList = events.find((event) => event.id === eventId) ?? null;
    if (fromList) setPinnedEvent(fromList);
    if (eventId) setSearchParams({ event: eventId });
    else setSearchParams({});
  };

  useEffect(() => {
    setCertificateTitle("");
  }, [selectedEventId]);

  const statsKey = selectedEventId ? (["participant-stats", selectedEventId] as const) : null;
  const generationsKey = selectedEventId
    ? (["certificate-generations", selectedEventId] as const)
    : null;

  const { data: stats, mutate: mutateStats } = useTipSWR(statsKey, (token) =>
    fetchParticipantStats(token, selectedEventId),
  );

  const { data: generationsData, mutate: mutateGenerations } = useTipSWR(generationsKey, (token) =>
    fetchCertificateGenerations(token, selectedEventId),
  );

  const generations = generationsData?.items ?? [];

  const refresh = useCallback(async () => {
    await Promise.all([mutateStats(), mutateGenerations()]);
  }, [mutateGenerations, mutateStats]);

  const loadCertificateTitle = useCallback(
    async (refreshTitle = false) => {
      if (!selectedEventId || !isLoaded || !isSignedIn) return;
      setIsTitleLoading(true);
      try {
        const token = await getApiToken(getToken);
        if (!token) return;
        const suggestion = await fetchCertificateTitleSuggestion(token, selectedEventId, refreshTitle);
        setCertificateTitle(suggestion.title_suggested);
      } catch (err) {
        const fallback =
          stats?.certificate_title_formatted?.trim() ||
          stats?.source_event_title?.trim() ||
          "";
        if (fallback) setCertificateTitle(fallback);
        if (refreshTitle) {
          await showError(
            t("participants.titleFormatError"),
            err instanceof Error ? err.message : "",
          );
        }
      } finally {
        setIsTitleLoading(false);
      }
    },
    [getToken, isLoaded, isSignedIn, selectedEventId, stats, t],
  );

  // Titre : version formatée enregistrée > titre Excel > suggestion du serveur (titre de l'événement).
  useEffect(() => {
    if (!selectedEventId) {
      setCertificateTitle("");
      return;
    }
    const formatted = stats?.certificate_title_formatted?.trim();
    if (formatted) {
      setCertificateTitle(formatted);
      return;
    }
    if (stats?.source_event_title) {
      setCertificateTitle(stats.source_event_title.trim());
      return;
    }
    void loadCertificateTitle(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, stats?.source_event_title, stats?.certificate_title_formatted]);

  const handleImport = async (file: File) => {
    if (!selectedEventId) return;
    setIsImporting(true);
    try {
      const token = await getApiToken(getToken);
      if (!token) {
        throw new ApiError(t("documents.sessionExpired"), 401);
      }
      const result = await importParticipants(token, selectedEventId, file);
      let successDetail = `${result.imported_count} ${t("participants.importedLabel")}`;
      if (result.duplicate_in_file_count > 0) {
        successDetail += `\n${t("participants.duplicatesSkipped").replace("{count}", String(result.duplicate_in_file_count))}`;
      }
      if (result.already_in_event_count > 0) {
        successDetail += `\n${t("participants.alreadyInEventSkipped").replace("{count}", String(result.already_in_event_count))}`;
      }
      if (result.known_from_other_events_count > 0) {
        successDetail += `\n${t("participants.knownFromOtherEvents").replace("{count}", String(result.known_from_other_events_count))}`;
      }
      await showSuccess(t("participants.importSuccess"), successDetail);
      if (result.warnings.length > 0) {
        await showWarning(t("participants.importWarnings"), result.warnings.join("\n"));
      }
      await refresh();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : "";
      await showError(t("participants.importError"), message);
    } finally {
      setIsImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const stopGenProgressTimer = () => {
    if (genProgressTimerRef.current) {
      clearInterval(genProgressTimerRef.current);
      genProgressTimerRef.current = null;
    }
  };

  useEffect(() => () => stopGenProgressTimer(), []);

  const handleGenerate = async () => {
    if (!selectedEventId) return;
    setIsGenerating(true);
    const participantCount = stats?.total ?? 0;
    stopGenProgressTimer();
    setGenProgress({
      phase: "preparing",
      percent: 5,
      message: t("participants.genMsgPreparing"),
      certificateCount: participantCount,
    });

    try {
      let token = await getApiToken(getToken);
      if (!token) {
        throw new ApiError(t("documents.sessionExpired"), 401);
      }
      if (!certificateTitle.trim()) {
        throw new ApiError(t("participants.titleRequired"), 422);
      }

      setGenProgress({
        phase: "generating",
        percent: 12,
        message: t("participants.genMsgGenerating"),
        certificateCount: participantCount,
      });
      let tickPercent = 12;
      genProgressTimerRef.current = setInterval(() => {
        // Progression simulée qui ralentit en approchant de 85 % (jamais de recul, jamais de blocage net).
        tickPercent = tickPercent + (85 - tickPercent) * 0.08;
        setGenProgress((prev) =>
          prev
            ? {
                ...prev,
                phase: "generating",
                percent: Math.max(prev.percent, Math.round(tickPercent)),
                message: t("participants.genMsgGenerating"),
              }
            : null,
        );
      }, 900);

      const result = await generateCertificates(
        token,
        selectedEventId,
        roleFilter,
        certificateTitle,
      );
      stopGenProgressTimer();

      setGenProgress({
        phase: "uploading",
        percent: 90,
        message: t("participants.genMsgUploading"),
        certificateCount: result.certificate_count,
      });

      token = await getApiToken(getToken);
      if (!token) {
        throw new ApiError(t("documents.sessionExpired"), 401);
      }

      setGenProgress({
        phase: "downloading",
        percent: 96,
        message: t("participants.genMsgDownloading"),
        certificateCount: result.certificate_count,
      });
      await downloadCertificateGeneration(token, result.id, result.filename);

      setGenProgress({
        phase: "completed",
        percent: 100,
        message: t("participants.genMsgCompleted"),
        certificateCount: result.certificate_count,
      });

      await showSuccess(
        t("participants.generateSuccess"),
        `${result.certificate_count} ${t("participants.certificatesLabel")}`,
      );
      void refresh();
    } catch (err) {
      stopGenProgressTimer();
      setGenProgress({
        phase: "failed",
        percent: 0,
        message:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : t("participants.generateError"),
        certificateCount: participantCount,
      });
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : t("participants.generateError");
      await showError(t("participants.generateError"), message);
    } finally {
      setIsGenerating(false);
      window.setTimeout(() => {
        setGenProgress((prev) => (prev?.phase === "completed" ? null : prev));
      }, 4000);
    }
  };

  const handleDownloadGeneration = async (generation: CertificateGeneration) => {
    try {
      const token = await getApiToken(getToken);
      if (!token) {
        throw new ApiError(t("documents.sessionExpired"), 401);
      }
      await downloadCertificateGeneration(token, generation.id, generation.filename);
    } catch (err) {
      await showError(t("common.download"), err instanceof Error ? err.message : "");
    }
  };

  return (
    <>
      <PageMeta title={t("participants.pageTitle")} description={t("participants.pageDesc")} />
      <AdminBreadcrumb pageTitle={t("nav.certificates")} crumbs={[]} />

      <Card title={t("participants.selectEventTitle")} className="mb-4">
        <div className="row">
          <div className="col-sm-6 form-group">
            <Label>{t("participants.searchEvent")}</Label>
            <Input
              value={eventSearchQuery}
              onChange={(e) => setEventSearchQuery(e.target.value)}
              placeholder={t("participants.searchEventPlaceholder")}
            />
          </div>
          <div className="col-sm-6 form-group">
            <Label>{t("participants.filterActivity")}</Label>
            <Select
              placeholder={t("participants.allActivities")}
              options={eventTypeOptions}
              value={eventTypeFilter}
              onChange={setEventTypeFilter}
            />
          </div>
        </div>
        <div className="form-group">
          <Label>{t("participants.selectEventLabel")}</Label>
          <SearchSelect
            placeholder={
              eventsLoading
                ? t("events.loadingList")
                : t("participants.selectEventPlaceholder")
            }
            options={eventOptions}
            value={selectedEventId}
            onChange={handleEventChange}
            disabled={eventsLoading}
          />
          <small className="form-text text-muted">
            {eventsLoading
              ? t("events.loadingList")
              : `${filteredEvents.length} / ${total || openEvents.length} ${t("participants.eventsShown")}`}
          </small>
        </div>
        {selectedEvent && (
          <p className="mb-0 mt-3">
            <Link to={`/evenements/${selectedEvent.id}`} className="font-weight-bold">
              {selectedEvent.title}
            </Link>
            <span className="text-muted small">
              {" "}
              · {selectedEvent.project_number} · {formatEventDateRange(selectedEvent)}
            </span>
          </p>
        )}
      </Card>

      {!selectedEventId ? (
        <Card title={t("participants.listTitle")}>
          <p className="text-center text-muted py-4 mb-0">{t("participants.selectEventHint")}</p>
        </Card>
      ) : (
        <>
          <div className="row">
            <div className="col-12 col-sm-6 col-xl-3">
              <SmallBox label={t("participants.metricTotal")} value={(stats?.total ?? 0).toLocaleString()} icon="fas fa-users" color="info" />
            </div>
            <div className="col-12 col-sm-6 col-xl-3">
              <SmallBox label={t("participants.metricParticipants")} value={(stats?.participants ?? 0).toLocaleString()} icon="fas fa-user" color="primary" />
            </div>
            <div className="col-12 col-sm-6 col-xl-3">
              <SmallBox label={t("participants.metricEnseignants")} value={(stats?.enseignants ?? 0).toLocaleString()} icon="fas fa-chalkboard-teacher" color="purple" />
            </div>
            <div className="col-12 col-sm-6 col-xl-3">
              <SmallBox label={t("participants.metricEmails")} value={(stats?.with_email ?? 0).toLocaleString()} icon="fas fa-envelope" color="teal" />
            </div>
          </div>

          <Card title={t("participants.importTitle")} className="mb-4">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="d-none"
              aria-label={t("participants.importButton")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImport(file);
              }}
            />
            <div className="d-flex flex-wrap align-items-center" style={{ gap: ".5rem" }}>
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={isImporting}
                onClick={() => fileRef.current?.click()}
              >
                <i className={`fas ${isImporting ? "fa-spinner fa-spin" : "fa-upload"} mr-1`} />
                {isImporting ? t("participants.importing") : t("participants.importButton")}
              </button>
              <button
                type="button"
                className="btn btn-default btn-sm"
                disabled={isImporting}
                onClick={() =>
                  void (async () => {
                    const token = await getApiToken(getToken);
                    await downloadParticipantImportTemplate(token);
                  })()
                }
              >
                <i className="fas fa-download mr-1" />
                {t("imports.downloadParticipantsTemplate")}
              </button>
              {stats?.last_imported_at && (
                <small className="text-muted">
                  {t("participants.lastImport")} : {new Date(stats.last_imported_at).toLocaleString()}
                </small>
              )}
            </div>
          </Card>

          <Card title={t("participants.generateTitle")} className="mb-4">
            <div className="form-group">
              <Label>{t("participants.certificateTitleLabel")}</Label>
              <TextArea
                rows={3}
                value={certificateTitle}
                onChange={setCertificateTitle}
                placeholder={t("participants.certificateTitlePlaceholder")}
                disabled={isTitleLoading || !selectedEventId}
                hint={
                  stats?.source_event_title
                    ? `${t("participants.sourceEvent")} : ${stats.source_event_title}`
                    : "Titre repris de l'événement — modifiable avant génération."
                }
              />
              <button
                type="button"
                className="btn btn-default btn-sm mt-2"
                disabled={isTitleLoading || !selectedEventId}
                onClick={() => void loadCertificateTitle(true)}
              >
                <i className={`fas ${isTitleLoading ? "fa-spinner fa-spin" : "fa-magic"} mr-1`} />
                {isTitleLoading ? t("participants.titleFormatting") : t("participants.titleFormatAi")}
              </button>
            </div>
            <div className="btn-group mb-3">
              {(["all", "participant", "enseignant"] as CertificateRoleFilter[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`btn btn-sm ${roleFilter === role ? "btn-success" : "btn-default"}`}
                >
                  {t(`participants.roleFilter.${role}`)}
                </button>
              ))}
            </div>
            <div>
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={
                  isGenerating ||
                  (stats?.total ?? 0) === 0 ||
                  !certificateTitle.trim() ||
                  isTitleLoading
                }
                onClick={() => void handleGenerate()}
              >
                <i className={`fas ${isGenerating ? "fa-spinner fa-spin" : "fa-download"} mr-1`} />
                {isGenerating ? t("participants.generating") : t("participants.generateButton")}
              </button>
            </div>
            {genProgress && <CertificateGenerationProgressBar progress={genProgress} />}
          </Card>

          <Card title={t("participants.historyTitle")} noPadding={generations.length > 0} className="mb-4">
            {generations.length === 0 ? (
              <p className="text-muted mb-0">{t("participants.historyEmpty")}</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead>
                    <tr>
                      <th>{t("audit.created")}</th>
                      <th>{t("participants.historyBy")}</th>
                      <th>{t("participants.colRole")}</th>
                      <th>{t("participants.historyCount")}</th>
                      <th>{t("common.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {generations.map((gen) => (
                      <tr key={gen.id}>
                        <td className="text-nowrap text-muted">{new Date(gen.created_at).toLocaleString()}</td>
                        <td>{gen.requested_by_name ?? `#${gen.requested_by_id}`}</td>
                        <td>
                          <Badge size="sm" color="light">
                            {t(`participants.roleFilter.${gen.role_filter as CertificateRoleFilter}`)}
                          </Badge>
                        </td>
                        <td>{gen.certificate_count}</td>
                        <td>
                          <div className="btn-group">
                            <Link
                              to={editorHref("certificate", gen.id, {
                                view: true,
                                back: `${window.location.pathname}${window.location.search}`,
                              })}
                              className="btn btn-default btn-sm"
                            >
                              <i className="fas fa-eye mr-1" />
                              {t("docEditor.preview")}
                            </Link>
                            <Link
                              to={editorHref("certificate", gen.id, {
                                back: `${window.location.pathname}${window.location.search}`,
                              })}
                              className="btn btn-default btn-sm"
                            >
                              <i className="fas fa-pencil-alt mr-1" />
                              {t("docEditor.editOnline")}
                            </Link>
                            <button
                              type="button"
                              className="btn btn-default btn-sm"
                              onClick={() => void handleDownloadGeneration(gen)}
                            >
                              <i className="fas fa-download mr-1" />
                              {t("common.download")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Link to={`/participants?event=${selectedEventId}`} className="btn btn-default mb-3">
            <i className="fas fa-users mr-1" />
            {t("pm.seeParticipants")}
          </Link>
        </>
      )}
    </>
  );
}
