import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "../../i18n/useTranslation";

interface CalendarItem {
  start: string;
  end: string;
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Carte verte « Calendrier » : mini-calendrier du mois avec les jours d'événements marqués. */
export default function MiniCalendarCard({ calendar }: { calendar: CalendarItem[] }) {
  const { t, localeTag } = useTranslation();
  const [cursor, setCursor] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [menuOpen, setMenuOpen] = useState(false);

  const eventDays = useMemo(() => {
    const set = new Set<string>();
    for (const ev of calendar) {
      const start = new Date(`${ev.start}T00:00:00`);
      const end = new Date(`${ev.end || ev.start}T00:00:00`);
      for (let d = start, i = 0; d <= end && i < 62; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), i++) {
        set.add(ymd(d));
      }
    }
    return set;
  }, [calendar]);

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(localeTag, { weekday: "narrow" });
    // 2024-01-01 est un lundi
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
  }, [localeTag]);

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const todayKey = ymd(new Date());
  const title = new Intl.DateTimeFormat(localeTag, { month: "long", year: "numeric" }).format(cursor);
  const shift = (delta: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));

  return (
    <div className="card bg-gradient-success">
      <div className="card-header border-0">
        <h3 className="card-title">
          <i className="far fa-calendar-alt mr-1" />
          {t("dashStats.calendar")}
        </h3>
        <div className="card-tools">
          <div className="btn-group">
            <button type="button" className="btn btn-success btn-sm dropdown-toggle" onClick={() => setMenuOpen((v) => !v)}>
              <i className="fas fa-bars" />
            </button>
            <div className={`dropdown-menu dropdown-menu-right${menuOpen ? " show" : ""}`} onClick={() => setMenuOpen(false)}>
              <Link to="/evenements/nouveau" className="dropdown-item">
                {t("dashStats.addEvent")}
              </Link>
              <div className="dropdown-divider" />
              <Link to="/evenements" className="dropdown-item">
                {t("dashStats.viewCalendar")}
              </Link>
            </div>
          </div>
        </div>
      </div>
      <div className="card-body pt-0">
        <div className="d-flex align-items-center justify-content-between mb-2">
          <button type="button" className="btn btn-sm btn-link text-reset" onClick={() => shift(-1)} aria-label="‹">
            <i className="fas fa-chevron-left" />
          </button>
          <strong className="text-capitalize">{title}</strong>
          <button type="button" className="btn btn-sm btn-link text-reset" onClick={() => shift(1)} aria-label="›">
            <i className="fas fa-chevron-right" />
          </button>
        </div>
        <table className="table table-sm table-borderless text-center mb-0" style={{ color: "inherit", tableLayout: "fixed" }}>
          <thead>
            <tr>
              {weekdays.map((w, i) => (
                <th key={i} className="text-uppercase" style={{ fontSize: ".75rem" }}>
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: cells.length / 7 }, (_, row) => (
              <tr key={row}>
                {cells.slice(row * 7, row * 7 + 7).map((day, i) => {
                  if (day === null) return <td key={i} />;
                  const key = ymd(new Date(cursor.getFullYear(), cursor.getMonth(), day));
                  const hasEvent = eventDays.has(key);
                  const isToday = key === todayKey;
                  return (
                    <td key={i} className="p-1">
                      <span
                        className="d-inline-block rounded-circle"
                        style={{
                          width: "1.9rem",
                          lineHeight: "1.9rem",
                          fontWeight: hasEvent || isToday ? 700 : 400,
                          background: hasEvent ? "rgba(255,255,255,.3)" : "transparent",
                          border: isToday ? "2px solid currentColor" : "2px solid transparent",
                        }}
                      >
                        {day}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
