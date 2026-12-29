import { useTranslation } from "../../i18n/useTranslation";
import ProjectStatusBadge from "./ProjectStatusBadge";

export default function ProjectStatusLegend() {
  const { t } = useTranslation();

  const items = [
    { status: "Open", desc: t("events.legendOpen") },
    { status: "Closed", desc: t("events.legendClosed") },
    { status: "Cancelled", desc: t("events.legendCancelled") },
  ] as const;

  return (
    <div className="d-flex flex-wrap border bg-light px-3 py-2 mb-3" style={{ gap: ".75rem" }}>
      {items.map((item) => (
        <div key={item.status} className="d-flex align-items-center" style={{ gap: ".5rem" }}>
          <ProjectStatusBadge projectStatus={item.status} />
          <small className="text-muted">{item.desc}</small>
        </div>
      ))}
    </div>
  );
}
