import { eventTypeCalendarLegend } from "./eventTypeColors";

interface EventTypeCalendarLegendProps {
  className?: string;
}

export default function EventTypeCalendarLegend({ className = "" }: EventTypeCalendarLegendProps) {
  const items = eventTypeCalendarLegend();

  return (
    <div className={`d-flex flex-wrap align-items-center ${className}`} style={{ gap: ".5rem" }}>
      {items.map((item) => (
        <div key={item.type} className="d-flex align-items-center">
          <span className={`event-fc-color fc-bg-${item.tone.toLowerCase()} d-inline-flex align-items-center px-2 py-1`}>
            <span className="fc-daygrid-event-dot" />
            <span className="small">{item.type}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
