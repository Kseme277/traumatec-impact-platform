import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import Card from "../../components/adminlte/Card";
import PageMeta from "../../components/common/PageMeta";
import { createPackageActivityCategory } from "../../api/catalog";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";
import { showError, showSuccess } from "../../lib/swal";

const LIST_PATH = "/admin/referentiels/types-paquets";

export default function PackageCategoryCreatePage() {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [sort, setSort] = useState("10");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!code.trim() || !label.trim()) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      await createPackageActivityCategory(token, {
        code: code.trim(),
        label: label.trim(),
        sort_order: Number(sort) || 0,
      });
      await showSuccess(t("documents.categoryCreated"));
      navigate(LIST_PATH);
    } catch (err) {
      await showError(t("common.error"), err instanceof Error ? err.message : t("common.error"));
    } finally {
      setSaving(false);
    }
  };

  const star = (
    <span className="text-danger ml-1" aria-hidden="true">
      *
    </span>
  );

  return (
    <>
      <PageMeta title={t("documents.categoryAddTitle")} description={t("documents.categoryAddTitle")} />
      <AdminBreadcrumb
        pageTitle={t("documents.categoryAddTitle")}
        crumbs={[
          { label: t("nav.admin"), to: "/dashboard" },
          { label: t("documents.catalogAdminTitle"), to: LIST_PATH },
        ]}
      />
      <form onSubmit={submit} noValidate className="form-horizontal">
        <Card
          title={t("documents.categoryAddTitle")}
          footer={
            <>
              <button type="button" className="btn btn-default mr-2" onClick={() => navigate(LIST_PATH)} disabled={saving}>
                {t("common.cancel")}
              </button>
              <button type="submit" className="btn btn-tip" disabled={saving}>
                {saving ? t("common.saving") : t("common.save")}
              </button>
            </>
          }
        >
          <div className="form-group row">
            <label htmlFor="pc-code" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
              {t("documents.categoryCode")}
              {star}
            </label>
            <div className="col-sm-9">
              <input
                id="pc-code"
                className={`form-control${submitted && !code.trim() ? " is-invalid" : ""}`}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="atelier"
              />
              <small className="form-text text-muted">{t("documents.categoryCodeHint")}</small>
            </div>
          </div>
          <div className="form-group row">
            <label htmlFor="pc-label" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
              {t("documents.categoryLabel")}
              {star}
            </label>
            <div className="col-sm-9">
              <input
                id="pc-label"
                className={`form-control${submitted && !label.trim() ? " is-invalid" : ""}`}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Atelier"
              />
            </div>
          </div>
          <div className="form-group row mb-0">
            <label htmlFor="pc-sort" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
              {t("documents.categorySort")}
            </label>
            <div className="col-sm-9">
              <input id="pc-sort" className="form-control" type="number" min="0" value={sort} onChange={(e) => setSort(e.target.value)} />
            </div>
          </div>
        </Card>
      </form>
    </>
  );
}
