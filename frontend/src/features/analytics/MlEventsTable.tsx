import { useEffect, useMemo, useState } from "react";
import type { CorrelationPoint } from "../../api/analytics";
import Card from "../../components/adminlte/Card";
import Input from "../../components/form/input/InputField";
import Select from "../../components/form/Select";
import { usePagination } from "../../hooks/usePagination";
import { useTranslation } from "../../i18n/useTranslation";
import { formatChfFull } from "./chartFormat";

type MlSortField =
  | "event_title"
  | "amount_chf"
  | "risk_score"
  | "predicted_participants"
  | "city"
  | "country";

type MlSortDir = "asc" | "desc";

function nextDir(field: MlSortField, currentField: MlSortField, currentDir: MlSortDir): MlSortDir {
  if (field !== currentField) {
    return field === "amount_chf" || field === "risk_score" || field === "predicted_participants" ? "desc" : "asc";
  }
  return currentDir === "asc" ? "desc" : "asc";
}

function SortIcon({ field, sortBy, sortDir }: { field: MlSortField; sortBy: MlSortField; sortDir: MlSortDir }) {
  if (sortBy !== field) return <i className="fas fa-sort ml-1 text-white-50" aria-hidden />;
  return <i className={`fas ${sortDir === "asc" ? "fa-sort-up" : "fa-sort-down"} ml-1`} aria-hidden />;
}

