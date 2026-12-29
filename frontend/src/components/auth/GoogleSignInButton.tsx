import { useEffect, useRef, useState } from "react";
import { useTranslation } from "../../i18n/useTranslation";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

let scriptPromise: Promise<void> | null = null;

function loadGoogleScript(locale: string): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${GIS_SRC}?hl=${locale}`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error("gis-load-failed"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

interface GoogleSignInButtonProps {
  onCredential: (credential: string) => void;
  disabled?: boolean;
  text?: "signin_with" | "continue_with";
}

export default function GoogleSignInButton({
  onCredential,
  disabled = false,
  text = "signin_with",
}: GoogleSignInButtonProps) {
  const { t, locale } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      console.warn("[TIP] VITE_GOOGLE_CLIENT_ID manquant : bouton Google désactivé.");
      return;
    }
    let cancelled = false;
    loadGoogleScript(locale)
      .then(() => {
        const container = containerRef.current;
        if (cancelled || !container || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => callbackRef.current(response.credential),
          cancel_on_tap_outside: true,
        });
        container.innerHTML = "";
        window.google.accounts.id.renderButton(container, {
          type: "standard",
          theme: "outline",
          size: "large",
          text,
          shape: "rectangular",
          width: Math.min(container.offsetWidth || 320, 400),
          locale,
        });
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError(t("auth.googleLoadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [t, text, locale]);

  if (!GOOGLE_CLIENT_ID) {
    // Client ID absent : bouton visible mais inactif (à configurer dans .env).
    return (
      <button
        type="button"
        className="btn btn-outline-secondary btn-block"
        disabled
        title="VITE_GOOGLE_CLIENT_ID manquant dans .env"
      >
        <i className="fab fa-google mr-2" />
        {text === "continue_with" ? "Continuer avec Google" : "Se connecter avec Google"}
      </button>
    );
  }

  return (
    <div>
      <div
        ref={containerRef}
        className="d-flex justify-content-center w-100"
        style={{ minHeight: 44, ...(disabled ? { pointerEvents: "none", opacity: 0.6 } : {}) }}
        aria-busy={disabled}
      />
      {error ? (
        <p role="alert" className="mt-3 text-center small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
