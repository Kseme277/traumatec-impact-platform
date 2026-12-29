import { useTranslation } from "../../i18n/useTranslation";
import { useParticipantStats } from "./useParticipantStats";

/** Bandeau de 4 tuiles (total, apprenants, enseignants, présence) au-dessus de la liste des participants. */
export default function ParticipantsStatsStrip({ year, country }: { year: string; country: string }) {
  const { t, localeTag } = useTranslation();
  const { stats } = useParticipantStats(year, country);
  const fmt = (n: number) => n.toLocaleString(localeTag);
  const teachers = stats?.by_role.find((r) => r.role === "enseignant")?.count ?? 0;
  const learners = stats ? stats.total - teachers : 0;
  const tiles = [
    { key: "total", label: t("dashStats.stripTotal"), value: stats ? fmt(stats.total) : "—", icon: "fas fa-users", color: "info" },
    { key: "learners", label: t("dashStats.learners"), value: stats ? fmt(learners) : "—", icon: "fas fa-user-graduate", color: "primary" },
    { key: "teachers", label: t("dashStats.teachers"), value: stats ? fmt(teachers) : "—", icon: "fas fa-chalkboard-teacher", color: "purple" },
    {
      key: "rate",
      label: t("dashStats.stripRate"),
      value: stats && stats.attendance.expected > 0 ? `${stats.attendance.rate.toLocaleString(localeTag)} %` : "—",
      icon: "fas fa-user-check",
      color: "success",
    },
  ];
  return (
    <div className="row">
      {tiles.map((tile) => (
        <div key={tile.key} className="col-6 col-lg-3">
          <div className="info-box mb-3">
            <span className={`info-box-icon tip-bg-${tile.color}`}>
              <i className={tile.icon} />
            </span>
            <div className="info-box-content">
              <span className="info-box-text text-uppercase">{tile.label}</span>
              <span className="info-box-number" style={{ fontSize: "1.4rem" }}>
                {tile.value}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
