import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "../i18n/useTranslation";
import { getApiToken } from "../lib/apiToken";
import { confirmAction, showError, showSuccess } from "../lib/swal";
import { ApiError } from "../api/client";
import {
  fetchDocxBlob,
  fetchPdfPreview,
  fetchRawFileBlob,
  fetchTextBlocks,
  restoreVersion,
  saveBlob,
  saveTextBlocks,
  type EditorKind,
  type EditorTarget,
  type TextBlocksResponse,
} from "../api/docEdit";
import {
  bindDocument,
  paragraphText,
  setParagraphText,
  TIP_IDS_ATTR,
  type DocBinding,
} from "../features/documents/inlineDocEditing";

type ZoomMode = "width" | "page" | "custom";
type ViewMode = "pdf" | "direct";
type ActiveBlock = { id: string; source: "page" | "panel"; n: number };

const KINDS: EditorKind[] = ["package", "certificate", "template"];

const EDITOR_CSS = `
.tip-doc-viewer .docx-wrapper { background: transparent !important; padding: 24px 30px !important; }
.tip-doc-viewer .docx-wrapper > section.docx { background: #fff !important; color: #000 !important; box-shadow: 0 1px 6px rgba(0,0,0,.35); }
/* docx-preview ignore behindDoc : les images ancrées (filigrane, formes) étaient peintes PAR-DESSUS le texte
   et masquaient les paragraphes. Le texte passe au premier plan, les ancrages sans habillage passent derrière. */
.tip-doc-viewer section.docx > article > p, .tip-doc-viewer section.docx > article > table { position: relative; z-index: 1; }
.tip-doc-viewer section.docx p > div[style*="width: 0px"][style*="height: 0px"], .tip-doc-viewer section.docx p > span[style*="width: 0px"][style*="height: 0px"] { z-index: -1; }
.tip-doc-viewer p.tip-bound { cursor: text; transition: background-color .15s, outline-color .15s; border-radius: 2px; }
.tip-doc-viewer p.tip-bound:hover { outline: 1px dashed rgba(0,123,255,.55); outline-offset: 1px; }
.tip-doc-viewer p.tip-bound:focus { outline: 2px solid #007bff; outline-offset: 1px; background-color: rgba(0,123,255,.06); }
.tip-doc-viewer p.tip-dirty { background-color: rgba(255,193,7,.28); }
.tip-doc-viewer p.tip-active { outline: 2px solid #17a2b8; outline-offset: 1px; }
.tip-doc-pdf { width: 100%; height: 100%; border: 0; background: #fff; display: block; }
.tip-doc-fs { position: fixed; inset: 0; z-index: 2000; display: flex; flex-direction: column; padding: 10px 14px; background: var(--tip-surface-2, #f4f6f9); overflow: hidden; }
body.tip-doc-fs-open .swal2-container { z-index: 3000 !important; }
`;