function matchesSearch(item: CorrelationPoint, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    item.event_title,
    item.city,
    item.country,
    item.preparation_theme,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function compareItems(a: CorrelationPoint, b: CorrelationPoint, field: MlSortField, dir: MlSortDir): number {
  const sign = dir === "asc" ? 1 : -1;
  const str = (v: string | null | undefined) => (v ?? "").toLocaleLowerCase();
  const num = (v: number | null | undefined) => v ?? -Infinity;

  switch (field) {
    case "event_title":
      return sign * str(a.event_title).localeCompare(str(b.event_title));
    case "city":
      return sign * str(a.city).localeCompare(str(b.city));
    case "country":
      return sign * str(a.country).localeCompare(str(b.country));
    case "amount_chf":
      return sign * (num(a.amount_chf) - num(b.amount_chf));
    case "risk_score":
      return sign * (num(a.risk_score) - num(b.risk_score));
    case "predicted_participants":
      return sign * (num(a.predicted_participants) - num(b.predicted_participants));
    default:
      return 0;
  }
}

interface MlEventsTableProps {
  items: CorrelationPoint[];
  selectedEventId?: string;
  onSelectEvent: (eventId: string) => void;
}

export default function MlEventsTable({ items, selectedEventId, onSelectEvent }: MlEventsTableProps) {
  const { t, localeTag } = useTranslation();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<MlSortField>("risk_score");
  const [sortDir, setSortDir] = useState<MlSortDir>("desc");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const sortOptions = useMemo(
    () => [
      { value: "risk_score:desc", label: t("analytics.sortRiskDesc") },
      { value: "risk_score:asc", label: t("analytics.sortRiskAsc") },
      { value: "amount_chf:desc", label: t("analytics.sortBudgetDesc") },
      { value: "amount_chf:asc", label: t("analytics.sortBudgetAsc") },
      { value: "predicted_participants:desc", label: t("analytics.sortParticipantsDesc") },
      { value: "predicted_participants:asc", label: t("analytics.sortParticipantsAsc") },
      { value: "event_title:asc", label: t("analytics.sortTitleAsc") },
      { value: "city:asc", label: t("analytics.sortCityAsc") },
    ],
    [t],
  );

  const filtered = useMemo(
    () => items.filter((item) => matchesSearch(item, search)).sort((a, b) => compareItems(a, b, sortBy, sortDir)),
    [items, search, sortBy, sortDir],
  );

  const paginationKey = `${search}|${sortBy}|${sortDir}|${filtered.length}`;
  const { paginatedItems, page, setPage, totalPages, rangeStart, rangeEnd, totalItems } = usePagination(
    filtered,
    10,
    paginationKey,
  );

  const handleSort = (field: MlSortField) => {
    setSortDir((prev) => nextDir(field, sortBy, prev));
    setSortBy(field);
  };

  const columns: { key: MlSortField; label: string }[] = [
    { key: "event_title", label: t("analytics.tableEvent") },
    { key: "amount_chf", label: t("analytics.corrBudgetChf") },
    { key: "risk_score", label: t("analytics.budgetRiskPct") },
    { key: "predicted_participants", label: t("analytics.participantsCount") },
    { key: "city", label: t("analytics.tableCity") },
  ];

  return (
    <Card title={t("analytics.eventsTableTitle")} color="info">
      <p className="text-muted">{t("analytics.eventsTableDesc")}</p>
      <div className="row mb-3">
        <div className="col-lg-4 col-sm-6 mb-2">
          <div className="input-group">
            <div className="input-group-prepend">
              <span className="input-group-text">
                <i className="fas fa-search" />
              </span>
            </div>
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("analytics.eventsSearchPlaceholder")}
            />
          </div>
        </div>
        <div className="col-lg-4 col-sm-6 mb-2">
          <Select
            options={sortOptions}
            value={`${sortBy}:${sortDir}`}
            onChange={(value) => {
              const [field, dir] = value.split(":") as [MlSortField, MlSortDir];
              setSortBy(field);
              setSortDir(dir === "asc" ? "asc" : "desc");
            }}
          />
        </div>
        <div className="col-lg-4 d-flex align-items-center justify-content-lg-end mb-2">
          <small className="text-muted">
            {totalItems} {t("analytics.eventsCount")}
          </small>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-4 text-center text-muted mb-0">{t("analytics.eventsTableEmpty")}</p>
      ) : (
        <>
          <div className="table-responsive">
            <table className="table table-hover table-sm table-bordered mb-0" style={{ minWidth: 700 }}>
              <thead style={{ background: "#6f8fa0", color: "#fff" }}>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key}>
                      <button
                        type="button"
                        onClick={() => handleSort(column.key)}
                        className="btn btn-link p-0 text-white font-weight-bold text-decoration-none"
                      >
                        <span>{column.label}</span>
                        <SortIcon field={column.key} sortBy={sortBy} sortDir={sortDir} />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item) => {
                  const isSelected = item.event_id === selectedEventId;
                  return (
                    <tr
                      key={item.event_id}
                      onClick={() => onSelectEvent(item.event_id)}
                      className={`cursor-pointer ${isSelected ? "table-info" : ""}`}
                    >
                      <td>
                        <span className="d-block text-truncate font-weight-bold" style={{ maxWidth: 220 }} title={item.event_title}>
                          {item.event_title}
                        </span>
                        {item.preparation_theme && <small className="d-block text-muted">{item.preparation_theme}</small>}
                      </td>
                      <td className="text-nowrap">{formatChfFull(item.amount_chf, localeTag)}</td>
                      <td className="text-nowrap">
                        <span
                          className={
                            item.risk_score >= 70
                              ? "font-weight-bold text-danger"
                              : item.risk_score >= 40
                                ? "font-weight-bold text-warning"
                                : ""
                          }
                        >
                          {item.risk_score}%
                        </span>
                      </td>
                      <td className="text-nowrap">{item.predicted_participants}</td>
                      <td className="text-muted">
                        <span className="d-block text-truncate" style={{ maxWidth: 140 }} title={[item.city, item.country].filter(Boolean).join(", ")}>
                          {[item.city, item.country].filter(Boolean).join(", ") || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="d-flex flex-wrap align-items-center justify-content-between mt-3 small text-muted" style={{ gap: 12 }}>
              <span>
                {rangeStart}–{rangeEnd} / {totalItems}
              </span>
              <div className="d-flex align-items-center" style={{ gap: 8 }}>
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="btn btn-sm btn-default">
                  {t("common.previous")}
                </button>
                <span>
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                  className="btn btn-sm btn-default"
                >
                  {t("common.next")}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
