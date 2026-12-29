import { useEffect, useMemo, useState } from "react";
import { predictEvent } from "../../api/analytics";
import { ApiError } from "../../api/client";
import { fetchEvents } from "../../api/events";
import Input from "../../components/form/input/InputField";
import Select from "../../components/form/Select";
import {
  buildSortSelectOptions,
  DEFAULT_EVENT_SORT,
  DEFAULT_EVENT_SORT_DIR,
  parseSortOption,
  sortOptionValue,
  type EventSortField,
} from "../events/eventSort";
import { useTranslation } from "../../i18n/useTranslation";
import { useTipSWR } from "../../lib/swr";

const STORAGE_KEY = "tip.dashboard.eventId";

function riskLevel(score: number): "low" | "medium" | "high" {
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

function GaugeBar({
  label,
  value,
  max,
  unit,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  unit: string;
  tone: "brand" | "warning" | "danger";
}) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const barClass = tone === "danger" ? "bg-danger" : tone === "warning" ? "bg-warning" : "bg-success";

  return (
    <div>
      <div className="d-flex align-items-end justify-content-between mb-2">
        <span className="font-weight-bold text-muted">{label}</span>
        <span className="h4 font-weight-bold mb-0">
          {value}
          {unit}
        </span>
      </div>
      <div className="progress" style={{ height: 10 }}>
        <div className={`progress-bar ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface PredictiveGaugesProps {
  selectedEventId?: string;
  onSelectedEventIdChange?: (id: string) => void;
}

export default function PredictiveGauges({
  selectedEventId: controlledId,
  onSelectedEventIdChange,
}: PredictiveGaugesProps = {}) {
  const { t } = useTranslation();
  const [internalId, setInternalId] = useState<string>(() => localStorage.getItem(STORAGE_KEY) ?? "");
  const selectedId = controlledId !== undefined ? controlledId : internalId;
  const setSelectedId = (id: string) => {
    if (onSelectedEventIdChange) onSelectedEventIdChange(id);
    else setInternalId(id);
  };
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<EventSortField>(DEFAULT_EVENT_SORT);
  const [sortDir, setSortDir] = useState(DEFAULT_EVENT_SORT_DIR);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const {
    data: eventsData,
    isLoading: eventsLoading,
    error: eventsError,
  } = useTipSWR(
    ["analytics-events", sortBy, sortDir, search] as const,
    async (token) =>
      fetchEvents(token, {
        sort_by: sortBy,
        sort_dir: sortDir,
        page: 1,
        page_size: 500,
        ...(search ? { q: search } : {}),
      }),
  );

  const events = eventsData?.items ?? [];
  const isLoadingEvents = eventsLoading && !eventsData;

  useEffect(() => {
    if (!eventsData) return;
    const items = eventsData.items;
    const stored = localStorage.getItem(STORAGE_KEY);
    const pick =
      (stored && items.some((e) => e.id === stored) ? stored : null) ??
      (controlledId && items.some((e) => e.id === controlledId) ? controlledId : null) ??
      (items.length > 0 ? items[0].id : "");
    if (pick) setSelectedId(pick);
  }, [eventsData, controlledId]);

  const {
    data: prediction,
    isLoading: isPredicting,
    error: predictError,
  } = useTipSWR(
    selectedId ? (["analytics-predict", selectedId] as const) : null,
    (token) => predictEvent(token, { event_id: selectedId }),
  );

  useEffect(() => {
    if (!selectedId) return;
    localStorage.setItem(STORAGE_KEY, selectedId);
  }, [selectedId]);

  const sortOptions = useMemo(() => buildSortSelectOptions(t), [t]);

  const filteredEvents = events;

  const eventOptions = useMemo(
    () =>
      filteredEvents.map((event) => ({
        value: event.id,
        label: `${event.title} — ${event.project_number}`,
      })),
    [filteredEvents],
  );

  useEffect(() => {
    if (!selectedId || filteredEvents.some((e) => e.id === selectedId)) return;
    if (filteredEvents.length > 0) setSelectedId(filteredEvents[0].id);
  }, [filteredEvents, selectedId]);

  const riskScore = prediction?.risk_score ?? null;
  const participants = prediction?.predicted_participants ?? null;
  const error = eventsError
    ? t("analytics.loadEventsError")
    : predictError
      ? predictError instanceof ApiError
        ? predictError.message
        : t("analytics.predictError")
      : null;

  const level = riskScore !== null ? riskLevel(riskScore) : null;
  const riskLabel =
    level === "high"
      ? t("analytics.riskHigh")
      : level === "medium"
        ? t("analytics.riskMedium")
        : level === "low"
          ? t("analytics.riskLow")
          : "—";

  return (
    <div className="card card-success" data-tour="dashboard-predictive">
      <div className="card-header">
        <h3 className="card-title">
          <i className="fas fa-chart-line mr-2" />
          {t("analytics.title")}
        </h3>
        {isPredicting && !prediction && (
          <div className="card-tools">
            <i className="fas fa-spinner fa-spin" />
          </div>
        )}
      </div>
      <div className="card-body">
        <p className="text-muted">{t("analytics.subtitle")}</p>

        <div className="row mb-3">
          <div className="col-md-8 mb-2">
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
          <div className="col-md-4 mb-2 d-flex align-items-center">
            <small className="text-muted">
              {filteredEvents.length} {t("analytics.eventsCount")}
            </small>
          </div>
          <div className="col-md-4 mb-2">
            <label className="small font-weight-bold text-muted">{t("analytics.selectEvent")}</label>
            <Select
              options={eventOptions}
              value={selectedId}
              onChange={(value) => setSelectedId(value)}
              placeholder={isLoadingEvents ? t("common.loading") : t("analytics.noEvent")}
            />
          </div>
          <div className="col-md-4 mb-2">
            <label className="small font-weight-bold text-muted">{t("events.sortBy")}</label>
            <Select
              options={sortOptions}
              value={sortOptionValue(sortBy, sortDir)}
              onChange={(value) => {
                const parsed = parseSortOption(value);
                setSortBy(parsed.field);
                setSortDir(parsed.dir);
              }}
            />
          </div>
        </div>

        {error && (
          <p className="text-danger mb-3">
            <i className="fas fa-exclamation-triangle mr-2" />
            {error}
          </p>
        )}

        {riskScore !== null && participants !== null && (
          <div className="row">
            <div className="col-md-6 mb-3">
              <div className="border bg-light p-3 h-100">
                <GaugeBar
                  label={t("analytics.budgetRisk")}
                  value={riskScore}
                  max={100}
                  unit="%"
                  tone={level === "high" ? "danger" : level === "medium" ? "warning" : "brand"}
                />
                <p className="text-muted mt-3 mb-0">
                  {t("analytics.riskLabel")} : <strong className="text-dark">{riskLabel}</strong>
                </p>
              </div>
            </div>
            <div className="col-md-6 mb-3">
              <div className="border bg-light p-3 h-100">
                <GaugeBar
                  label={t("analytics.expectedParticipants")}
                  value={participants}
                  max={Math.max(participants * 1.5, 80)}
                  unit={` ${t("analytics.people")}`}
                  tone="brand"
                />
                <p className="text-muted mt-3 mb-0">{t("analytics.participantsHint")}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
