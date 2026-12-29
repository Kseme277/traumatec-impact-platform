import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import SpinnerLoader from "../components/common/SpinnerLoader";
import FileReviewSidePanel from "../features/workflow/FileReviewSidePanel";
import OnlyOfficeEditor, { type OnlyOfficeEditorHandle } from "../features/documents/OnlyOfficeEditor";
import { fetchCertificateMembers, fetchEditorConfig, forceSavePackageFile, isEditLockedError, type EditorKind, type EditorTarget, type OnlyOfficeConfig } from "../api/onlyoffice";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { confirmAction, showError, showSuccess } from "../lib/swal";
import { useTranslation } from "../i18n/useTranslation";

const KINDS: EditorKind[] = ["package", "certificate", "template"];

/** Page d'édition d'un document Office (paquet, certificat, modèle) dans ONLYOFFICE. */
export default function DocumentEditorPage() {
  const { kind: kindParam, id } = useParams<{ kind: string; id: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const editor = useRef<OnlyOfficeEditorHandle>(null);

  const kind = KINDS.find((k) => k === kindParam);
  const file = search.get("file");
  const memberParam = search.get("member");
  const back = search.get("back") || "/documents/generation";
  const wantsView = search.get("mode") === "view";
  const inReview = search.get("review") === "1";

  const [config, setConfig] = useState<OnlyOfficeConfig | null>(null);
  const [mode, setMode] = useState<"view" | "edit">(wantsView ? "view" : "edit");
  const [lockedNotice, setLockedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [member, setMember] = useState<string | null>(memberParam);
  const [membersReady, setMembersReady] = useState(kind !== "certificate");

  const target = useMemo<EditorTarget | null>(() => (kind && id ? { kind, id, file, member } : null), [kind, id, file, member]);
  const canEdit = mode === "edit" && kind !== "certificate";

  // Chargement : édition par défaut, repli en lecture si le stade du workflow ou le rôle l'interdit.
  useEffect(() => {
    if (!target || !membersReady) return;
    let cancelled = false;
    (async () => {
      setConfig(null);
      setError(null);
      try {
        const token = await getApiToken(getToken);
        const wanted = wantsView || target.kind === "certificate" ? "view" : "edit";
        try {
          const cfg = await fetchEditorConfig(token, target, wanted);
          if (!cancelled) {
            setMode(wanted);
            setConfig(cfg);
          }
        } catch (err) {
          if (wanted === "edit" && isEditLockedError(err)) {
            const cfg = await fetchEditorConfig(token, target, "view");
            if (!cancelled) {
              setMode("view");
              setLockedNotice(true);
              setConfig(cfg);
            }
          } else {
            throw err;
          }
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : t("docEditor.unavailable"));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id, file, member, wantsView, membersReady]);

  // Certificat : la liste des certificats du lot (ZIP) pour les ouvrir un par un.
  useEffect(() => {
    if (kind !== "certificate" || !id) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getApiToken(getToken);
        const res = await fetchCertificateMembers(token, id);
        if (cancelled) return;
        setMembers(res.members);
        setMember((current) => current ?? res.members[0] ?? null);
      } catch {
        /* sans liste : on ouvre l'aperçu du lot */
      } finally {
        if (!cancelled) setMembersReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, id, getToken]);

  // Plein écran : on masque le défilement de la page.
  useEffect(() => {
    document.body.classList.toggle("tip-doc-fs-open", fullscreen);
    return () => document.body.classList.remove("tip-doc-fs-open");
  }, [fullscreen]);

  // Avertit avant de quitter la page avec des modifications non enregistrées.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const goBack = useCallback(async () => {
    if (dirty) {
      const res = await confirmAction({
        title: t("docEditor.leaveTitle"),
        text: t("docEditor.leaveConfirm"),
        confirmText: t("docEditor.leave"),
        cancelText: t("common.cancel"),
        icon: "warning",
      });
      if (!res.isConfirmed) return;
    }
    navigate(back);
  }, [back, dirty, navigate, t]);

  const save = useCallback(async () => {
    if (!target) return;
    setSaving(true);
    try {
      editor.current?.forceSave();
      if (target.kind === "package") {
        const token = await getApiToken(getToken);
        const res = await forceSavePackageFile(token, target.id, target.file ?? "");
        if (res.saved || res.no_changes || res.error === 4) {
          setDirty(false);
          void showSuccess(res.saved ? t("docEditor.saved") : t("docEditor.noChanges"));
        } else {
          await showError(t("docEditor.saveFailed"), res.timeout ? t("docEditor.saveTimeout") : "");
        }
      } else {
        // Modèles : l'enregistrement passe par le rappel du serveur d'édition ; on laisse un court délai.
        await new Promise((r) => window.setTimeout(r, 2500));
        setDirty(false);
        void showSuccess(t("docEditor.saved"));
      }
    } catch (err) {
      await showError(t("docEditor.saveFailed"), err instanceof Error ? err.message : "");
    } finally {
      setSaving(false);
    }
  }, [getToken, t, target]);

  if (!target) {
    return <div className="alert alert-warning">{t("docEditor.invalidTarget")}</div>;
  }

  return (
    <>
      <PageMeta title={t("docEditor.title")} description={t("docEditor.title")} />
      <div className={fullscreen ? "tip-doc-fs" : ""}>
        <div className="tip-doc-bar">
          <button type="button" className="btn btn-default btn-sm" onClick={() => void goBack()}>
            <i className="fas fa-arrow-left mr-1" />
            {t("docEditor.back")}
          </button>
          <div className="tip-doc-title">
            <strong>{(config?.config.document as { title?: string } | undefined)?.title ?? t("docEditor.title")}</strong>
            <small className="text-muted ml-2">{t(`docEditor.kind.${target.kind}`)}</small>
            {dirty ? <span className="badge badge-warning ml-2">{t("docEditor.unsaved")}</span> : null}
            {!canEdit && config ? <span className="badge badge-secondary ml-2">{t("docEditor.readOnly")}</span> : null}
          </div>
          {members.length > 1 ? (
            <select
              className="form-control form-control-sm w-auto"
              style={{ maxWidth: 260 }}
              aria-label={t("docEditor.pickCertificate")}
              value={member ?? ""}
              onChange={(e) => {
                setDirty(false);
                setMember(e.target.value);
              }}
            >
              {members.map((m) => (
                <option key={m} value={m}>
                  {m.replace(/\.docx$/i, "").replace(/_/g, " ")}
                </option>
              ))}
            </select>
          ) : null}
          <div className="tip-doc-actions">
            {canEdit ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={!config || saving || !dirty} onClick={() => void save()}>
                <i className={`fas ${saving ? "fa-spinner fa-spin" : "fa-save"} mr-1`} />
                {saving ? t("docEditor.saving") : t("docEditor.save")}
              </button>
            ) : null}
            <button type="button" className="btn btn-default btn-sm" onClick={() => setFullscreen((v) => !v)} title={fullscreen ? t("docEditor.exitFullscreen") : t("docEditor.fullscreen")}>
              <i className={`fas ${fullscreen ? "fa-compress" : "fa-expand"}`} />
            </button>
          </div>
        </div>

        {lockedNotice ? (
          <div className="alert alert-info py-2 mb-2">
            <i className="fas fa-lock mr-1" />
            {t("docEditor.lockedNotice")}
          </div>
        ) : null}
        {error ? (
          <div className="alert alert-danger" role="alert">
            <strong>{t("docEditor.unavailableTitle")}</strong>
            <div className="small">{error}</div>
          </div>
        ) : null}

        {!config && !error ? (
          <SpinnerLoader message={t("docEditor.loading")} className="py-5" />
        ) : config ? (
          <div className={inReview && kind === "package" ? "tip-doc-split" : ""}>
            <div className="tip-doc-main">
              <OnlyOfficeEditor
                ref={editor}
                config={config}
                height={fullscreen ? "calc(100vh - 64px)" : "calc(100vh - 230px)"}
                onDirtyChange={setDirty}
                onError={setError}
              />
            </div>
            {inReview && kind === "package" && file ? <FileReviewSidePanel jobId={target.id} fileKey={file} onDone={() => navigate(back)} /> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
