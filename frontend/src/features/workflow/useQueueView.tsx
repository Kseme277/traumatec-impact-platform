import { useMemo, useState, type ReactNode } from "react";
import type { WorkflowQueueItem } from "../../api/workflow";
import { useTranslation } from "../../i18n/useTranslation";

type SortKey = "due" | "eventNewest" | "eventOldest" | "name";

const yearOf = (item: WorkflowQueueItem) => (item.event_start_date ? item.event_start_date.slice(0, 4) : "");

/**
 * Tri et filtre d'une file de workflow : par échéance (défaut), par date d'événement (récent/ancien),
 * par nom, et par année d'événement (les événements passés restent accessibles).
 * Retourne la liste à afficher et la barre de contrôles à placer au-dessus du tableau.
 */
export function useQueueView(items: WorkflowQueueItem[]): { view: WorkflowQueueItem[]; controls: ReactNode; resetKey: string } {
  const { t } = useTranslation();
  const [sort, setSort] = useState<SortKey>("due");
  const [year, setYear] = useState("");

  const years = useMemo(
    () => [...new Set(items.map(yearOf).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
    [items],
  );

  const view = useMemo(() => {
    const list = year ? items.filter((i) => yearOf(i) === year) : [...items];
    const date = (i: WorkflowQueueItem) => i.event_start_date ?? "";
    const due = (i: WorkflowQueueItem) => i.phase_due_at ?? "9999";
    switch (sort) {
      case "eventNewest":
        return list.sort((a, b) => date(b).localeCompare(date(a)) || due(a).localeCompare(due(b)));
      case "eventOldest":
        return list.sort((a, b) => date(a).localeCompare(date(b)) || due(a).localeCompare(due(b)));
      case "name":
        return list.sort((a, b) => (a.event_title ?? "").localeCompare(b.event_title ?? ""));
      default:
        return list.sort((a, b) => due(a).localeCompare(due(b)));
    }
  }, [items, sort, year]);

  const controls = (
    <div className="d-flex flex-wrap align-items-center mb-3" style={{ gap: ".5rem" }}>
      <label className="mb-0 small text-muted" htmlFor="queue-sort">
        {t("workflow.sortLabel")}
      </label>
      <select id="queue-sort" className="form-control form-control-sm w-auto" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
        <option value="due">{t("workflow.sortDue")}</option>
        <option value="eventNewest">{t("workflow.sortEventNewest")}</option>
        <option value="eventOldest">{t("workflow.sortEventOldest")}</option>
        <option value="name">{t("workflow.sortName")}</option>
      </select>
      <select className="form-control form-control-sm w-auto" aria-label={t("workflow.allYears")} value={year} onChange={(e) => setYear(e.target.value)}>
        <option value="">{t("workflow.allYears")}</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
      <span className="small text-muted ml-auto">
        {view.length} / {items.length}
      </span>
    </div>
  );

  return { view, controls, resetKey: `${sort}-${year}-${items.length}` };
}
