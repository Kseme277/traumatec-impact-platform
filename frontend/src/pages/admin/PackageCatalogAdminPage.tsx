import BackLink from "../../components/common/BackLink";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../context/AuthContext";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import Card from "../../components/adminlte/Card";
import PageMeta from "../../components/common/PageMeta";
import SpinnerLoader from "../../components/common/SpinnerLoader";
import { deletePackageActivityCategory, deletePackageTypeDefinition, fetchPackageCatalog } from "../../api/catalog";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";
import { confirmAction, showError, showSuccess } from "../../lib/swal";
import { useTipSWR } from "../../lib/swr";
import { categoryLabelForKind, mergePackageCatalog } from "../../features/documents/eventPackageTypes";
import type { PackageTypeDefinitionRecord } from "../../features/documents/types";

type Tab = "categories" | "types";

const BASE = "/admin/referentiels/types-paquets";

/** Liste seule : catégories et types de paquets (création sur des pages dédiées). */
export default function PackageCatalogAdminPage() {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "types" ? "types" : "categories";
  const setTab = (next: Tab) => setParams(next === "types" ? { tab: "types" } : {}, { replace: true });

  const { data, isLoading, mutate } = useTipSWR(["package-catalog"] as const, async (token) => {
    try {
      return await fetchPackageCatalog(token);
    } catch {
      return { categories: [], types: {} };
    }
  });

  const categories = data?.categories ?? [];
  const catalog = useMemo(() => mergePackageCatalog(data ?? {}), [data]);
  const customTypes = useMemo(
    () => Object.values(catalog).flat().filter((item) => item.is_custom) as PackageTypeDefinitionRecord[],
    [catalog],
  );

  const handleDelete = async (kind: Tab, code: string) => {
    const isCat = kind === "categories";
    const confirmed = await confirmAction({
      title: t(isCat ? "documents.categoryDeleteTitle" : "documents.typeDeleteTitle"),
      text: t(isCat ? "documents.categoryDeleteConfirm" : "documents.typeDeleteConfirm"),
      confirmText: t("common.delete"),
    });
    if (!confirmed.isConfirmed) return;
    try {
      const token = await getApiToken(getToken);
      if (isCat) await deletePackageActivityCategory(token, code);
      else await deletePackageTypeDefinition(token, code);
      await showSuccess(t(isCat ? "documents.categoryDeleted" : "documents.typeDeleted"));
      await mutate();
    } catch (err) {
      await showError(t("common.error"), err instanceof Error ? err.message : t("common.error"));
    }
  };

  const loading = isLoading && !data;
  const addTo = tab === "categories" ? `${BASE}/categories/nouveau` : `${BASE}/types/nouveau`;
  const addLabel = tab === "categories" ? t("documents.categoryAddAction") : t("documents.typeAddAction");

  return (
    <>
      <PageMeta title={t("documents.catalogAdminTitle")} description={t("documents.catalogAdminDesc")} />
      <AdminBreadcrumb
        pageTitle={t("documents.catalogAdminTitle")}
        crumbs={[{ label: t("nav.admin"), to: "/dashboard" }]}
      />

      <ul className="nav nav-tabs mb-3">
        <li className="nav-item">
          <button type="button" className={`nav-link ${tab === "categories" ? "active" : ""}`} onClick={() => setTab("categories")}>
            {t("documents.catalogTabCategories")}
          </button>
        </li>
        <li className="nav-item">
          <button type="button" className={`nav-link ${tab === "types" ? "active" : ""}`} onClick={() => setTab("types")}>
            {t("documents.catalogTabTypes")}
          </button>
        </li>
        <li className="nav-item ml-auto">
          <BackLink to="/documents/templates" className="btn btn-default btn-sm">
            {t("documents.backToTemplates")}
          </BackLink>
        </li>
      </ul>

      {loading ? (
        <SpinnerLoader message={t("common.loading")} />
      ) : (
        <Card
          title={tab === "categories" ? t("documents.categoryListTitle") : t("documents.typeCustomList")}
          tools={
            <Link to={addTo} className="btn btn-sm btn-tip">
              <i className="fas fa-plus mr-1" />
              {addLabel}
            </Link>
          }
          noPadding
        >
          <div className="table-responsive">
            {tab === "categories" ? (
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th>{t("documents.categoryLabel")}</th>
                    <th>{t("documents.categoryCode")}</th>
                    <th />
                    <th className="text-right">{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="text-center text-muted py-3">
                        {t("documents.catalogNoCategories")}
                      </td>
                    </tr>
                  ) : (
                    categories.map((item) => (
                      <tr key={item.code}>
                        <td className="font-weight-bold">{item.label}</td>
                        <td className="text-muted">{item.code}</td>
                        <td>
                          <span className={`badge badge-${item.is_builtin ? "secondary" : "info"}`}>
                            {item.is_builtin ? t("documents.categorySystem") : t("documents.categoryCustomBadge")}
                          </span>
                        </td>
                        <td className="text-right">
                          {!item.is_builtin ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-default text-danger"
                              onClick={() => void handleDelete("categories", item.code)}
                            >
                              <i className="fas fa-trash mr-1" />
                              {t("common.delete")}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th>{t("documents.typeLabel")}</th>
                    <th>{t("documents.typeCode")}</th>
                    <th>{t("documents.typeCategory")}</th>
                    <th>{t("documents.typeColTitle")}</th>
                    <th className="text-right">{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {customTypes.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center text-muted py-3">
                        {t("documents.typeCustomEmpty")}
                      </td>
                    </tr>
                  ) : (
                    customTypes.map((item) => (
                      <tr key={item.code}>
                        <td className="font-weight-bold">{item.label}</td>
                        <td className="text-muted">{item.code}</td>
                        <td>{categoryLabelForKind(categories, item.activity_kind, t)}</td>
                        <td className="text-muted">{item.title}</td>
                        <td className="text-right text-nowrap">
                          <Link to={`${BASE}/types/${encodeURIComponent(item.code)}/modifier`} className="btn btn-sm btn-default mr-1">
                            <i className="fas fa-pen mr-1" />
                            {t("common.edit")}
                          </Link>
                          <button
                            type="button"
                            className="btn btn-sm btn-default text-danger"
                            onClick={() => void handleDelete("types", item.code)}
                          >
                            <i className="fas fa-trash mr-1" />
                            {t("common.delete")}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
