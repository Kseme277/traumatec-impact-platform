import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, forwardRef } from "react";
import type { OnlyOfficeConfig } from "../../api/onlyoffice";
import { useTranslation } from "../../i18n/useTranslation";

interface DocEditorInstance {
  destroyEditor?: () => void;
  serviceCommand?: (command: string, data?: string) => void;
}

declare global {
  interface Window {
    DocsAPI?: { DocEditor: new (id: string, config: Record<string, unknown>) => DocEditorInstance };
  }
}

export interface OnlyOfficeEditorHandle {
  /** Demande à l'éditeur d'enregistrer maintenant (forcesave). */
  forceSave: () => void;
}

interface Props {
  config: OnlyOfficeConfig;
  /** Hauteur CSS de la zone d'édition. */
  height: string;
  onReady?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onError?: (message: string) => void;
}

const SCRIPT_ID = "onlyoffice-docs-api";

function loadScript(serverUrl: string, failed: string): Promise<void> {
  const src = `${serverUrl.replace(/\/$/, "")}/web-apps/apps/api/documents/api.js`;
  const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
  if (existing && existing.src === src && window.DocsAPI) return Promise.resolve();
  existing?.remove();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(failed));
    document.body.appendChild(script);
  });
}

/**
 * Montage de l'éditeur ONLYOFFICE Document Server. Le composant ne gère que l'iframe :
 * la barre d'actions (enregistrer, retour, plein écran) est portée par la page.
 */
const OnlyOfficeEditor = forwardRef<OnlyOfficeEditorHandle, Props>(function OnlyOfficeEditor(
  { config, height, onReady, onDirtyChange, onError },
  ref,
) {
  const { t } = useTranslation();
  const mountId = `oo-${useId().replace(/:/g, "")}`;
  const editorRef = useRef<DocEditorInstance | null>(null);
  const cb = useRef({ onReady, onDirtyChange, onError });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    cb.current = { onReady, onDirtyChange, onError };
  });

  useImperativeHandle(ref, () => ({ forceSave: () => editorRef.current?.serviceCommand?.("forcesave", "") }), []);

  const mount = useCallback(async () => {
    await loadScript(config.document_server_url, t("docEditor.scriptFailed"));
    if (!window.DocsAPI) throw new Error(t("docEditor.unavailable"));
    editorRef.current?.destroyEditor?.();
    editorRef.current = new window.DocsAPI.DocEditor(mountId, {
      ...config.config,
      height: "100%",
      width: "100%",
      events: {
        onAppReady: () => setLoading(false),
        onDocumentReady: () => {
          setLoading(false);
          cb.current.onReady?.();
        },
        onDocumentStateChange: (e: { data?: boolean }) => cb.current.onDirtyChange?.(e.data === true),
        onError: (e: { data?: { errorDescription?: string } }) => {
          setLoading(false);
          cb.current.onError?.(e.data?.errorDescription ?? t("docEditor.unavailable"));
        },
      },
    });
  }, [config, mountId, t]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    mount().catch((err: unknown) => {
      if (cancelled) return;
      setLoading(false);
      cb.current.onError?.(err instanceof Error ? err.message : t("docEditor.unavailable"));
    });
    return () => {
      cancelled = true;
      editorRef.current?.destroyEditor?.();
      editorRef.current = null;
    };
  }, [mount, t]);

  return (
    <div className="tip-oo" style={{ height }}>
      {loading ? (
        <div className="tip-oo-loading" role="status">
          <i className="fas fa-spinner fa-spin mr-2" />
          {t("docEditor.loading")}
        </div>
      ) : null}
      <div id={mountId} style={{ height: "100%", width: "100%" }} />
    </div>
  );
});

export default OnlyOfficeEditor;
