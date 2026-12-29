import { useMemo } from "react";
import { ALL_ROLES, normalizeRoles, roleLabel, type Utilisateur } from "../../auth/types";
import { useTranslation } from "../../../i18n/useTranslation";

function InfoBox({ icon, label, value, color }: { icon: string; label: string; value: number; color: string }) {
  return (
    <div className="info-box mb-3">
      <span className={`info-box-icon ${color}`}>
        <i className={icon} />
      </span>
      <div className="info-box-content">
        <span className="info-box-text">{label}</span>
        <span className="info-box-number">{value}</span>
      </div>
    </div>
  );
}

export default function UserStatsBar({ users }: { users: Utilisateur[] }) {
  const { t } = useTranslation();
  const stats = useMemo(() => {
    const byRole = new Map<string, number>();
    let active = 0;
    let pending = 0;
    let disabled = 0;
    for (const u of users) {
      if (!u.est_actif) disabled += 1;
      else if (!u.activation_date) pending += 1;
      else active += 1;
      for (const r of normalizeRoles(u.roles, u.role)) byRole.set(r, (byRole.get(r) ?? 0) + 1);
    }
    const max = Math.max(1, ...byRole.values());
    return { active, pending, disabled, byRole, max };
  }, [users]);

  return (
    <div className="row">
      <div className="col-lg-8">
        <div className="row">
          <div className="col-sm-6 col-md-3"><InfoBox color="tip-bg-info" icon="fas fa-users" label={t("users.statsTotal")} value={users.length} /></div>
          <div className="col-sm-6 col-md-3"><InfoBox color="tip-bg-success" icon="fas fa-user-check" label={t("users.statsActive")} value={stats.active} /></div>
          <div className="col-sm-6 col-md-3"><InfoBox color="tip-bg-warning" icon="fas fa-envelope" label={t("users.statsPending")} value={stats.pending} /></div>
          <div className="col-sm-6 col-md-3"><InfoBox color="tip-bg-danger" icon="fas fa-user-slash" label={t("users.statsDisabled")} value={stats.disabled} /></div>
        </div>
      </div>
      <div className="col-lg-4">
        <div className="card mb-3">
          <div className="card-body py-2">
            <div className="small text-muted mb-1">{t("users.statsByRole")}</div>
            {ALL_ROLES.filter((r) => stats.byRole.has(r)).map((r) => {
              const n = stats.byRole.get(r) ?? 0;
              return (
                <div key={r} className="d-flex align-items-center small mb-1">
                  <span className="text-truncate" style={{ width: 130 }} title={roleLabel(r, t)}>{roleLabel(r, t)}</span>
                  <div className="progress flex-grow-1 mx-2" style={{ height: 6 }}>
                    <div className="progress-bar" style={{ width: `${(n / stats.max) * 100}%`, backgroundColor: "var(--tip-card-accent)" }} />
                  </div>
                  <strong>{n}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
