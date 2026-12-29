import PageMeta from "../components/common/PageMeta";
import SpinnerLoader from "../components/common/SpinnerLoader";
import Card from "../components/adminlte/Card";
import UserProfileCell from "../features/admin/users/UserProfileCell";
import { fetchUsersDirectory } from "../api/workflow";
import { useTranslation } from "../i18n/useTranslation";
import { useTipSWR } from "../lib/swr";

export default function UtilisateursReadOnlyPage() {
  const { t } = useTranslation();

  const { data, isLoading } = useTipSWR(
    ["users-directory"] as const,
    (token) => fetchUsersDirectory(token),
  );

  const users = data ?? [];
  const loading = isLoading && !data;

  return (
    <>
      <PageMeta title={t("users.title")} description={t("users.readOnlyDesc")} />
      <Card title={t("users.title")} noPadding>
        <p className="text-muted px-3 pt-3 mb-0">{t("users.readOnlyDesc")}</p>
        {loading ? <SpinnerLoader message={t("common.loading")} /> : null}
        <div className="table-responsive">
          <table className="table table-hover table-striped mb-0">
            <thead className="tip-thead">
              <tr>
                <th style={{ width: "38%" }}>{t("users.profilePhoto")}</th>
                <th style={{ width: "42%" }}>{t("common.email")}</th>
                <th style={{ width: "20%" }}>{t("common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <UserProfileCell user={user} t={t} showPrimaryRole />
                  </td>
                  <td className="text-muted">{user.email}</td>
                  <td>
                    <span className={`badge badge-${user.est_actif ? "success" : "danger"}`}>
                      {user.est_actif ? t("common.active") : t("common.inactive")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
