import { useMemo, useState } from "react";
import { Link } from "react-router";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import Card from "../../components/adminlte/Card";
import DataTablePagination from "../../components/common/DataTablePagination";
import PageMeta from "../../components/common/PageMeta";
import TableLoader from "../../components/common/TableLoader";
import UserStatsBar from "../../features/admin/users/UserStatsBar";
import UtilisateursTable from "../../features/admin/users/UtilisateursTable";
import { useAdminUsers } from "../../features/admin/users/useAdminUsers";
import { ALL_ROLES, normalizeRoles, roleLabel, type Utilisateur } from "../../features/auth/types";
import { useTranslation } from "../../i18n/useTranslation";
import { usePagination } from "../../hooks/usePagination";

export default function UtilisateursListPage() {
  const { t } = useTranslation();
  const { users, isLoading, toggleStatus, removeUser, resendInvite } = useAdminUsers();
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter && !normalizeRoles(user.roles, user.role).includes(roleFilter as never)) return false;
      if (!q) return true;
      return [user.email, user.username, user.phone, user.nom, user.prenom]
        .some((v) => typeof v === "string" && v.toLowerCase().includes(q));
    });
  }, [users, search, roleFilter]);

  const {
    paginatedItems,
    page,
    setPage,
    totalPages,
    totalItems,
    rangeStart,
    rangeEnd,
  } = usePagination(filteredUsers, 10, `${filteredUsers.length}|${search}|${roleFilter}`);

  const handleToggle = async (user: Utilisateur) => {
    setTogglingId(user.id);
    await toggleStatus(user);
    setTogglingId(null);
  };

  const handleDelete = async (user: Utilisateur) => {
    setDeletingId(user.id);
    await removeUser(user);
    setDeletingId(null);
  };

  const handleResend = async (user: Utilisateur) => {
    setResendingId(user.id);
    await resendInvite(user);
    setResendingId(null);
  };

  return (
    <>
      <PageMeta
        title={`${t("users.title")} | ${t("common.appName")}`}
        description={t("users.listDesc")}
      />
      <AdminBreadcrumb pageTitle={t("users.title")} crumbs={[{ label: t("nav.admin"), to: "/" }]} />

      <div className="d-flex justify-content-end mb-3">
        <Link to="/admin/utilisateurs/nouveau" className="btn btn-tip">
          <i className="fas fa-plus mr-1" />
          {t("users.invite")}
        </Link>
      </div>

      {!isLoading && <UserStatsBar users={users} />}

      <Card
        title={t("users.list")}
        tools={
          <div className="d-flex align-items-center" style={{ gap: 8 }}>
            <div className="input-group input-group-sm" style={{ width: 240 }}>
              <input
                type="search"
                className="form-control"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("users.searchPlaceholder")}
              />
              <div className="input-group-append">
                <span className="input-group-text"><i className="fas fa-search" /></span>
              </div>
            </div>
            <select
              className="form-control form-control-sm"
              style={{ width: 180 }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label={t("common.role")}
            >
              <option value="">{t("users.allRoles")}</option>
              {ALL_ROLES.map((role) => (
                <option key={role} value={role}>{roleLabel(role, t)}</option>
              ))}
            </select>
          </div>
        }
        noPadding
      >
        {isLoading ? (
          <TableLoader message={t("users.loading")} />
        ) : (
          <>
            <UtilisateursTable
              users={paginatedItems}
              togglingId={togglingId}
              deletingId={deletingId}
              resendingId={resendingId}
              onToggle={(user) => void handleToggle(user)}
              onDelete={(user) => void handleDelete(user)}
              onResendInvitation={(user) => void handleResend(user)}
            />
            <DataTablePagination
              page={page}
              totalPages={totalPages}
              totalItems={totalItems}
              rangeStart={rangeStart}
              rangeEnd={rangeEnd}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>
    </>
  );
}
