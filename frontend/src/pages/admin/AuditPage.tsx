import { useAuth } from "../../context/AuthContext";
import { useEffect, useState } from "react";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import Card from "../../components/adminlte/Card";
import DataTablePagination from "../../components/common/DataTablePagination";
import PageMeta from "../../components/common/PageMeta";
import Switch from "../../components/form/switch/Switch";
import {
  downloadAuditExport,
  fetchAuditConfig,
  fetchAuditEvents,
  fetchAuditExports,
  runAuditExport,
  updateAuditConfig,
  type AuditExportConfig,
  type AuditExportFile,
} from "../../api/audit";
import { ApiError } from "../../api/client";
import { useTranslation } from "../../i18n/useTranslation";
import { usePagination } from "../../hooks/usePagination";
import { showError, showSuccess } from "../../lib/swal";
import { useTipSWR } from "../../lib/swr";

const EXPORTS_PAGE_SIZE = 5;
const EVENTS_PAGE_SIZE = 15;

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AuditPage() {
  const { getToken } = useAuth();
  const { t, localeTag } = useTranslation();
  const [configDraft, setConfigDraft] = useState<AuditExportConfig | null>(null);
  const [eventsPage, setEventsPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  const {
    data: configData,
    isLoading: configLoading,
    mutate: mutateConfig,
  } = useTipSWR(
    ["audit-config-exports"] as const,
    async (token) => {
      const [cfg, files] = await Promise.all([fetchAuditConfig(token), fetchAuditExports(token)]);
      return { config: cfg, exports: files };
    },
    {
      onError: async (err) => {
        await showError("Audit", err instanceof ApiError ? err.message : "Chargement impossible");
      },
    },
  );

  const {
    data: eventsData,
    isLoading: eventsLoading,
  } = useTipSWR(
    ["audit-events", appliedQuery, eventsPage] as const,
    async (token) =>
      fetchAuditEvents(token, {
        q: appliedQuery || undefined,
        page: eventsPage,
        page_size: EVENTS_PAGE_SIZE,
      }),
    {
      onError: async (err) => {
        await showError(t("audit.eventsTitle"), err instanceof ApiError ? err.message : "Chargement impossible");
      },
    },
  );

  useEffect(() => {
    if (configData?.config) {
      setConfigDraft(configData.config);
    }
  }, [configData?.config]);

  const config = configDraft;
  const exports = configData?.exports ?? [];
  const events = eventsData?.items ?? [];
  const eventsTotal = eventsData?.total ?? 0;
  const isLoading = configLoading && !configData;
  const isEventsLoading = eventsLoading && !eventsData;

  const {
    paginatedItems: paginatedExports,
    page: exportsPage,
    setPage: setExportsPage,
    totalPages: exportsTotalPages,
    totalItems: exportsTotalItems,
    rangeStart: exportsRangeStart,
    rangeEnd: exportsRangeEnd,
  } = usePagination(exports, EXPORTS_PAGE_SIZE, String(exports.length));

  const eventsTotalPages = Math.max(1, Math.ceil(eventsTotal / EVENTS_PAGE_SIZE));
  const eventsRangeStart = eventsTotal === 0 ? 0 : (eventsPage - 1) * EVENTS_PAGE_SIZE + 1;
  const eventsRangeEnd = Math.min(eventsPage * EVENTS_PAGE_SIZE, eventsTotal);

  const handleSearch = () => {
    setEventsPage(1);
    setAppliedQuery(searchQuery.trim());
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setIsSaving(true);
    try {
      const token = await getToken();
      const updated = await updateAuditConfig(token, {
        interval_hours: config.interval_hours,
        enabled: config.enabled,
      });
      setConfigDraft(updated);
      await mutateConfig(
        (prev) => (prev ? { ...prev, config: updated } : { config: updated, exports: [] }),
        { revalidate: false },
      );
      await showSuccess(t("common.save"), "");
    } catch (err) {
      await showError(t("common.save"), err instanceof ApiError ? err.message : "Erreur");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunExport = async () => {
    setIsRunning(true);
    try {
      const token = await getToken();
      await runAuditExport(token);
      await showSuccess(t("audit.runNow"), "");
      await mutateConfig();
    } catch (err) {
      await showError(t("audit.runNow"), err instanceof ApiError ? err.message : "Erreur");
    } finally {
      setIsRunning(false);
    }
  };

  const handleDownload = async (file: AuditExportFile) => {
    try {
      const token = await getToken();
      const filename = file.storage_key.split("/").pop() ?? "audit.jsonl";
      await downloadAuditExport(token, file.id, filename);
    } catch {
      await showError(t("common.download"), "MinIO indisponible ou fichier absent");
    }
  };

  const formatDate = (value: string) => new Date(value).toLocaleString(localeTag);

  return (
    <>
      <PageMeta title={`${t("audit.title")} | TIP`} description={t("audit.desc")} />
      <AdminBreadcrumb
        pageTitle={t("audit.title")}
        crumbs={[{ label: t("nav.admin"), to: "/" }, { label: t("nav.audit") }]}
      />

      <div className="row">
        <div className="col-xl-6">
          <Card title={t("audit.configTitle")}>
            <p className="text-muted small mb-3">{t("audit.configDesc")}</p>
            {isLoading || !config ? (
              <p className="text-muted">{t("common.loading")}</p>
            ) : (
              <div className="form-horizontal">
                <div className="form-group row">
                  <label className="col-sm-3 col-form-label">{t("audit.intervalHours")}</label>
                  <div className="col-sm-9">
                    <input
                      className="form-control"
                      type="number"
                      min="1"
                      max="720"
                      value={String(config.interval_hours)}
                      onChange={(e) => setConfigDraft({ ...config, interval_hours: Number(e.target.value) || 24 })}
                    />
                  </div>
                </div>
                <div className="form-group row">
                  <label className="col-sm-3 col-form-label">{config.enabled ? t("common.enabled") : t("common.disabled")}</label>
                  <div className="col-sm-9 pt-2">
                    <Switch
                      checked={config.enabled}
                      onChange={(checked) => setConfigDraft({ ...config, enabled: checked })}
                      aria-label="Activer exports planifiés"
                    />
                  </div>
                </div>
                <div className="text-right">
                  <button type="button" className="btn btn-default mr-2" disabled={isRunning} onClick={() => void handleRunExport()}>
                    <i className="fas fa-play mr-2" aria-hidden />
                    {isRunning ? t("common.loading") : t("audit.runNow")}
                  </button>
                  <button type="button" className="btn btn-tip" disabled={isSaving} onClick={() => void handleSaveConfig()}>
                    {isSaving ? t("common.loading") : t("common.save")}
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="col-xl-6">
          <Card title={t("audit.exportsTitle")}>
            {isLoading ? (
              <p className="text-muted">{t("common.loading")}</p>
            ) : exports.length === 0 ? (
              <p className="text-muted">{t("audit.noExports")}</p>
            ) : (
              <>
                <ul className="list-group list-group-flush">
                  {paginatedExports.map((file) => (
                    <li key={file.id} className="list-group-item d-flex justify-content-between align-items-center px-0">
                      <div style={{ minWidth: 0 }}>
                        <p className="mb-0 font-weight-bold text-truncate">{file.storage_key.split("/").pop()}</p>
                        <small className="text-muted">
                          {formatDate(file.period_start)} → {formatDate(file.period_end)} · {file.record_count}{" "}
                          {t("audit.records").toLowerCase()} · {formatBytes(file.file_size_bytes)}
                        </small>
                      </div>
                      <button type="button" className="btn btn-sm btn-default ml-2" onClick={() => void handleDownload(file)}>
                        <i className="fas fa-download mr-1" aria-hidden />
                        {t("common.download")}
                      </button>
                    </li>
                  ))}
                </ul>
                <DataTablePagination
                  page={exportsPage}
                  totalPages={exportsTotalPages}
                  totalItems={exportsTotalItems}
                  rangeStart={exportsRangeStart}
                  rangeEnd={exportsRangeEnd}
                  onPageChange={setExportsPage}
                />
              </>
            )}
          </Card>
        </div>
      </div>

      <Card
        title={t("audit.eventsTitle")}
        tools={
          <form
            className="form-inline"
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
          >
            <div className="input-group input-group-sm">
              <input
                className="form-control"
                style={{ width: 240 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("audit.searchPlaceholder")}
              />
              <div className="input-group-append">
                <button className="btn btn-default" type="submit" aria-label={t("common.search")}>
                  <i className="fas fa-search" />
                </button>
              </div>
            </div>
          </form>
        }
        noPadding
      >
        {isEventsLoading ? (
          <p className="text-muted p-3 mb-0">{t("common.loading")}</p>
        ) : events.length === 0 ? (
          <p className="text-muted p-3 mb-0">{t("audit.noEvents")}</p>
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-hover table-striped mb-0">
                <thead className="tip-thead">
                  <tr>
                    <th>{t("audit.created")}</th>
                    <th>{t("audit.actor")}</th>
                    <th>{t("audit.actionLabel")}</th>
                    <th>{t("audit.entityLabel")}</th>
                    <th>{t("audit.details")}</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.id}>
                      <td className="text-nowrap">{formatDate(event.created_at)}</td>
                      <td>
                        <strong>{event.actor_name ?? (event.actor_id ? `#${event.actor_id}` : "—")}</strong>
                        {event.actor_email && <small className="d-block text-muted">{event.actor_email}</small>}
                      </td>
                      <td>
                        {(() => {
                          const key = `audit.actions.${event.action.replace(/\./g, "_")}`;
                          const label = t(key);
                          return label !== key ? label : event.action;
                        })()}
                      </td>
                      <td>
                        {event.entity_type ?? "—"}
                        {event.entity_id ? ` #${event.entity_id}` : ""}
                      </td>
                      <td className="text-muted small text-truncate" style={{ maxWidth: 320 }}>
                        {event.payload ? JSON.stringify(event.payload) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-3 pb-3">
              <DataTablePagination
                page={eventsPage}
                totalPages={eventsTotalPages}
                totalItems={eventsTotal}
                rangeStart={eventsRangeStart}
                rangeEnd={eventsRangeEnd}
                onPageChange={setEventsPage}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
