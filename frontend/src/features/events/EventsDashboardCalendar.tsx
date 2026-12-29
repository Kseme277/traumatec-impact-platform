import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { DatesSetArg, EventClickArg, EventContentArg } from "@fullcalendar/core";
import { useTranslation } from "../../i18n/useTranslation";
import Card from "../../components/adminlte/Card";
import TableLoader from "../../components/common/TableLoader";
import type { DashboardEventStats } from "./types";
import { isEventOpen } from "./projectStatus";
import {
  filterCalendarForYear,
  filterCalendarStartingInRange,
  getCurrentCalendarYear,
  getMonthBounds,
  toCalendarMonthEvent,
} from "./eventDates";
import "./eventsWidgets.css";
import EventTypeCalendarLegend from "./EventTypeCalendarLegend";

interface EventsDashboardCalendarProps {
  calendar: DashboardEventStats["calendar"];
  calendarYear?: number;
  isLoading?: boolean;
}

function resolveVisibleRange(arg: DatesSetArg): { start: string; end: string } {
  return getMonthBounds(arg.view.currentStart);
}

function renderCalendarEventContent(eventInfo: EventContentArg) {
  const tone = String(eventInfo.event.extendedProps.calendar ?? "Primary");
  const colorClass = `fc-bg-${tone.toLowerCase()}`;
  return (
    <div className={`event-fc-color d-flex fc-event-main ${colorClass} rounded-sm`}>
      <div className="fc-daygrid-event-dot" />
      <div className="fc-event-title">{eventInfo.event.title}</div>
    </div>
  );
}

export default function EventsDashboardCalendar({
  calendar,
  calendarYear = getCurrentCalendarYear(),
  isLoading = false,
}: EventsDashboardCalendarProps) {
  const navigate = useNavigate();
  const { t, localeTag } = useTranslation();

  const initialDate =
    calendarYear === getCurrentCalendarYear()
      ? new Date().toISOString().slice(0, 10)
      : `${calendarYear}-01-01`;

  const [visibleRange, setVisibleRange] = useState(() =>
    getMonthBounds(new Date(`${initialDate}T12:00:00`)),
  );

  const openYearEvents = useMemo(
    () =>
      filterCalendarForYear(calendar, calendarYear).filter((item) =>
        isEventOpen(item.project_status),
      ),
    [calendar, calendarYear],
  );

  const periodEvents = useMemo(
    () => filterCalendarStartingInRange(openYearEvents, visibleRange.start, visibleRange.end),
    [openYearEvents, visibleRange],
  );

  const calendarEvents = useMemo(
    () => periodEvents.map(toCalendarMonthEvent),
    [periodEvents],
  );

  const handleDatesSet = (arg: DatesSetArg) => {
    const next = resolveVisibleRange(arg);
    setVisibleRange((prev) =>
      prev.start === next.start && prev.end === next.end ? prev : next,
    );
  };

  const handleEventClick = (info: EventClickArg) => {
    navigate(`/evenements/${info.event.id}`);
  };

  const yearRange = {
    start: `${calendarYear}-01-01`,
    end: `${calendarYear + 1}-01-01`,
  };

  if (isLoading) {
    return (
      <Card title={`${t("events.calendar")} ${calendarYear}`}>
        <TableLoader message={t("events.calendarLoading")} />
      </Card>
    );
  }

  return (
    <Card collapsible title={`${t("events.calendar")} ${calendarYear}`}>
      <EventTypeCalendarLegend className="mb-3" />
      <div className="custom-calendar events-calendar">
        <FullCalendar
          eventContent={renderCalendarEventContent}
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          initialDate={initialDate}
          validRange={yearRange}
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: "",
          }}
          buttonText={{
            today: t("events.calendarToday"),
          }}
          locale={localeTag.startsWith("en") ? "en-gb" : "fr"}
          height="auto"
          datesSet={handleDatesSet}
          events={calendarEvents}
          eventClick={handleEventClick}
          dayMaxEvents={3}
          moreLinkClick="popover"
          displayEventTime={false}
          eventDisplay="block"
        />
      </div>
    </Card>
  );
}
