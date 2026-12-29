import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { canOpenInEditor, editorHref } from "./docEditorLinks";
import { useAuth } from "../../context/AuthContext";
import Badge from "../../components/ui/badge/Badge";
import Label from "../../components/form/Label";
import {
  activatePackageBundle,
  bootstrapSystemPackages,
  deletePackageBundle,
  deleteTemplate,
  downloadPackageBundleZip,
  downloadPackageTypeZip,
  downloadTemplate,
  fetchPackageBundles,
  fetchPackageCatalog,
  fetchTemplates,
  replaceTemplateFile,
  uploadPackageZip,
} from "../../api/catalog";
import { ApiError } from "../../api/client";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";
import type { PackageBundle, PackageImportProgress, PackageTemplate } from "./types";
import { templateDisplayName } from "./types";
import PackageImportProgressBar from "./PackageImportProgressBar";
import {
  FALLBACK_PACKAGE_TYPES,
  activityKindsFromCatalog,
  activityTabForKind,
  allPackageTypesFromCatalog,
  canonicalPackageType,
  categoryLabelForKind,
  findPackageType,
  mergePackageCatalog,
  type ActivityKind,
} from "./eventPackageTypes";
import { documentRoleLabel } from "./documentRoleLabel";
import { themeLabel, type PreparationTheme } from "../events/types";
import { confirmAction, showError, showSuccess } from "../../lib/swal";
import { revalidateTipKeys, useTipSWR } from "../../lib/swr";
import TemplateFileFieldsPanel from "./TemplateFileFieldsPanel";
import { templateFileExtension } from "./templateFileExtension";
import TableIconButton from "../../components/common/TableIconButton";
import DocumentFileManagerTable from "./DocumentFileManagerTable";
import { filterTemplatesByPackageDuration } from "./templateDurationFilter";

interface PackageTemplatesManagerProps {
  isAdmin: boolean;
}