export default function DocumentEditorPage() {
  const { kind: kindParam, id } = useParams<{ kind: string; id: string }>();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { t } = useTranslation();

  const kind = KINDS.includes(kindParam as EditorKind) ? (kindParam as EditorKind) : null;
  const file = search.get("file");
  const member = search.get("member");
  const back = search.get("back");
  const target = useMemo<EditorTarget | null>(
    () => (kind && id ? { kind, id, file, member } : null),
    [kind, id, file, member],
  );

  const [data, setData] = useState<TextBlocksResponse | null>(null);
  const [docBlob, setDocBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [onlyModified, setOnlyModified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [renderError, setRenderError] = useState(false);
  // Vue : choix explicite de l'utilisateur (ou repli automatique) ; sinon défaut selon le type de document.
  const [viewChoice, setViewChoice] = useState<ViewMode | null>(null);
  const [renderProblem, setRenderProblem] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfStatus, setPdfStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfTick, setPdfTick] = useState(0);
  const [pdfFallbackReason, setPdfFallbackReason] = useState<string | null>(null);
  const acknowledged = useRef<Set<string>>(new Set());
  const viewerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const panelListRef = useRef<HTMLDivElement>(null);
  const panelItemRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [fullscreen, setFullscreen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("width");
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [renderTick, setRenderTick] = useState(0);
  const [active, setActive] = useState<ActiveBlock | null>(null);
  const [alignInfo, setAlignInfo] = useState({ matched: 0, total: 0 });

  // Liaison paragraphes rendus <-> blocs (hors état React : éléments DOM).
  const bindingsRef = useRef<DocBinding[]>([]);
  const elsByIdRef = useRef<Map<string, HTMLElement[]>>(new Map());
  const originalRef = useRef<Map<HTMLElement, { html: string; text: string }>>(new Map());
  const dataRef = useRef<TextBlocksResponse | null>(null);
  const viewMode: ViewMode = viewChoice ?? (kind === "certificate" || renderProblem ? "pdf" : "direct");
  const pageHandlersRef = useRef<{
    select: (ids: string[]) => void;
    focus: (ids: string[], el: HTMLElement) => void;
    edit: (el: HTMLElement, ids: string[]) => void;
  } | null>(null);

  const load = useCallback(async () => {
    if (!target) return;
    setLoading(true);
    setError(null);
    setRenderError(false);
    try {
      const token = await getApiToken(getToken);
      const meta = await fetchTextBlocks(token, target);
      setData(meta);
      setDrafts({});
      if (meta.members) {
        setDocBlob(null);
      } else {
        const { blob } = await fetchDocxBlob(token, target);
        setDocBlob(blob);
      }
    } catch (err) {
      setData(null);
      setDocBlob(null);
      setError({
        message: err instanceof ApiError ? err.message : t("common.unknownError"),
        status: err instanceof ApiError ? err.status : 0,
      });
    } finally {
      setLoading(false);
    }
  }, [target, getToken, t]);

  useEffect(() => {
    void load();
  }, [load]);

  dataRef.current = data;

  // Rendu fidèle côté navigateur : docx-preview est chargé à la demande (hors bundle initial).
  // Les événements d'édition en place sont délégués sur le conteneur (survivent aux re-rendus du document).
  useEffect(() => {
    const el = viewerRef.current;
    if (viewMode !== "direct" || !docBlob || !el) return;
    let cancelled = false;

    const idsOf = (target: EventTarget | null) => {
      const p = target instanceof Element ? target.closest<HTMLElement>(`p[${TIP_IDS_ATTR}]`) : null;
      const ids = p?.getAttribute(TIP_IDS_ATTR)?.split("|").filter(Boolean) ?? [];
      return p && ids.length ? { p, ids } : null;
    };
    const onClick = (e: MouseEvent) => {
      const hit = idsOf(e.target);
      if (hit) pageHandlersRef.current?.select(hit.ids);
    };
    const onFocusIn = (e: FocusEvent) => {
      const hit = idsOf(e.target);
      if (hit && hit.p.isContentEditable) pageHandlersRef.current?.focus(hit.ids, hit.p);
    };
    const onInput = (e: Event) => {
      const hit = idsOf(e.target);
      if (hit && hit.p.isContentEditable) pageHandlersRef.current?.edit(hit.p, hit.ids);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const hit = idsOf(e.target);
      if (!hit || !hit.p.isContentEditable) return;
      if (e.key === "Enter") e.preventDefault(); // pas de nouveau paragraphe
      if ((e.ctrlKey || e.metaKey) && ["b", "i", "u"].includes(e.key.toLowerCase())) e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      const hit = idsOf(e.target);
      if (!hit || !hit.p.isContentEditable) return;
      e.preventDefault(); // texte brut uniquement
      const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\s*[\r\n]+\s*/g, " ");
      if (text) document.execCommand("insertText", false, text);
    };
    const onDrop = (e: DragEvent) => {
      const hit = idsOf(e.target);
      if (hit && hit.p.isContentEditable) e.preventDefault();
    };
    el.addEventListener("click", onClick);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("input", onInput);
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("paste", onPaste);
    el.addEventListener("drop", onDrop);

    (async () => {
      try {
        const { renderAsync } = await import("docx-preview");
        if (cancelled) return;
        el.innerHTML = "";
        await renderAsync(docBlob, el, undefined, {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          useBase64URL: true,
        });
        if (cancelled) return;
        const blocks = dataRef.current?.blocks ?? [];
        const bound = bindDocument(el, blocks);
        const byId = new Map<string, HTMLElement[]>();
        const originals = new Map<HTMLElement, { html: string; text: string }>();
        for (const { el: p, ids } of bound.bindings) {
          p.setAttribute(TIP_IDS_ATTR, ids.join("|"));
          p.classList.add("tip-bound");
          originals.set(p, { html: p.innerHTML, text: paragraphText(p) });
          for (const id of ids) byId.set(id, [...(byId.get(id) ?? []), p]);
        }
        bindingsRef.current = bound.bindings;
        elsByIdRef.current = byId;
        originalRef.current = originals;
        setAlignInfo({ matched: bound.matchedBodyBlocks, total: bound.totalBodyBlocks });
        setRenderTick((n) => n + 1);
      } catch {
        if (!cancelled) {
          setRenderError(true);
          setRenderProblem(true); // bascule vers l'aperçu fidèle si l'utilisateur n'a pas choisi
        }
      }
    })();
    return () => {
      cancelled = true;
      el.removeEventListener("click", onClick);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("input", onInput);
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("paste", onPaste);
      el.removeEventListener("drop", onDrop);
    };
  }, [docBlob, viewMode]);

  // Aperçu fidèle : le .docx enregistré est converti en PDF côté serveur (LibreOffice).
  useEffect(() => {
    if (viewMode !== "pdf" || !docBlob) return;
    const ctrl = new AbortController();
    let url: string | null = null;
    setPdfStatus("loading");
    setPdfError(null);
    setPdfUrl(null);
    (async () => {
      try {
        const token = await getApiToken(getToken);
        const pdf = await fetchPdfPreview(token, docBlob, ctrl.signal);
        if (ctrl.signal.aborted) return;
        url = URL.createObjectURL(pdf);
        setPdfUrl(url);
        setPdfStatus("ready");
      } catch (err) {
        if (ctrl.signal.aborted) return;
        const status = err instanceof ApiError ? err.status : 0;
        const message = err instanceof ApiError ? err.message : "";
        if (status === 503 || status === 504 || status === 0) {
          // Service indisponible : repli sur l'édition directe (docx-preview).
          setPdfFallbackReason(message || String(status || "réseau"));
          setViewChoice("direct");
          setPdfStatus("idle");
        } else {
          setPdfError(message);
          setPdfStatus("error");
        }
      }
    })();
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [docBlob, viewMode, pdfTick, getToken]);

  const dirtyIds = useMemo(() => {
    if (!data) return new Set<string>();
    const set = new Set<string>();
    for (const b of data.blocks) {
      if (b.id in drafts && drafts[b.id] !== b.text) set.add(b.id);
    }
    return set;
  }, [data, drafts]);
  const dirty = dirtyIds.size > 0;

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const visibleBlocks = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.blocks.filter((b) => {
      if (onlyModified && !dirtyIds.has(b.id)) return false;
      if (!needle) return true;
      const current = (drafts[b.id] ?? b.text).toLowerCase();
      return current.includes(needle) || b.location.toLowerCase().includes(needle);
    });
  }, [data, query, onlyModified, dirtyIds, drafts]);

  const viewOnly = search.get("mode") === "view";
  const canEdit = Boolean(data?.editable) && !viewOnly;
  const filename = data?.filename ?? member ?? "";

  // Avertissement (une fois par bloc) avant de modifier un champ / une variable {{ }}.
  async function confirmPlaceholders(ids: string[], onRefuse: () => void) {
    if (!canEdit) return;
    const pending = ids.filter(
      (id) => data?.blocks.find((b) => b.id === id)?.has_placeholder && !acknowledged.current.has(id),
    );
    if (pending.length === 0) return;
    pending.forEach((id) => acknowledged.current.add(id));
    const res = await confirmAction({
      title: t("docEditor.placeholderWarnTitle"),
      text: t("docEditor.placeholderWarnText"),
      confirmText: t("docEditor.placeholderWarnConfirm"),
      cancelText: t("common.cancel"),
      icon: "warning",
    });
    if (!res.isConfirmed) {
      pending.forEach((id) => acknowledged.current.delete(id));
      onRefuse();
    }
  }

  function selectBlock(id: string, source: "page" | "panel") {
    setActive((prev) => ({ id, source, n: (prev?.n ?? 0) + 1 }));
  }

  // Gestionnaires appelés par les écouteurs délégués sur la page rendue (toujours à jour via la ref).
  pageHandlersRef.current = {
    select: (ids) => selectBlock(ids[0], "page"),
    focus: (ids, el) => {
      selectBlock(ids[0], "page");
      void confirmPlaceholders(ids, () => el.blur());
    },
    edit: (el, ids) => {
      const text = paragraphText(el);
      const reverted = originalRef.current.get(el)?.text === text;
      setDrafts((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          if (reverted) delete next[id];
          else next[id] = text;
        }
        return next;
      });
    },
  };

  // Rend les paragraphes alignés éditables (ou non, en lecture seule / verrouillé).
  useEffect(() => {
    for (const { el } of bindingsRef.current) {
      if (canEdit) {
        try {
          el.contentEditable = "plaintext-only";
        } catch {
          /* navigateur sans plaintext-only */
        }
        if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
        el.spellcheck = false;
      } else {
        el.removeAttribute("contenteditable");
      }
    }
  }, [renderTick, canEdit]);

  // Brouillons -> page : le texte modifié dans le panneau est reflété sans re-rendre le document.
  useEffect(() => {
    const focused = document.activeElement;
    for (const { el, ids } of bindingsRef.current) {
      const id = ids.find((i) => i in drafts);
      if (id === undefined) {
        if (el.dataset.tipTouched) {
          delete el.dataset.tipTouched;
          const original = originalRef.current.get(el);
          if (original && !el.contains(focused) && paragraphText(el) !== original.text) el.innerHTML = original.html;
        }
        continue;
      }
      el.dataset.tipTouched = "1";
      if (el.contains(focused)) continue; // en cours de frappe : ne pas réécrire sous le curseur
      if (paragraphText(el) !== drafts[id]) setParagraphText(el, drafts[id]);
    }
  }, [drafts, renderTick]);

  // Surlignage des paragraphes modifiés et du bloc sélectionné.
  useEffect(() => {
    for (const { el, ids } of bindingsRef.current) {
      el.classList.toggle("tip-dirty", ids.some((i) => dirtyIds.has(i)));
    }
  }, [dirtyIds, renderTick]);

  useEffect(() => {
    for (const { el, ids } of bindingsRef.current) {
      el.classList.toggle("tip-active", active !== null && ids.includes(active.id));
    }
  }, [active, renderTick]);

  // Synchronisation page <-> panneau : le côté non cliqué défile jusqu'au bloc.
  useEffect(() => {
    if (!active) return;
    if (active.source === "page") {
      if (!visibleBlocks.some((b) => b.id === active.id)) {
        setQuery("");
        setOnlyModified(false);
        return;
      }
      const item = panelItemRefs.current.get(active.id);
      const list = panelListRef.current;
      if (item && list) {
        const ir = item.getBoundingClientRect();
        const lr = list.getBoundingClientRect();
        if (ir.top < lr.top || ir.bottom > lr.bottom) {
          list.scrollTo({ top: list.scrollTop + ir.top - lr.top - lr.height / 3, behavior: "smooth" });
        }
      }
    } else {
      const el = elsByIdRef.current.get(active.id)?.[0];
      const sc = scrollerRef.current;
      if (el && sc) {
        const er = el.getBoundingClientRect();
        const sr = sc.getBoundingClientRect();
        sc.scrollTo({ top: sc.scrollTop + er.top - sr.top - sr.height / 3, behavior: "smooth" });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Zoom : « Ajuster à la largeur » / « Page entière » recalculés au redimensionnement.
  useEffect(() => {
    if (zoomMode === "custom") return;
    const sc = scrollerRef.current;
    const z = zoomRef.current;
    if (!sc || !z || renderTick === 0) return;
    const compute = () => {
      const previous = z.style.zoom;
      z.style.zoom = "1";
      const wrapper = z.querySelector<HTMLElement>(".docx-wrapper");
      const section = z.querySelector<HTMLElement>("section.docx");
      let naturalW = 0;
      let naturalH = 0;
      if (wrapper && section) {
        naturalW = Math.max(wrapper.scrollWidth, section.offsetWidth + 60);
        naturalH = section.offsetHeight + 48;
      }
      z.style.zoom = previous;
      if (!naturalW) return;
      let factor = (sc.clientWidth - 4) / naturalW;
      if (zoomMode === "page") factor = Math.min(factor, (sc.clientHeight - 4) / naturalH);
      setZoom(Math.min(3, Math.max(0.2, Math.floor(factor * 100) / 100)));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [zoomMode, renderTick, fullscreen, panelOpen, viewMode]);

  // Indicateur « Page x / n ».
  useEffect(() => {
    const sc = scrollerRef.current;
    const z = zoomRef.current;
    if (!sc || !z || renderTick === 0) return;
    const update = () => {
      const sections = Array.from(z.querySelectorAll<HTMLElement>("section.docx"));
      setPageCount(sections.length);
      const line = sc.getBoundingClientRect().top + sc.clientHeight / 3;
      let current = 1;
      sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= line) current = i + 1;
      });
      setPage(current);
    };
    update();
    sc.addEventListener("scroll", update, { passive: true });
    return () => sc.removeEventListener("scroll", update);
  }, [renderTick, zoom, viewMode]);

  // Plein écran : Échap pour quitter (sauf si une boîte de dialogue est ouverte), défilement du fond bloqué.
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".swal2-container")) setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("tip-doc-fs-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove("tip-doc-fs-open");
    };
  }, [fullscreen]);

  function zoomBy(delta: number) {
    setZoomMode("custom");
    setZoom((z) => Math.min(3, Math.max(0.25, Math.round((z + delta) * 100) / 100)));
  }

  async function handleSave() {
    if (!target || !data || !dirty) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      const blocks = [...dirtyIds].map((bid) => ({ id: bid, text: drafts[bid] }));
      const res = await saveTextBlocks(token, target, blocks, data.version);
      await showSuccess(t("docEditor.saved"), t("docEditor.savedDesc").replace("{version}", String(res.version)));
      await load();
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(version: number) {
    if (!target) return;
    const res = await confirmAction({
      title: version === 1 ? t("docEditor.restoreOriginalTitle") : t("docEditor.restoreVersionTitle").replace("{version}", String(version)),
      text: t("docEditor.restoreText"),
      confirmText: t("docEditor.restore"),
      cancelText: t("common.cancel"),
      icon: "warning",
    });
    if (!res.isConfirmed) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      await restoreVersion(token, target, version);
      await showSuccess(t("docEditor.restored"));
      await load();
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelChanges() {
    if (!dirty) return;
    const res = await confirmAction({
      title: t("docEditor.cancelChangesTitle"),
      confirmText: t("docEditor.cancelChanges"),
      cancelText: t("common.cancel"),
      icon: "question",
    });
    if (res.isConfirmed) setDrafts({});
  }

  async function handleDownload(raw = false) {
    if (!target) return;
    try {
      const token = await getApiToken(getToken);
      if (!raw && docBlob) {
        saveBlob(docBlob, filename || "document.docx");
        return;
      }
      const { blob, filename: name } = await (raw ? fetchRawFileBlob(token, target) : fetchDocxBlob(token, target));
      saveBlob(blob, name ?? (filename || "document"));
    } catch (err) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("common.unknownError"));
    }
  }

  function goBack() {
    if (dirty && !window.confirm(t("docEditor.leaveConfirm"))) return;
    if (back) navigate(back);
    else navigate(-1);
  }

  function selectMember(value: string) {
    const next = new URLSearchParams(search);
    if (value) next.set("member", value);
    else next.delete("member");
    setSearch(next);
  }

  if (!target) {
    return <p className="text-muted">{t("docEditor.invalidTarget")}</p>;
  }

  const unsupported = error?.status === 415;

  const fs = fullscreen;
  const pagePct = Math.round(zoom * 100);
  const unalignedCount = Math.max(0, alignInfo.total - alignInfo.matched);
  const bodyRowStyle: CSSProperties | undefined = fs ? { display: "flex", gap: 10, flex: "1 1 auto", minHeight: 0 } : undefined;

  return (
    <div className={fs ? "tip-doc-fs" : undefined}>
      <style>{EDITOR_CSS}</style>
      <PageMeta title={`${t("docEditor.title")} | TIP`} description={t("docEditor.title")} />
      <div className={`d-flex flex-wrap align-items-center justify-content-between ${fs ? "mb-2" : "mb-3"}`} style={{ gap: 8, flex: "none" }}>
        <div className="d-flex align-items-center" style={{ gap: 10, minWidth: 0 }}>
          <button type="button" className="btn btn-sm btn-default" onClick={goBack}>
            <i className="fas fa-arrow-left mr-1" />
            {t("docEditor.back")}
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="h5 mb-0 text-truncate">{filename || t("docEditor.title")}</h1>
            {data ? (
              <small className="text-muted">
                {t("docEditor.currentVersion").replace("{version}", String(data.version))}
                {dirty ? ` · ${t("docEditor.unsaved").replace("{n}", String(dirtyIds.size))}` : ""}
              </small>
            ) : null}
          </div>
        </div>
        <div className="d-flex flex-wrap" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm btn-primary" disabled={!canEdit || !dirty || saving} onClick={() => void handleSave()}>
            <i className={`fas ${saving ? "fa-spinner fa-spin" : "fa-save"} mr-1`} />
            {t("docEditor.save")}
          </button>
          <button type="button" className="btn btn-sm btn-default" disabled={!dirty || saving} onClick={() => void handleCancelChanges()}>
            <i className="fas fa-undo mr-1" />
            {t("docEditor.cancelChanges")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-default"
            disabled={!canEdit || saving || !data || data.version <= 1}
            onClick={() => void handleRestore(1)}
          >
            <i className="fas fa-history mr-1" />
            {t("docEditor.restoreOriginal")}
          </button>
          <button type="button" className="btn btn-sm btn-default" disabled={!data && !unsupported} onClick={() => void handleDownload(unsupported)}>
            <i className="fas fa-download mr-1" />
            {t("common.download")}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-muted">
          <i className="fas fa-spinner fa-spin mr-1" />
          {t("common.loading")}
        </p>
      ) : unsupported ? (
        <div className="callout callout-warning">
          <h6 className="font-weight-bold">{t("docEditor.unsupportedTitle")}</h6>
          <p className="mb-2">{error?.message}</p>
          <button type="button" className="btn btn-sm btn-default" onClick={() => void handleDownload(true)}>
            <i className="fas fa-download mr-1" />
            {t("common.download")}
          </button>
        </div>
      ) : error ? (
        <div className="callout callout-danger">
          <p className="mb-0">{error.message}</p>
        </div>
      ) : data ? (
        <>
          {data.lock_reason ? (
            <div className="callout callout-warning py-2">
              <i className="fas fa-lock mr-1" />
              {data.lock_reason} {t("docEditor.readOnlyHint")}
            </div>
          ) : null}

          {data.members ? (
            <div className="card card-outline">
              <div className="card-body">
                <p className="mb-2">{t("docEditor.pickMember")}</p>
                <select
                  className="form-control"
                  value=""
                  aria-label={t("docEditor.pickMember")}
                  onChange={(e) => selectMember(e.target.value)}
                >
                  <option value="">{t("docEditor.pickMemberPlaceholder")}</option>
                  {data.members.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className={fs ? undefined : "row"} style={bodyRowStyle}>
              <div
                className={fs ? undefined : panelOpen ? "col-lg-8 mb-3" : "col-12 mb-3"}
                style={fs ? { flex: "1 1 0", minWidth: 0, display: "flex" } : undefined}
              >
                <div
                  className="card card-outline mb-0"
                  style={{
                    background: "var(--tip-surface-2)",
                    borderColor: "var(--tip-border)",
                    ...(fs ? { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } : {}),
                  }}
                >
                  <div className="card-header py-2 d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
                    <div className="btn-group btn-group-sm" role="group" aria-label={t("docEditor.viewLabel")}>
                      <button
                        type="button"
                        className={`btn ${viewMode === "pdf" ? "btn-primary" : "btn-default"}`}
                        aria-pressed={viewMode === "pdf"}
                        onClick={() => {
                          setPdfFallbackReason(null);
                          setViewChoice("pdf");
                        }}
                      >
                        <i className="far fa-file-pdf mr-1" />
                        {t("docEditor.viewFaithful")}
                      </button>
                      <button
                        type="button"
                        className={`btn ${viewMode === "direct" ? "btn-primary" : "btn-default"}`}
                        aria-pressed={viewMode === "direct"}
                        onClick={() => setViewChoice("direct")}
                      >
                        <i className="fas fa-edit mr-1" />
                        {t("docEditor.viewDirect")}
                      </button>
                    </div>
                    {viewMode === "pdf" ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-default"
                        disabled={pdfStatus === "loading"}
                        title={t("docEditor.pdfRefresh")}
                        onClick={() => setPdfTick((n) => n + 1)}
                      >
                        <i className={`fas fa-sync-alt mr-1${pdfStatus === "loading" ? " fa-spin" : ""}`} />
                        {t("docEditor.pdfRefresh")}
                      </button>
                    ) : null}
                    {viewMode === "direct" ? (<>
                    <div className="btn-group btn-group-sm" role="group" aria-label={t("docEditor.zoomLabel")}>
                      <button type="button" className="btn btn-default" title={t("docEditor.zoomOut")} aria-label={t("docEditor.zoomOut")} onClick={() => zoomBy(-0.1)}>
                        <i className="fas fa-search-minus" />
                      </button>
                      <button type="button" className="btn btn-default" style={{ minWidth: 56 }} title={t("docEditor.zoomReset")} onClick={() => { setZoomMode("custom"); setZoom(1); }}>
                        {pagePct}%
                      </button>
                      <button type="button" className="btn btn-default" title={t("docEditor.zoomIn")} aria-label={t("docEditor.zoomIn")} onClick={() => zoomBy(0.1)}>
                        <i className="fas fa-search-plus" />
                      </button>
                    </div>
                    <div className="btn-group btn-group-sm" role="group">
                      <button type="button" className={`btn ${zoomMode === "width" ? "btn-primary" : "btn-default"}`} onClick={() => setZoomMode("width")}>
                        <i className="fas fa-arrows-alt-h mr-1" />
                        {t("docEditor.fitWidth")}
                      </button>
                      <button type="button" className={`btn ${zoomMode === "page" ? "btn-primary" : "btn-default"}`} onClick={() => setZoomMode("page")}>
                        <i className="far fa-file mr-1" />
                        {t("docEditor.fitPage")}
                      </button>
                    </div>
                    {pageCount > 0 ? (
                      <small className="text-muted">
                        {t("docEditor.pageOf").replace("{page}", String(page)).replace("{total}", String(pageCount))}
                      </small>
                    ) : null}
                    </>) : null}
                    <span className="ml-auto d-flex align-items-center" style={{ gap: 8 }}>
                      <span className={`badge ${dirtyIds.size ? "badge-warning" : "badge-secondary"}`}>
                        {t("docEditor.modifiedCount").replace("{n}", String(dirtyIds.size))}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-default"
                        aria-pressed={panelOpen}
                        title={panelOpen ? t("docEditor.hidePanel") : t("docEditor.showPanel")}
                        onClick={() => setPanelOpen((v) => !v)}
                      >
                        <i className={`fas ${panelOpen ? "fa-columns" : "fa-list"} mr-1`} />
                        {panelOpen ? t("docEditor.hidePanel") : t("docEditor.showPanel")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-default"
                        title={fs ? t("docEditor.exitFullscreen") : t("docEditor.fullscreen")}
                        onClick={() => setFullscreen((v) => !v)}
                      >
                        <i className={`fas ${fs ? "fa-compress" : "fa-expand"} mr-1`} />
                        {fs ? t("docEditor.exitFullscreen") : t("docEditor.fullscreen")}
                      </button>
                    </span>
                  </div>
                  {pdfFallbackReason && viewMode === "direct" ? (
                    <div className="px-3 py-1 small text-warning" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                      <i className="fas fa-exclamation-triangle mr-1" />
                      {t("docEditor.pdfFallback").replace("{reason}", pdfFallbackReason)}
                    </div>
                  ) : null}
                  {kind === "certificate" && viewMode === "direct" ? (
                    <div className="px-3 py-1 small text-warning" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                      <i className="fas fa-exclamation-triangle mr-1" />
                      {t("docEditor.approxPreview")}{" "}
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 align-baseline"
                        onClick={() => {
                          setPdfFallbackReason(null);
                          setViewChoice("pdf");
                        }}
                      >
                        {t("docEditor.approxPreviewLink")}
                      </button>
                    </div>
                  ) : null}
                  {viewMode === "pdf" && dirty ? (
                    <div className="px-3 py-1 small text-muted" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                      <i className="fas fa-info-circle mr-1" />
                      {t("docEditor.pdfUnsavedHint")}
                    </div>
                  ) : null}
                  {viewMode === "direct" && canEdit && renderTick > 0 && unalignedCount > 0 ? (
                    <div className="px-3 py-1 small text-muted" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                      <i className="fas fa-info-circle mr-1" />
                      {t("docEditor.unalignedHint").replace("{n}", String(unalignedCount))}
                    </div>
                  ) : null}
                  {viewMode === "pdf" ? (
                    <div
                      style={{
                        position: "relative",
                        ...(fs ? { flex: 1, minHeight: 0 } : { height: "calc(100vh - 300px)", minHeight: 420 }),
                      }}
                    >
                      {pdfStatus === "ready" && pdfUrl ? (
                        <iframe className="tip-doc-pdf" title={t("docEditor.pdfTitle")} src={`${pdfUrl}#toolbar=1&view=FitH`} />
                      ) : pdfStatus === "error" ? (
                        <div className="p-3">
                          <div className="callout callout-danger">
                            <p className="mb-2">{pdfError || t("docEditor.pdfFailed")}</p>
                            <button type="button" className="btn btn-sm btn-default mr-2" onClick={() => setPdfTick((n) => n + 1)}>
                              <i className="fas fa-sync-alt mr-1" />
                              {t("docEditor.pdfRefresh")}
                            </button>
                            <button type="button" className="btn btn-sm btn-default" onClick={() => setViewChoice("direct")}>
                              {t("docEditor.viewDirect")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="d-flex flex-column align-items-center justify-content-center text-muted h-100">
                          <i className="fas fa-spinner fa-spin fa-2x mb-2" />
                          <span>{t("docEditor.pdfLoading")}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                  <div
                    ref={scrollerRef}
                    style={{
                      overflow: "auto",
                      overflowY: "scroll",
                      padding: 8,
                      ...(fs ? { flex: 1, minHeight: 0 } : { height: "calc(100vh - 300px)", minHeight: 420 }),
                    }}
                  >
                    {renderError ? <p className="text-danger">{t("docEditor.renderFailed")}</p> : null}
                    <div ref={zoomRef} className="tip-doc-viewer" style={{ zoom }}>
                      <div ref={viewerRef} />
                    </div>
                  </div>
                  )}
                </div>
              </div>

              <div
                className={fs ? undefined : "col-lg-4 mb-3"}
                style={{ ...(fs ? { width: 380, flex: "none", overflowY: "auto" } : {}), ...(panelOpen ? {} : { display: "none" }) }}
              >
                <div className="card card-outline mb-0" style={{ borderColor: "var(--tip-border)" }}>
                  <div className="card-header py-2">
                    <strong className="small">{t("docEditor.editablePanel")}</strong>
                    <span className="badge badge-secondary ml-2">{data.blocks.length}</span>
                  </div>
                  <div className="p-2" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                    <input
                      type="search"
                      className="form-control form-control-sm mb-2"
                      placeholder={t("docEditor.searchPlaceholder")}
                      aria-label={t("docEditor.searchPlaceholder")}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <div className="custom-control custom-checkbox">
                      <input
                        id="doc-editor-only-modified"
                        type="checkbox"
                        className="custom-control-input"
                        checked={onlyModified}
                        onChange={(e) => setOnlyModified(e.target.checked)}
                      />
                      <label className="custom-control-label small" htmlFor="doc-editor-only-modified">
                        {t("docEditor.onlyModified")} ({dirtyIds.size})
                      </label>
                    </div>
                  </div>
                  <div ref={panelListRef} style={{ maxHeight: fs ? "calc(100vh - 240px)" : "calc(100vh - 360px)", overflow: "auto" }}>
                    {visibleBlocks.length === 0 ? (
                      <p className="text-muted small p-3 mb-0">{t("docEditor.noBlocks")}</p>
                    ) : (
                      visibleBlocks.map((b) => {
                        const isDirty = dirtyIds.has(b.id);
                        return (
                          <div
                            key={b.id}
                            ref={(node) => {
                              if (node) panelItemRefs.current.set(b.id, node);
                              else panelItemRefs.current.delete(b.id);
                            }}
                            className="p-2"
                            style={{
                              borderBottom: "1px solid var(--tip-border)",
                              borderLeft: isDirty ? "3px solid var(--tip-link)" : "3px solid transparent",
                              ...(active?.id === b.id ? { background: "rgba(23,162,184,.12)" } : {}),
                            }}
                          >
                            <div className="d-flex align-items-center mb-1" style={{ gap: 6 }}>
                              <small className="text-muted">{b.location}</small>
                              {b.has_placeholder ? (
                                <span className="badge badge-warning" title={t("docEditor.placeholderBadgeHint")}>
                                  {t("docEditor.placeholderBadge")}
                                </span>
                              ) : null}
                              {isDirty ? <span className="badge badge-info">{t("docEditor.modified")}</span> : null}
                            </div>
                            <textarea
                              className="form-control form-control-sm"
                              rows={Math.min(6, Math.max(1, Math.ceil((drafts[b.id] ?? b.text).length / 38)))}
                              value={drafts[b.id] ?? b.text}
                              readOnly={!canEdit}
                              aria-label={b.location}
                              onFocus={(e) => {
                                selectBlock(b.id, "panel");
                                const el = e.currentTarget;
                                void confirmPlaceholders([b.id], () => el.blur());
                              }}
                              onChange={(e) => setDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {data.versions.length > 1 ? (
                  <div className="card card-outline mt-3 mb-0" style={{ borderColor: "var(--tip-border)" }}>
                    <div className="card-header py-2">
                      <strong className="small">{t("docEditor.history")}</strong>
                    </div>
                    <ul className="list-unstyled mb-0">
                      {[...data.versions].reverse().map((v) => (
                        <li key={v.version} className="d-flex align-items-center justify-content-between p-2" style={{ borderBottom: "1px solid var(--tip-border)" }}>
                          <div className="small">
                            <strong>v{v.version}</strong> · {v.label}
                            {v.is_current ? <span className="badge badge-success ml-1">{t("docEditor.current")}</span> : null}
                            <div className="text-muted">
                              {v.author ?? "—"}
                              {v.created_at ? ` · ${new Date(v.created_at).toLocaleString()}` : ""}
                            </div>
                          </div>
                          {!v.is_current && canEdit ? (
                            <button type="button" className="btn btn-xs btn-default" disabled={saving} onClick={() => void handleRestore(v.version)}>
                              {t("docEditor.restore")}
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
