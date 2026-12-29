import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import PageMeta from "../components/common/PageMeta";
import Input from "../components/form/input/InputField";
import Select from "../components/form/Select";
import EvenementsTable from "../features/events/EvenementsTable";
import EventsDashboardCalendar from "../features/events/EventsDashboardCalendar";
import EventsImportModal from "../features/events/EventsImportModal";
import { useEvents } from "../features/events/useEvents";
import { useModal } from "../hooks/useModal";
import type { EvenementFilters } from "../features/events/types";
import {
  buildSortSelectOptions,
  DEFAULT_EVENT_SORT,
  DEFAULT_EVENT_SORT_DIR,
  nextSortDir,
  parseSortOption,
  sortOptionValue,
  type EventSortField,
} from "../features/events/eventSort";
import { getProjectStatusFilterOptions } from "../features/events/projectStatus";
import { useTipAuth } from "../context/TipAuthContext";
import { useTranslation } from "../i18n/useTranslation";
import DataTablePagination from "../components/common/DataTablePagination";
import TableLoader from "../components/common/TableLoader";
import { showSuccess } from "../lib/swal";

const EVENTS_PAGE_SIZE = 10;
const VIEW_KEY = "tip.events.view";

export default function EvenementsPage() {
  const { t, localeTag } = useTranslation();
  const { isAdmin, scopesEventsToOrganizer } = useTipAuth();
  const [searchParams] = useSearchParams();
  const importModal = useModal();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [projectStatus, setProjectStatus] = useState("");
  const [country, setCountry] = useState("");
  const [sortBy, setSortBy] = useState<EventSortField>(DEFAULT_EVENT_SORT);
  const [sortDir, setSortDir] = useState(DEFAULT_EVENT_SORT_DIR);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"calendar" | "table">(() =>
    typeof window !== "undefined" && window.localStorage.getItem(VIEW_KEY) === "table" ? "table" : "calendar",
  );
  const changeView = (next: "calendar" | "table") => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* stockage indisponible */
    }
  };

  useEffect(() => {
    const statusFromUrl = searchParams.get("status");
    if (statusFromUrl) {
      setProjectStatus(statusFromUrl);
      setView("table");
    }
  }, [searchParams]);

  const statusFilterOptions = useMemo(() => getProjectStatusFilterOptions(t), [t]);
  const sortOptions = useMemo(() => buildSortSelectOptions(t), [t]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, projectStatus, country, sortBy, sortDir]);

  const filters: EvenementFilters = useMemo(
    () => ({
      q: search || undefined,
      project_status: projectStatus || undefined,
      country: country.trim() || undefined,
      sort_by: sortBy,
      sort_dir: sortDir,
      page,
      page_size: EVENTS_PAGE_SIZE,
    }),
    [search, projectStatus, country, sortBy, sortDir, page],
  );

  const {
    events,
    total,
    stats,
    isLoading,
    isStatsLoading,
    isSubmitting,
    importProgress,
    close,
    remove,
    importExcel,
  } = useEvents({ filters, withStats: true });

  const handleSort = useCallback((field: EventSortField) => {
    setSortDir((prevDir) => nextSortDir(sortBy, field, prevDir));
    setSortBy(field);
  }, [sortBy]);

  const handleSortSelect = useCallback((value: string) => {
    const parsed = parseSortOption(value);
    setSortBy(parsed.field);
    setSortDir(parsed.dir);
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / EVENTS_PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (page - 1) * EVENTS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * EVENTS_PAGE_SIZE, total);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleImport = async (file: File) => {
    const result = await importExcel(file);
    importModal.closeModal();
    if (result) {
      await showSuccess(
        t("events.importDone"),
        `${result.imported_count.toLocaleString(localeTag)} ${t("events.importDoneDesc")}`,
      );
    }
  };

  const handleClose = async (event: Parameters<typeof close>[0]) => {
    await close(event);
  };

  const handleDelete = async (event: Parameters<typeof remove>[0]) => {
    await remove(event);
  };

  return (
    <>
      <PageMeta
        title={`${t("events.title")} | ${t("common.appName")}`}
        description={t("events.listDesc")}
      />
      <AdminBreadcrumb pageTitle={t("events.title")} crumbs={[{ label: t("nav.home"), to: "/" }]} />

      <div className="d-flex flex-wrap align-items-center justify-content-between mb-4" style={{ gap: ".75rem" }}>
        <div className="d-flex flex-wrap" style={{ gap: ".5rem" }}>
          {!scopesEventsToOrganizer && (
            <Link to="/evenements/nouveau" className="btn btn-success">
              {t("events.addEvent")}
            </Link>
          )}
          {isAdmin && (
            <button type="button" className="btn btn-default" onClick={importModal.openModal}>
              <i className="fas fa-file-import mr-1" />
              {t("events.importExcel")}
            </button>
          )}
        </div>
        <div className="btn-group" role="group">
          <button
            type="button"
            className={`btn ${view === "calendar" ? "btn-secondary" : "btn-default"}`}
            onClick={() => changeView("calendar")}
          >
            <i className="far fa-calendar-alt mr-1" />
            {t("events.viewCalendar")}
          </button>
          <button
            type="button"
            className={`btn ${view === "table" ? "btn-secondary" : "btn-default"}`}
            onClick={() => changeView("table")}
          >
            <i className="fas fa-list mr-1" />
            {t("events.viewTable")}
          </button>
        </div>
      </div>

      {view === "calendar" ? (
        <EventsDashboardCalendar
          calendar={stats?.calendar ?? []}
          calendarYear={stats?.calendar_year}
          isLoading={isStatsLoading}
        />
      ) : (
        <Card collapsible title={t("nav.allEvents")}>
          <div className="row mb-3">
            <div className="col-md-5 mb-2">
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t("events.searchPlaceholder")}
              />
            </div>
            <div className="col-md-2 mb-2">
              <Input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder={t("events.filterCountry")}
              />
            </div>
            <div className="col-md-2 mb-2">
              <Select options={statusFilterOptions} value={projectStatus} onChange={setProjectStatus} />
            </div>
            <div className="col-md-3 mb-2">
              <Select
                options={sortOptions}
                value={sortOptionValue(sortBy, sortDir)}
                onChange={handleSortSelect}
              />
            </div>
          </div>

          {isLoading ? (
            <TableLoader message={t("events.loadingList")} />
          ) : (
            <>
              <p className="mb-2 small text-muted">
                {total} {t("events.resultsCount")}
              </p>
              <EvenementsTable
                events={events}
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
                onClose={handleClose}
                onDelete={handleDelete}
                showAdminActions={isAdmin}
                onImportClick={importModal.openModal}
                showCreateAction={!scopesEventsToOrganizer}
              />
              <DataTablePagination
                page={page}
                totalPages={totalPages}
                totalItems={total}
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                onPageChange={setPage}
              />
            </>
          )}
        </Card>
      )}

      {isAdmin && (
        <EventsImportModal
          isOpen={importModal.isOpen}
          onClose={importModal.closeModal}
          isSubmitting={isSubmitting}
          importProgress={importProgress}
          onImport={handleImport}
        />
      )}
    </>
  );
}