export default function PackageTemplatesManager({ isAdmin }: PackageTemplatesManagerProps) {
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backHref = `${location.pathname}${location.search}`;
  const zipInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [activityTab, setActivityTab] = useState<ActivityKind>("cours");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [selectedType, setSelectedType] = useState("OP_C");
  const [openedTemplateId, setOpenedTemplateId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<PackageImportProgress | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importUseAi, setImportUseAi] = useState(false);

  const {
    data: catalogData,
    isLoading: catalogLoading,
    error: catalogError,
    mutate: mutateCatalog,
  } = useTipSWR(["package-catalog"] as const, async (token) => {
    try {
      return await fetchPackageCatalog(token);
    } catch {
      return { categories: [], types: {} };
    }
  });

  const {
    data: bundlesData,
    isLoading: bundlesLoading,
    error: bundlesError,
    mutate: mutateBundles,
  } = useTipSWR(["package-bundles"] as const, (token) => fetchPackageBundles(token));

  const catalog = useMemo(
    () => (catalogData ? mergePackageCatalog(catalogData) : FALLBACK_PACKAGE_TYPES),
    [catalogData],
  );
  const categories = catalogData?.categories ?? [];
  const bundles = bundlesData ?? [];

  const typesInTab = catalog[activityTab] ?? [];
  const activityKinds = useMemo(
    () => (categories.length ? categories.map((item) => item.code) : activityKindsFromCatalog(catalog)),
    [categories, catalog],
  );

  useEffect(() => {
    const rawType = searchParams.get("type") ?? searchParams.get("package_type");
    if (!rawType) return;
    const code = rawType.toUpperCase().replace(/-/g, "_");
    const allTypes = allPackageTypesFromCatalog(catalog);
    const match = allTypes.find((item) => item.code === code);
    if (!match) return;
    setActivityTab(activityTabForKind(match.activity_kind));
    setSelectedType(match.code);
  }, [searchParams, catalog]);

  useEffect(() => {
    if (activityKinds.length && !activityKinds.includes(activityTab)) {
      setActivityTab(activityKinds[0] ?? "cours");
    }
  }, [activityKinds, activityTab]);

  useEffect(() => {
    if (!typesInTab.some((item) => item.code === selectedType)) {
      setSelectedType(typesInTab[0]?.code ?? "OP_C");
    }
  }, [activityTab, typesInTab, selectedType]);

  const closeEditor = useCallback(() => {
    setOpenedTemplateId(null);
  }, []);

  const typeBundles = useMemo(
    () => bundles.filter((b) => canonicalPackageType(b.package_type) === selectedType),
    [bundles, selectedType],
  );
  const activeBundle = typeBundles.find((b) => b.is_active) ?? null;

  const {
    data: templatesData,
    isLoading: templatesLoading,
    error: templatesError,
    mutate: mutateTemplates,
  } = useTipSWR(
    ["package-templates", selectedType, activeBundle?.id ?? null] as const,
    async (token) => {
      try {
        return await fetchTemplates(
          token,
          activeBundle ? { bundleId: activeBundle.id } : { packageType: selectedType },
        );
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          return [];
        }
        throw err;
      }
    },
  );

  const templates = templatesData ?? [];

  useEffect(() => {
    setOpenedTemplateId((prev) => {
      if (prev && templates.some((row) => row.id === prev)) return prev;
      return null;
    });
  }, [templates]);

  const typeInfo = findPackageType(catalog, selectedType);
  const visibleTemplates = useMemo(
    () => filterTemplatesByPackageDuration(templates, typeInfo?.duration_days ?? 3),
    [templates, typeInfo?.duration_days],
  );
  const templateById = useMemo(
    () => new Map(visibleTemplates.map((tmpl) => [tmpl.id, tmpl])),
    [visibleTemplates],
  );
  const fileManagerRows = useMemo(
    () =>
      visibleTemplates.map((tmpl) => ({
        id: tmpl.id,
        name: templateDisplayName(tmpl),
        filePath: tmpl.file_path,
        subtitle: documentRoleLabel(tmpl.document_type, t),
        category: documentRoleLabel(tmpl.document_type, t),
        modifiedAt: tmpl.created_at,
        isActive: tmpl.id === openedTemplateId,
      })),
    [visibleTemplates, openedTemplateId, t],
  );

  const isLoading = (catalogLoading && !catalogData) || (bundlesLoading && !bundlesData);
  const isTemplatesLoading = templatesLoading && !templatesData;
  const loadError = (() => {
    const err = catalogError ?? bundlesError ?? templatesError;
    if (!err) return null;
    if (err instanceof ApiError) return err.message;
    if (err instanceof TypeError) return t("documents.catalogUnavailable");
    if (err instanceof DOMException && err.name === "AbortError") return t("documents.catalogTimeout");
    return t("documents.loadTemplatesFailed");
  })();

  const refreshAll = useCallback(async () => {
    await Promise.all([mutateCatalog(), mutateBundles(), mutateTemplates()]);
  }, [mutateBundles, mutateCatalog, mutateTemplates]);

  const openedTemplate = templates.find((row) => row.id === openedTemplateId) ?? null;
  const isEditorOpen = openedTemplateId !== null;

  const openTemplate = useCallback((template: PackageTemplate) => {
    setOpenedTemplateId(template.id);
  }, []);

  const handleUploadZip = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".zip")) {
      await showError(t("common.error"), t("documents.packageZipOnly"));
      return;
    }
    setIsUploading(true);
    setUploadProgress(null);
    try {
      const token = await getApiToken(getToken);
      const result = await uploadPackageZip(token, file, {
        packageType: selectedType,
        activate: true,
        useAi: importUseAi,
        onProgress: setUploadProgress,
      });
      await showSuccess(t("documents.packageUploadDone"), result.message);
      await revalidateTipKeys("package-bundles", "package-templates");
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.packageUploadFailed"));
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
      if (zipInputRef.current) zipInputRef.current.value = "";
    }
  };

  const handleActivate = async (bundle: PackageBundle) => {
    setBusyId(bundle.id);
    try {
      const token = await getApiToken(getToken);
      await activatePackageBundle(token, bundle.id);
      await showSuccess(t("documents.packageActivated"), bundle.label);
      await revalidateTipKeys("package-bundles", "package-templates");
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.packageActivateFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteBundle = async (bundle: PackageBundle) => {
    const confirmed = await confirmAction({
      title: t("documents.deleteBundleTitle"),
      text: `${bundle.package_type} v${bundle.version}`,
      confirmText: t("common.delete"),
      icon: "warning",
    });
    if (!confirmed.isConfirmed) return;
    setBusyId(bundle.id);
    try {
      const token = await getApiToken(getToken);
      await deletePackageBundle(token, bundle.id);
      await showSuccess(t("documents.bundleDeleted"), bundle.label);
      await revalidateTipKeys("package-bundles", "package-templates");
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.bundleDeleteFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTemplate = async (template: PackageTemplate) => {
    const confirmed = await confirmAction({
      title: t("documents.deleteFileTitle"),
      text: templateDisplayName(template),
      confirmText: t("common.delete"),
      icon: "warning",
    });
    if (!confirmed.isConfirmed) return;
    setBusyId(template.id);
    try {
      const token = await getApiToken(getToken);
      await deleteTemplate(token, template.id);
      await showSuccess(t("documents.fileDeleted"), templateDisplayName(template));
      if (openedTemplateId === template.id) {
        setOpenedTemplateId(null);
      }
      await mutateTemplates();
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.fileDeleteFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleReplaceFile = async (file: File) => {
    if (!openedTemplate) return;
    setBusyId(openedTemplate.id);
    try {
      const result = await replaceTemplateFile(getToken, openedTemplate.id, file);
      await showSuccess(t("documents.templateUpdated"), result.message);
      await mutateTemplates();
      openTemplate(result.template);
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.replaceFailed"));
    } finally {
      setBusyId(null);
    }
  };

  /** Œil : .docx/.doc/.xlsx/.xls -> visionneuse en lecture seule ; .pdf -> nouvel onglet ; autres formats -> téléchargement. */
  const handleViewFile = async (template: PackageTemplate) => {
    if (canOpenInEditor(template.file_path)) {
      navigate(editorHref("template", template.id, { back: backHref, view: true }));
      return;
    }
    if (template.file_path.toLowerCase().endsWith(".pdf")) {
      setBusyId(template.id);
      try {
        const { blob } = await downloadTemplate(getToken, template.id);
        const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        window.open(url, "_blank", "noopener");
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.downloadFailed"));
      } finally {
        setBusyId(null);
      }
      return;
    }
    await handleDownloadFile(template);
  };

  const handleDownloadFile = async (template: PackageTemplate) => {
    setBusyId(template.id);
    try {
      const { blob, filename } = await downloadTemplate(getToken, template.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.downloadFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadBundleZip = async () => {
    setIsDownloadingZip(true);
    try {
      if (activeBundle) {
        await downloadPackageBundleZip(
          getToken,
          activeBundle.id,
          `${activeBundle.package_type}_v${activeBundle.version}.zip`,
        );
      } else {
        await downloadPackageTypeZip(
          getToken,
          selectedType,
          `${selectedType}.zip`,
        );
      }
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("documents.bundleZipFailed"));
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleBootstrap = async () => {
    setIsBootstrapping(true);
    try {
      const token = await getApiToken(getToken);
      const result = await bootstrapSystemPackages(token, true);
      await showSuccess(t("documents.bootstrapDone"), result.message);
      await revalidateTipKeys("package-bundles", "package-templates");
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof DOMException && err.name === "AbortError"
            ? t("documents.bootstrapTimeout")
            : t("documents.bootstrapFailed");
      await showError(t("common.error"), message);
    } finally {
      setIsBootstrapping(false);
    }
  };

  return (
    <div>
      {isAdmin ? (
        <div className="text-right mb-2">
          <Link to="/admin/referentiels/types-paquets" className="btn btn-sm btn-default">
            {t("documents.manageCatalog")}
          </Link>
        </div>
      ) : null}

      <ul className="nav nav-tabs mb-3">
        {activityKinds.map((kind) => (
          <li key={kind} className="nav-item">
            <button
              type="button"
              onClick={() => setActivityTab(kind)}
              className={`nav-link ${activityTab === kind ? "active" : ""}`}
            >
              {categoryLabelForKind(categories, kind, t)}
            </button>
          </li>
        ))}
      </ul>

      <div className="d-flex flex-wrap mb-3" style={{ gap: 8 }}>
        {typesInTab.map((item) => (
          <button
            key={item.code}
            type="button"
            onClick={() => setSelectedType(item.code)}
            className={`btn btn-sm ${selectedType === item.code ? "btn-primary" : "btn-default"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {typeInfo && (
        <div className="card card-outline mb-3">
          <div className="card-body">
            <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
              <h3 className="h5 font-weight-bold mb-0">{typeInfo.title}</h3>
              <Badge color="primary" size="sm">
                {typeInfo.activity_label}
              </Badge>
              <Badge color="light" size="sm">
                {themeLabel(typeInfo.preparation_theme as PreparationTheme)}
              </Badge>
              <Badge color="info" size="sm">
                {typeInfo.duration_days} {typeInfo.duration_days > 1 ? t("documents.days") : t("documents.day")}
              </Badge>
            </div>
            <p className="text-muted mt-2 mb-0">{typeInfo.description}</p>
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap align-items-center mb-4" style={{ gap: 12 }}>
        {isAdmin && (
          <>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              aria-label={t("documents.addPackageVersion")}
              className="d-none"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadZip(file);
              }}
            />
            <button
              type="button"
              className="btn btn-sm btn-success"
              disabled={isUploading}
              onClick={() => zipInputRef.current?.click()}
            >
              <i className="fas fa-upload mr-1" />
              {isUploading ? t("common.importing") : t("documents.addPackageVersion")}
            </button>
          </>
        )}
        <div className="dropdown">
          <button
            type="button"
            className="btn btn-sm btn-default dropdown-toggle"
            aria-haspopup="true"
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen((v) => !v)}
          >
            {t("common.actions")}
          </button>
          <div className={`dropdown-menu ${actionsOpen ? "show" : ""}`}>
            <Link to="/documents/generation" className="dropdown-item" onClick={() => setActionsOpen(false)}>
              {t("documents.goToGeneration")}
            </Link>
            <button
              type="button"
              className="dropdown-item"
              disabled={isLoading}
              onClick={() => {
                setActionsOpen(false);
                void refreshAll();
              }}
            >
              {t("common.refresh")}
            </button>
            {isAdmin && (
              <button
                type="button"
                className="dropdown-item"
                disabled={isBootstrapping}
                onClick={() => {
                  setActionsOpen(false);
                  void handleBootstrap();
                }}
              >
                {isBootstrapping ? t("common.importing") : t("documents.bootstrapPackages")}
              </button>
            )}
            {isAdmin && (
              <>
                <div className="dropdown-divider" />
                <label className="dropdown-item mb-0 d-flex align-items-center" style={{ gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={importUseAi}
                    disabled={isUploading}
                    onChange={(e) => setImportUseAi(e.target.checked)}
                  />
                  <span>{t("documents.importUseAi")}</span>
                </label>
              </>
            )}
          </div>
        </div>
      </div>

      {uploadProgress && <PackageImportProgressBar progress={uploadProgress} />}

      {loadError ? (
        <div className="alert alert-danger" role="alert">
          {loadError}
        </div>
      ) : null}

      {isLoading || isBootstrapping ? (
        <p className="text-muted">{isBootstrapping ? t("documents.bootstrapInProgress") : t("common.loading")}</p>
      ) : (
        <>
          <div className="mb-4">
            <Label>{t("documents.packageVersionsForType")}</Label>
            {typeBundles.length === 0 ? (
              <p className="text-muted mt-2 mb-0">{t("documents.legacyPackageHint")}</p>
            ) : (
              <div className="table-responsive mt-2">
                <table className="table table-hover table-sm table-bordered mb-0">
                  <thead style={{ background: "#6f8fa0", color: "#fff" }}>
                    <tr>
                      <th>{t("common.version")}</th>
                      <th>{t("common.file")}</th>
                      <th>{t("common.date")}</th>
                      <th>{t("common.status")}</th>
                      {isAdmin && <th className="text-right">{t("common.actions")}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {typeBundles.map((bundle) => (
                      <tr key={bundle.id}>
                        <td className="font-weight-bold">v{bundle.version}</td>
                        <td className="text-muted">
                          {bundle.file_count} {t("documents.files")} · {bundle.source_zip_name ?? "—"}
                        </td>
                        <td className="small text-muted">{new Date(bundle.created_at).toLocaleString(localeTag)}</td>
                        <td>
                          <Badge color={bundle.is_active ? "success" : "light"} size="sm">
                            {bundle.is_active ? t("documents.packageActive") : t("documents.packageInactive")}
                          </Badge>
                        </td>
                        {isAdmin && (
                          <td className="text-right">
                            {!bundle.is_active && (
                              <button
                                type="button"
                                className="btn btn-xs btn-success mr-1"
                                disabled={busyId === bundle.id}
                                onClick={() => void handleActivate(bundle)}
                              >
                                {t("documents.activatePackage")}
                              </button>
                            )}
                            {!bundle.is_active && (
                              <button
                                type="button"
                                className="btn btn-xs btn-danger"
                                disabled={busyId === bundle.id}
                                onClick={() => void handleDeleteBundle(bundle)}
                              >
                                {t("common.delete")}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {isTemplatesLoading ? (
            <p className="text-muted">{t("documents.loadingTemplates")}</p>
          ) : visibleTemplates.length === 0 ? (
            <p className="text-muted">{t("documents.noTemplatesAdmin")}</p>
          ) : (
            <div className="row">
              <div className={isEditorOpen ? "col-xl-4 mb-3" : "col-12"}>
                <div style={isEditorOpen ? { maxHeight: 520, overflow: "auto" } : undefined}>
                  <div className="d-flex flex-wrap align-items-center justify-content-between mb-3" style={{ gap: 8 }}>
                    <strong>
                      {activeBundle
                        ? `${t("documents.filesInVersion")} v${activeBundle.version}`
                        : t("documents.filesSystemPackage")}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-default"
                      disabled={isDownloadingZip || visibleTemplates.length === 0}
                      onClick={() => void handleDownloadBundleZip()}
                    >
                      {isDownloadingZip ? t("common.downloading") : t("documents.downloadBundleZip")}
                    </button>
                  </div>
                  <DocumentFileManagerTable
                    rows={fileManagerRows}
                    renderActions={(row) => {
                      const tmpl = templateById.get(row.id);
                      if (!tmpl) return null;
                      return (
                        <>
                          <TableIconButton
                            label={t("documents.openFile")}
                            disabled={busyId === tmpl.id}
                            onClick={() => void handleViewFile(tmpl)}
                          >
                            <i className="fas fa-eye" />
                          </TableIconButton>
                          {canOpenInEditor(tmpl.file_path) ? (
                            <TableIconButton
                              label={t("docEditor.editOnline")}
                              href={editorHref("template", tmpl.id, { back: backHref })}
                            >
                              <i className="fas fa-pencil-alt" />
                            </TableIconButton>
                          ) : null}
                          <TableIconButton
                            label={t("common.download")}
                            disabled={busyId === tmpl.id}
                            onClick={() => void handleDownloadFile(tmpl)}
                          >
                            <i className="fas fa-download" />
                          </TableIconButton>
                          {isAdmin ? (
                            <TableIconButton
                              label={t("common.delete")}
                              variant="danger"
                              disabled={busyId === tmpl.id}
                              onClick={() => void handleDeleteTemplate(tmpl)}
                            >
                              <i className="fas fa-trash" />
                            </TableIconButton>
                          ) : null}
                        </>
                      );
                    }}
                  />
                </div>
              </div>

              {isEditorOpen && openedTemplate ? (
                <div className="col-xl-8">
                  <div className="card card-outline mb-0">
                    <div className="card-header">
                      <div className="d-flex flex-wrap align-items-start justify-content-between" style={{ gap: 12 }}>
                        <div>
                          <h4 className="h6 font-weight-bold mb-1">{openedTemplate.name}</h4>
                          <small className="text-muted">
                            {documentRoleLabel(openedTemplate.document_type, t)} · {templateFileExtension(openedTemplate.file_path)}
                          </small>
                        </div>
                        <button type="button" className="btn btn-sm btn-default" onClick={closeEditor}>
                          {t("documents.closeEditor")}
                        </button>
                      </div>
                      {isAdmin && (
                        <div className="d-flex flex-wrap mt-3" style={{ gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-default"
                            onClick={() => replaceInputRef.current?.click()}
                          >
                            {t("documents.replaceFile")}
                          </button>
                          <input
                            ref={replaceInputRef}
                            type="file"
                            aria-label={t("documents.replaceFile")}
                            className="d-none"
                            accept=".doc,.docx,.odt,.xlsx,.xls,.ods"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleReplaceFile(file);
                              e.target.value = "";
                            }}
                          />
                        </div>
                      )}
                      <p className="small text-muted mt-2 mb-0">{t("documents.editorSaveHint")}</p>
                      <TemplateFileFieldsPanel template={openedTemplate} />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
