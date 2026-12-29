import { useEffect, useRef, useState } from "react";
import { useTranslation } from "../../i18n/useTranslation";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

let scriptPromise: Promise<void> | null = null;

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GIS_SRC;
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
      setError(t("auth.googleNotConfigured"));
      return;
    }
    let cancelled = false;
    loadGoogleScript()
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

  return (
    <div>
      <div
        ref={containerRef}
        className={`flex min-h-[44px] w-full justify-center ${disabled ? "pointer-events-none opacity-60" : ""}`}
        aria-busy={disabled}
      />
      {error ? (
        <p role="alert" className="mt-3 text-center text-sm text-error-600 dark:text-error-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
