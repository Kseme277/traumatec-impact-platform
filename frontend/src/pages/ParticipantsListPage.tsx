import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import DataTablePagination from "../components/common/DataTablePagination";
import PageMeta from "../components/common/PageMeta";
import Card from "../components/adminlte/Card";
import { Modal } from "../components/ui/modal";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { useTipSWR } from "../lib/swr";
import { searchParticipants } from "../api/participants";
import { exportEventParticipants } from "../api/registration";
import { useSelectableEvents } from "../features/events/useSelectableEvents";
import { formatEventDateRange } from "../features/events/eventDates";
import ParticipantsStatsStrip from "../features/dashboard/ParticipantsStatsStrip";
import ImportParticipantsModal from "../features/participants/ImportParticipantsModal";
import ParticipantAvatar from "../features/participants/ParticipantAvatar";
import { PaymentBadge, RoleBadge } from "../features/participants/participantBadges";
import { BadgeSentIcon, BadgeWordMenu, useBadgeActions } from "../features/participants/BadgeActions";
import { useTranslation } from "../i18n/useTranslation";
import { showError } from "../lib/swal";

const PAGE_SIZE = 25;

export default function ParticipantsListPage() {
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [eventId, setEventId] = useState(searchParams.get("event") ?? "");
  const [country, setCountry] = useState("");
  const [year, setYear] = useState("");
  const [payment, setPayment] = useState("");
  const [page, setPage] = useState(1);
  const [targetOpen, setTargetOpen] = useState(false);
  const [targetEvent, setTargetEvent] = useState("");
  const [importEvent, setImportEvent] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(qInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [qInput]);

  const { events } = useSelectableEvents({ sortBy: "start_date", sortDir: "desc" });
  const countries = useMemo(
    () => [...new Set(events.map((e) => e.country).filter((c): c is string => Boolean(c)))].sort((a, b) => a.localeCompare(b)),
    [events],
  );
  const years = useMemo(
    () =>
      [...new Set(events.map((e) => e.start_date?.slice(0, 4)).filter((y): y is string => Boolean(y)))].sort((a, b) =>
        b.localeCompare(a),
      ),
    [events],
  );

  const { data, isLoading, error, mutate } = useTipSWR(
    ["participants-search", q, role, eventId, country, year, payment, page] as const,
    (token) =>
      searchParticipants(token, { q, role, event_id: eventId, country, year, payment_status: payment, page, page_size: PAGE_SIZE }),
  );

  useEffect(() => {
    if (error) void showError(t("pm.loadError"), error.message);
  }, [error, t]);

  const { busy: wordBusy, sending, downloadWord, sendBadges } = useBadgeActions(eventId, () => void mutate());
  const toggleChecked = (pid: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  const selectedIds = [...checked];

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    setChecked(new Set());
    setPage(1);
  };

  const doExport = async () => {
    try {
      const token = await getApiToken(getToken);
      await exportEventParticipants(token, eventId, "csv");
    } catch (err) {
      await showError(t("registration.exportError"), err instanceof Error ? err.message : "");
    }
  };

  const [actionsOpen, setActionsOpen] = useState(false);

  const eventLabel = (e: (typeof events)[number]) => [e.project_number, e.title].filter(Boolean).join(" — ");

  return (
    <>
      <PageMeta title={t("pm.listTitle")} description={t("pm.listTitle")} />
      <AdminBreadcrumb pageTitle={t("pm.listTitle")} crumbs={[]} />

      <div className="d-flex justify-content-end mb-4" style={{ gap: ".5rem" }}>
        <Link to="/participants/nouveau" className="btn btn-tip">
          <i className="fas fa-user-plus mr-1" />
          {t("registration.addParticipant")}
        </Link>
        {eventId ? (
          <>
            <BadgeWordMenu
              busy={wordBusy}
              onPick={(layout, size) => void downloadWord(layout, size, selectedIds.length ? selectedIds : undefined)}
            />
            <button type="button" className="btn btn-default" disabled={sending} onClick={() => void sendBadges(selectedIds.length ? selectedIds : undefined)}>
              <i className={`fas ${sending ? "fa-spinner fa-spin" : "fa-paper-plane"} mr-1`} />
              {selectedIds.length ? t("badges.sendSelected").replace("{n}", String(selectedIds.length)) : t("badges.sendAll")}
            </button>
          </>
        ) : null}
        <div className="btn-group">
          <button type="button" className="btn btn-default dropdown-toggle" onClick={() => setActionsOpen((v) => !v)}>
            {t("common.actions")}
          </button>
          <div className={`dropdown-menu dropdown-menu-right${actionsOpen ? " show" : ""}`} onClick={() => setActionsOpen(false)}>
            <button
              type="button"
              className="dropdown-item"
              onClick={() => {
                setTargetEvent(eventId);
                if (eventId) setImportEvent(eventId);
                else setTargetOpen(true);
              }}
            >
              <i className="fas fa-file-import mr-2" />
              {t("registration.importButton")}
            </button>
            <button
              type="button"
              className="dropdown-item"
              disabled={!eventId}
              title={eventId ? undefined : t("pm.exportNeedsEvent")}
              onClick={() => void doExport()}
            >
              <i className="fas fa-file-export mr-2" />
              {t("registration.export")}
            </button>
          </div>
        </div>
      </div>

      <ParticipantsStatsStrip year={year} country={country} />

      <Card>
        <div className="form-row mb-3">
          <div className="col-md-6 col-lg-4 mb-2">
            <input
              type="search"
              className="form-control"
              placeholder={t("pm.searchPlaceholder")}
              aria-label={t("pm.searchPlaceholder")}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
          <div className="col-md-4 mb-2">
            <select className="form-control" aria-label={t("pm.event")} value={eventId} onChange={filter(setEventId)}>
              <option value="">{t("pm.allEvents")}</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {eventLabel(e)}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-4 mb-2">
            <select className="form-control" aria-label={t("pm.colRole")} value={role} onChange={filter(setRole)}>
              <option value="">{t("pm.allRoles")}</option>
              <option value="participant">{t("registration.roleApprenant")}</option>
              <option value="enseignant">{t("registration.roleEnseignant")}</option>
              <option value="responsable">{t("registration.roleResponsable")}</option>
            </select>
          </div>
          <div className="col-md-4 mb-2">
            <select className="form-control" aria-label={t("events.country")} value={country} onChange={filter(setCountry)}>
              <option value="">{t("pm.allCountries")}</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-4 mb-2">
            <select className="form-control" aria-label={t("events.dates")} value={year} onChange={filter(setYear)}>
              <option value="">{t("pm.allYears")}</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-4 mb-2">
            <select className="form-control" aria-label={t("pm.colPayment")} value={payment} onChange={filter(setPayment)}>
              <option value="">{t("pm.allPayments")}</option>
              <option value="not_required">{t("pm.paymentNot_required")}</option>
              <option value="pending">{t("pm.paymentPending")}</option>
              <option value="paid">{t("pm.paymentPaid")}</option>
            </select>
          </div>
        </div>

        {isLoading && !data ? (
          <div className="py-4 text-muted">
            <i className="fas fa-spinner fa-spin mr-2" />
            {t("common.loading")}
          </div>
        ) : total === 0 ? (
          <p className="text-center text-muted py-4 mb-0">{t("pm.empty")}</p>
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-hover">
                <thead>
                  <tr>
                    {eventId ? (
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          aria-label="select all"
                          checked={items.length > 0 && items.every((p) => checked.has(p.id))}
                          onChange={(e) => setChecked(e.target.checked ? new Set(items.map((p) => p.id)) : new Set())}
                        />
                      </th>
                    ) : null}
                    <th>{t("pm.colName")}</th>
                    <th>{t("pm.colContact")}</th>
                    <th>{t("pm.colInstitution")}</th>
                    <th>{t("pm.colEvent")}</th>
                    <th>{t("pm.colRole")}</th>
                    <th>{t("pm.colPayment")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => (
                    <tr key={p.id} style={{ cursor: "pointer" }} onClick={() => navigate(`/participants/${p.id}`)}>
                      {eventId ? (
                        <td onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={p.full_name} checked={checked.has(p.id)} onChange={() => toggleChecked(p.id)} />
                        </td>
                      ) : null}
                      <td className="font-weight-bold">
                        <div className="d-flex align-items-center" style={{ gap: 12 }}>
                          <ParticipantAvatar participantId={p.id} name={p.full_name} hasPhoto={Boolean(p.has_photo)} size={36} />
                          <div>
                            <Link to={`/participants/${p.id}`} onClick={(e) => e.stopPropagation()}>
                              {p.full_name}
                            </Link>
                            {p.profession ? <div className="small text-muted font-weight-normal">{p.profession}</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="text-muted">
                        {p.email ?? ""}
                        {p.email && p.phone ? <br /> : null}
                        {p.phone ?? ""}
                        {!p.email && !p.phone ? "—" : null}
                        {p.email ? (
                          <span className="ml-2">
                            <BadgeSentIcon sentAt={p.badge_sent_at} localeTag={localeTag} />
                          </span>
                        ) : null}
                      </td>
                      <td className="text-muted">{p.institution ?? "—"}</td>
                      <td>
                        {p.event_title}
                        <div className="small text-muted">
                          {[formatEventDateRange({ start_date: p.event_start_date, end_date: p.event_end_date }), p.event_country]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={p.role} />
                      </td>
                      <td>
                        <PaymentBadge status={p.payment_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataTablePagination
              page={page}
              totalPages={totalPages}
              totalItems={total}
              rangeStart={(page - 1) * PAGE_SIZE + 1}
              rangeEnd={Math.min(page * PAGE_SIZE, total)}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      <Modal isOpen={targetOpen} onClose={() => setTargetOpen(false)}>
        <div className="modal-header">
          <h5 className="modal-title">{t("pm.importTargetTitle")}</h5>
        </div>
        <div className="modal-body">
          <select className="form-control" aria-label={t("pm.event")} value={targetEvent} onChange={(e) => setTargetEvent(e.target.value)}>
            <option value="">{t("pm.selectEvent")}</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {eventLabel(e)}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-default" onClick={() => setTargetOpen(false)}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn btn-tip"
            disabled={!targetEvent}
            onClick={() => {
              setTargetOpen(false);
              setImportEvent(targetEvent);
            }}
          >
            {t("pm.importTargetContinue")}
          </button>
        </div>
      </Modal>

      {importEvent ? (
        <ImportParticipantsModal
          eventId={importEvent}
          isOpen
          onClose={() => setImportEvent(null)}
          onImported={() => void mutate()}
        />
      ) : null}
    </>
  );
}
