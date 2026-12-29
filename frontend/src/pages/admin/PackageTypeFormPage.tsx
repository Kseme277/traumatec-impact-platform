import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "../../context/AuthContext";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import Card from "../../components/adminlte/Card";
import PageMeta from "../../components/common/PageMeta";
import SpinnerLoader from "../../components/common/SpinnerLoader";
import {
  createPackageTypeDefinition,
  fetchPackageCatalog,
  updatePackageTypeDefinition,
} from "../../api/catalog";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";
import { showError, showSuccess } from "../../lib/swal";
import { useTipSWR } from "../../lib/swr";
import {
  activityKindsFromCatalog,
  categoryLabelForKind,
  mergePackageCatalog,
} from "../../features/documents/eventPackageTypes";
import type { PackageTypeDefinitionRecord } from "../../features/documents/types";

const LIST_PATH = "/admin/referentiels/types-paquets?tab=types";

const THEME_OPTIONS = [
  { value: "operatory", label: "Operatory" },
  { value: "pbo", label: "PBO" },
  { value: "iec", label: "IEC" },
];

/** Création (/types/nouveau) et modification (/types/:code/modifier) d'un type de paquet. */
export default function PackageTypeFormPage() {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const { code: editCode } = useParams<{ code: string }>();
  const isEdit = Boolean(editCode);

  const [activityKind, setActivityKind] = useState("");
  const [typeCode, setTypeCode] = useState("");
  const [label, setLabel] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [theme, setTheme] = useState("operatory");
  const [duration, setDuration] = useState("3");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const { data, isLoading } = useTipSWR(["package-catalog"] as const, async (token) => {
    try {
      return await fetchPackageCatalog(token);
    } catch {
      return { categories: [], types: {} };
    }
  });

  const categories = data?.categories ?? [];
  const catalog = useMemo(() => mergePackageCatalog(data ?? {}), [data]);
  const kinds = useMemo(
    () => (categories.length ? categories.map((c) => c.code) : activityKindsFromCatalog(catalog)),
    [categories, catalog],
  );

  const existing = useMemo(
    () =>
      isEdit
        ? (Object.values(catalog).flat().find((item) => item.code === editCode && item.is_custom) as
            | PackageTypeDefinitionRecord
            | undefined)
        : undefined,
    [catalog, editCode, isEdit],
  );

  useEffect(() => {
    if (hydrated || !data) return;
    if (isEdit) {
      if (!existing) return;
      setActivityKind(existing.activity_kind);
      setTypeCode(existing.code);
      setLabel(existing.label);
      setTitle(existing.title);
      setDescription(existing.description ?? "");
      setTheme(existing.preparation_theme || "operatory");
      setDuration(String(existing.duration_days ?? 3));
    } else {
      setActivityKind(kinds[0] ?? "cours");
    }
    setHydrated(true);
  }, [data, existing, hydrated, isEdit, kinds]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!typeCode.trim() || !label.trim() || !title.trim() || !activityKind) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      const body = {
        label: label.trim(),
        activity_kind: activityKind,
        activity_label: categoryLabelForKind(categories, activityKind, t),
        title: title.trim(),
        description: description.trim() || undefined,
        preparation_theme: theme,
        duration_days: Number(duration) || 3,
      };
      if (isEdit) {
        await updatePackageTypeDefinition(token, typeCode, body);
        await showSuccess(t("documents.typeUpdated"));
      } else {
        await createPackageTypeDefinition(token, { code: typeCode.trim(), ...body });
        await showSuccess(t("documents.typeCreated"));
      }
      navigate(LIST_PATH);
    } catch (err) {
      await showError(
        t("common.error"),
        err instanceof Error ? err.message : isEdit ? t("documents.typeUpdateFailed") : t("documents.typeCreateFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const pageTitle = isEdit ? t("documents.typeEditTitle") : t("documents.typeAddTitle");
  const star = (
    <span className="text-danger ml-1" aria-hidden="true">
      *
    </span>
  );
  const invalid = (v: string) => (submitted && !v.trim() ? " is-invalid" : "");

  return (
    <>
      <PageMeta title={pageTitle} description={pageTitle} />
      <AdminBreadcrumb
        pageTitle={pageTitle}
        crumbs={[
          { label: t("nav.admin"), to: "/dashboard" },
          { label: t("documents.catalogAdminTitle"), to: LIST_PATH },
        ]}
      />
      {isLoading && !data ? (
        <SpinnerLoader message={t("common.loading")} />
      ) : (
        <form onSubmit={submit} noValidate className="form-horizontal">
          <Card
            title={pageTitle}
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
              <label htmlFor="pt-kind" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeCategory")}
                {star}
              </label>
              <div className="col-sm-9">
                <select id="pt-kind" className="form-control" value={activityKind} onChange={(e) => setActivityKind(e.target.value)}>
                  {kinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {categoryLabelForKind(categories, kind, t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-group row">
              <label htmlFor="pt-code" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeCode")}
                {star}
              </label>
              <div className="col-sm-9">
                <input
                  id="pt-code"
                  className={`form-control${invalid(typeCode)}`}
                  value={typeCode}
                  onChange={(e) => setTypeCode(e.target.value)}
                  placeholder="OP_C"
                  readOnly={isEdit}
                />
                {!isEdit ? <small className="form-text text-muted">{t("documents.typeCodeHint")}</small> : null}
              </div>
            </div>
            <div className="form-group row">
              <label htmlFor="pt-label" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeLabel")}
                {star}
              </label>
              <div className="col-sm-9">
                <input id="pt-label" className={`form-control${invalid(label)}`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Op C" />
              </div>
            </div>
            <div className="form-group row">
              <label htmlFor="pt-title" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeTitleField")}
                {star}
              </label>
              <div className="col-sm-9">
                <input
                  id="pt-title"
                  className={`form-control${invalid(title)}`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("documents.typeTitlePlaceholder")}
                />
              </div>
            </div>
            <div className="form-group row">
              <label htmlFor="pt-desc" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeDescription")}
              </label>
              <div className="col-sm-9">
                <input id="pt-desc" className="form-control" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            </div>
            <div className="form-group row">
              <label htmlFor="pt-theme" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeTheme")}
              </label>
              <div className="col-sm-9">
                <select id="pt-theme" className="form-control" value={theme} onChange={(e) => setTheme(e.target.value)}>
                  {THEME_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-group row mb-0">
              <label htmlFor="pt-duration" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("documents.typeDuration")}
              </label>
              <div className="col-sm-9">
                <input id="pt-duration" className="form-control" type="number" min="1" max="30" value={duration} onChange={(e) => setDuration(e.target.value)} />
              </div>
            </div>
          </Card>
        </form>
      )}
    </>
  );
}
