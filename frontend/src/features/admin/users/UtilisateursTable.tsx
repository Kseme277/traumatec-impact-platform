import Switch from "../../../components/form/switch/Switch";
import TableIconButton from "../../../components/common/TableIconButton";
import UserProfileCell from "./UserProfileCell";
import { useTranslation } from "../../../i18n/useTranslation";
import type { Utilisateur } from "../../auth/types";
import { normalizeRoles, roleLabel } from "../../auth/types";

interface UtilisateursTableProps {
  users: Utilisateur[];
  togglingId: number | null;
  deletingId: number | null;
  resendingId: number | null;
  onToggle: (user: Utilisateur) => void;
  onDelete: (user: Utilisateur) => void;
  onResendInvitation: (user: Utilisateur) => void;
}

function isPendingActivation(user: Utilisateur): boolean {
  return !user.activation_date;
}

export default function UtilisateursTable({
  users,
  togglingId,
  deletingId,
  resendingId,
  onToggle,
  onDelete,
  onResendInvitation,
}: UtilisateursTableProps) {
  const { t, localeTag } = useTranslation();

  const headers = [
    t("users.nameCol"),
    t("common.email"),
    t("users.phone"),
    t("users.jobTitle"),
    t("users.organisation"),
    t("common.role"),
    t("users.lastAccess"),
    t("users.loginMethod"),
    t("common.status"),
    t("common.actions"),
  ];

  if (users.length === 0) {
    return <p className="py-4 text-center text-muted">{t("users.empty")}</p>;
  }

  const formatAccess = (iso: string | null | undefined) => {
    if (!iso) return "—";
    return new Date(iso).toLocaleString(localeTag, { dateStyle: "short", timeStyle: "short" });
  };

  return (
    <div className="table-responsive">
      <table className="table table-hover table-striped mb-0">
        <thead className="tip-thead">
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>
                <UserProfileCell user={user} subtitle={user.username ?? undefined} linkTo={`/admin/utilisateurs/${user.id}`} />
              </td>
              <td>
                <span className="d-block text-truncate" style={{ maxWidth: 220 }} title={user.email}>
                  {user.email}
                </span>
              </td>
              <td className="text-muted text-nowrap">{user.phone ?? "—"}</td>
              <td className="text-muted">{user.job_title ?? "—"}</td>
              <td className="text-muted">{user.organisation ?? "—"}</td>
              <td>
                {normalizeRoles(user.roles, user.role).map((role) => (
                  <span key={role} className="badge badge-info mr-1">
                    {roleLabel(role, t)}
                  </span>
                ))}
              </td>
              <td className="text-muted text-nowrap">{formatAccess(user.last_access)}</td>
              <td className="text-nowrap small">
                {user.has_google ? <span className="d-block"><i className="fab fa-google mr-1" />{t("users.methodGoogle")}</span> : null}
                {user.has_password ? <span className="d-block"><i className="fas fa-key mr-1" />{t("users.methodPassword")}</span> : null}
                {!user.has_google && !user.has_password ? "—" : null}
              </td>
              <td>
                <span className={`badge badge-${user.est_actif ? (isPendingActivation(user) ? "warning" : "success") : "secondary"}`}>
                  {user.est_actif
                    ? isPendingActivation(user)
                      ? t("users.invited")
                      : t("common.active")
                    : t("users.disabled")}
                </span>
              </td>
              <td>
                <div className="d-flex align-items-center">
                  {isPendingActivation(user) && (
                    <TableIconButton
                      label={t("users.resendInvitation")}
                      disabled={resendingId === user.id}
                      onClick={() => onResendInvitation(user)}
                    >
                      <i className="fas fa-envelope" aria-hidden />
                    </TableIconButton>
                  )}
                  <TableIconButton label={t("users.viewProfile")} href={`/admin/utilisateurs/${user.id}`}>
                    <i className="fas fa-eye" aria-hidden />
                  </TableIconButton>
                  <TableIconButton
                    label={t("users.deleteUser")}
                    variant="danger"
                    disabled={deletingId === user.id}
                    onClick={() => onDelete(user)}
                  >
                    <i className="fas fa-trash" aria-hidden />
                  </TableIconButton>
                  <span className="ml-2">
                    <Switch
                      checked={user.est_actif}
                      disabled={togglingId === user.id || deletingId === user.id}
                      aria-label={`${user.est_actif ? t("users.deactivate") : t("users.activate")} ${user.email}`}
                      onChange={() => onToggle(user)}
                    />
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
