import type { ReactNode } from "react";

export type TimelineColor = "blue" | "green" | "red" | "yellow" | "gray" | "teal" | "info" | "success" | "danger" | "warning" | "primary" | "secondary";

export interface TimelineItem {
  id: string;
  /** Libellé de date affiché dans l'étiquette (items consécutifs de même date regroupés). */
  date: string;
  time?: string;
  /** Classes FontAwesome, ex. "fas fa-check". */
  icon: string;
  color: TimelineColor;
  title: ReactNode;
  actor?: string | null;
  body?: ReactNode;
}

interface TimelineProps {
  items: TimelineItem[];
  className?: string;
}

/** Widget Timeline AdminLTE (.timeline > .time-label / div > i.fas + .timeline-item). */
export default function Timeline({ items, className = "" }: TimelineProps) {
  const nodes: ReactNode[] = [];
  let lastDate: string | null = null;
  items.forEach((item) => {
    if (item.date !== lastDate) {
      nodes.push(
        <div className="time-label" key={`date-${item.id}`}>
          <span style={{ background: "#487a91", color: "#fff" }}>
            {item.date}
          </span>
        </div>,
      );
      lastDate = item.date;
    }
    nodes.push(
      <div key={item.id}>
        <i className={`${item.icon} bg-${item.color}`} aria-hidden />
        <div className="timeline-item">
          {item.time ? (
            <span className="time">
              <i className="fas fa-clock" aria-hidden /> {item.time}
            </span>
          ) : null}
          <h3 className="timeline-header">
            {item.actor ? <span className="font-weight-bold" style={{ color: "#487a91" }}>{item.actor}</span> : null}
            {item.actor ? " " : null}
            {item.title}
          </h3>
          {item.body ? <div className="timeline-body" style={{ whiteSpace: "pre-wrap" }}>{item.body}</div> : null}
        </div>
      </div>,
    );
  });
  nodes.push(
    <div key="end">
      <i className="fas fa-clock bg-gray" aria-hidden />
    </div>,
  );
  return <div className={`timeline ${className}`.trim()}>{nodes}</div>;
}
