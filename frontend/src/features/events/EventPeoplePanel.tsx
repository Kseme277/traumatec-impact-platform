import { useMemo, useState } from "react";
import { Link } from "react-router";
import Card from "../../components/adminlte/Card";
import { fetchRoster, type RosterItem } from "../../api/registration";
import { fetchEventCertificates } from "../../api/certificates";
import { useRoleLabel } from "../participants/RoleSelect";
import { useTranslation } from "../../i18n/useTranslation";
import { useTipSWR } from "../../lib/swr";

export type PeopleView = "participants" | "badges";

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
}

/** Liste des personnes d'un événement : onglet Participants (présence, paiement) et onglet Badges (code, envoi). */
export function EventPeoplePanel({ eventId, view }: { eventId: string; view: PeopleView }) {
  const { t, localeTag } = useTranslation();
  const roleLabel = useRoleLabel();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const { data, isLoading } = useTipSWR(["event-roster", eventId] as const, (token) => fetchRoster(token, eventId), {
    refreshInterval: 20000,
  });

  const items = data?.items ?? [];
  const roles = useMemo(() => Array.from(new Set(items.map((i) => i.role))), [items]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!role || i.role === role) &&
        (!needle || `${i.full_name} ${i.institution ?? ""} ${i.badge_code ?? ""} ${i.email ?? ""}`.toLowerCase().includes(needle)),
    );
  }, [items, q, role]);

  const payBadge = (s: string) =>
    s === "paid" ? "badge-success" : s === "pending" ? "badge-warning" : "badge-secondary";
  const daysTotal = data?.days_count ?? 1;

  return (
    <Card collapsible title={view === "badges" ? t("badges.pageTitle") : t("nav.participants")}>
      <div className="d-flex flex-wrap align-items-center mb-3" style={{ gap: ".5rem" }}>
        <input className="form-control" style={{ maxWidth: 340 }} placeholder={t("attendance.peopleSearch")} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="form-control" style={{ maxWidth: 200 }} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">{t("attendance.peopleAll")}</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
        <span className="text-muted small">{t("attendance.peopleCount").replace("{n}", String(filtered.length))}</span>
        <div className="ml-auto d-flex" style={{ gap: ".5rem" }}>
          {view === "participants" ? (
            <>
              <Link to={`/participants?event=${eventId}`} className="btn btn-default btn-sm">
                <i className="fas fa-users mr-1" />
                {t("nav.participants")}
              </Link>
              <Link to={`/evenements/${eventId}/presence`} className="btn btn-tip btn-sm">
                <i className="fas fa-qrcode mr-1" />
                {t("attendance.pageTitle")}
              </Link>
            </>
          ) : (
            <Link to={`/evenements/${eventId}/badges`} className="btn btn-tip btn-sm">
              <i className="fas fa-id-badge mr-1" />
              {t("badges.pageTitle")}
            </Link>
          )}
        </div>
      </div>

      {isLoading && !data ? (
        <p className="text-muted mb-0">{t("common.loading")}</p>
      ) : filtered.length === 0 ? (
        <p className="text-muted mb-0">{t("attendance.statsNoData")}</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover table-sm mb-0">
            <thead>
              <tr>
                <th>{t("attendance.peopleName")}</th>
                <th>{t("pm.colRole")}</th>
                <th>{t("pm.colInstitution")}</th>
                <th>{t("attendance.peopleBadge")}</th>
                {view === "participants" ? (
                  <>
                    <th>{t("attendance.peopleDays")}</th>
                    <th>{t("attendance.peoplePayment")}</th>
                    <th>{t("attendance.peopleCertificate")}</th>
                  </>
                ) : (
                  <>
                    <th>E-mail</th>
                    <th>{t("badges.pageTitle")}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p: RosterItem) => (
                <tr key={p.id}>
                  <td>
                    <div className="d-flex align-items-center" style={{ gap: 8 }}>
                      <span className="tip-avatar-initials">{initials(p.full_name)}</span>
                      <Link to={`/participants/${p.id}`}>{p.full_name}</Link>
                    </div>
                  </td>
                  <td>{roleLabel(p.role)}</td>
                  <td className="text-truncate" style={{ maxWidth: 240 }}>{p.institution ?? "—"}</td>
                  <td>
                    <code>{p.badge_code ?? "—"}</code>
                  </td>
                  {view === "participants" ? (
                    <>
                      <td style={{ minWidth: 130 }}>
                        <div className="progress" style={{ height: 8 }} title={p.last_checkin ? new Date(p.last_checkin).toLocaleString(localeTag) : ""}>
                          <div className="progress-bar bg-success" style={{ width: `${Math.round((100 * p.days_present) / daysTotal)}%` }} />
                        </div>
                        <small className="text-muted">
                          {p.days_present} / {daysTotal}
                        </small>
                      </td>
                      <td>
                        <span className={`badge ${payBadge(p.payment_status)}`}>
                          {t(`pm.payment${p.payment_status.charAt(0).toUpperCase()}${p.payment_status.slice(1)}`)}
                        </span>
                      </td>
                      <td>
                        {p.certificate_code ? (
                          <Link to={`/verify/${p.certificate_code}`} className={`badge ${p.certificate_revoked ? "badge-danger" : "badge-success"}`}>
                            <i className="fas fa-award mr-1" />
                            {p.certificate_revoked ? t("attendance.certRevoked") : t("attendance.certValid")}
                          </Link>
                        ) : (
                          <span className="text-muted small">{t("attendance.peopleNoCertificate")}</span>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="small text-muted">{p.email ?? "—"}</td>
                      <td>
                        {p.badge_sent_at ? (
                          <span className="badge badge-success" title={new Date(p.badge_sent_at).toLocaleString(localeTag)}>
                            <i className="fas fa-paper-plane mr-1" />
                            {t("attendance.peopleBadgeSent")}
                          </span>
                        ) : (
                          <span className="badge badge-secondary">{t("attendance.peopleBadgeNotSent")}</span>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Certificats émis pour l'événement. */
export function EventCertificatesPanel({ eventId }: { eventId: string }) {
  const { t, localeTag } = useTranslation();
  const roleLabel = useRoleLabel();
  const { data, isLoading } = useTipSWR(["event-certificates", eventId] as const, (token) => fetchEventCertificates(token, eventId));
  const items = data?.items ?? [];

  return (
    <Card collapsible title={t("nav.certificates")}>
      <div className="d-flex flex-wrap align-items-center mb-3" style={{ gap: ".5rem" }}>
        <span className="text-muted small">{t("attendance.certTotal").replace("{n}", String(data?.total ?? 0))}</span>
        <Link to={`/certificats?event=${eventId}`} className="btn btn-tip btn-sm ml-auto">
          <i className="fas fa-award mr-1" />
          {t("participants.generateFromEvent")}
        </Link>
      </div>
      {isLoading && !data ? (
        <p className="text-muted mb-0">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <p className="text-muted mb-0">{t("attendance.certNone")}</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover table-sm mb-0">
            <thead>
              <tr>
                <th>{t("attendance.peopleName")}</th>
                <th>{t("pm.colRole")}</th>
                <th>{t("attendance.certCode")}</th>
                <th>{t("attendance.certIssuedAt")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.code}>
                  <td>{c.full_name}</td>
                  <td>{roleLabel(c.role)}</td>
                  <td>
                    <code>{c.code}</code>
                  </td>
                  <td>{new Date(c.issued_at).toLocaleDateString(localeTag)}</td>
                  <td className="text-right">
                    <Link to={`/verify/${c.code}`} className={`badge ${c.revoked ? "badge-danger" : "badge-success"}`}>
                      {c.revoked ? t("attendance.certRevoked") : t("attendance.certValid")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
