import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "../api/client";
import type { Utilisateur } from "../features/auth/types";

const SESSION_KEY = "tip_session";
const EXPIRY_MARGIN_MS = 5_000;

interface StoredSession {
  token: string;
  expiresAt: number;
  /** Session persistante (« Rester connecté ») : stockée dans localStorage. */
  remember?: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: Utilisateur;
}

export interface InvitationInfo {
  email: string;
  prenom: string;
  nom: string;
}

interface AuthContextValue {
  isLoaded: boolean;
  isSignedIn: boolean;
  getToken: () => Promise<string | null>;
  signInWithPassword: (identifier: string, password: string, remember: boolean) => Promise<AuthResponse>;
  signInWithGoogle: (credential: string, remember?: boolean) => Promise<AuthResponse>;
  acceptInvitation: (
    token: string,
    proof: { credential: string } | { password: string },
  ) => Promise<AuthResponse>;
  signOut: (options?: { redirectUrl?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function parseStored(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.token || parsed.expiresAt - EXPIRY_MARGIN_MS <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readSession(): StoredSession | null {
  try {
    const found =
      parseStored(sessionStorage.getItem(SESSION_KEY)) ?? parseStored(localStorage.getItem(SESSION_KEY));
    if (!found) {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
    }
    return found;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession | null): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    if (session) {
      const target = session.remember ? localStorage : sessionStorage;
      target.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    /* mode privé / quota */
  }
}

export function requestPasswordReset(email: string): Promise<{ message: string }> {
  return apiFetch("/auth/forgot-password", null, { method: "POST", body: JSON.stringify({ email }) });
}

export function resetPassword(token: string, password: string): Promise<{ message: string }> {
  return apiFetch("/auth/reset-password", null, {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

export function fetchInvitation(token: string): Promise<InvitationInfo> {
  return apiFetch<InvitationInfo>(`/auth/invitation/${encodeURIComponent(token)}`, null);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() => readSession());
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const applySession = useCallback((next: StoredSession | null) => {
    sessionRef.current = next;
    writeSession(next);
    setSession(next);
  }, []);

  useEffect(() => {
    if (!session) return;
    const delay = session.expiresAt - EXPIRY_MARGIN_MS - Date.now();
    const timer = window.setTimeout(() => applySession(null), Math.max(delay, 0));
    return () => window.clearTimeout(timer);
  }, [session, applySession]);

  const getToken = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return null;
    if (current.expiresAt - EXPIRY_MARGIN_MS <= Date.now()) {
      applySession(null);
      return null;
    }
    return current.token;
  }, [applySession]);

  const startSession = useCallback(
    (response: AuthResponse, remember = false) => {
      applySession({
        token: response.access_token,
        expiresAt: Date.now() + response.expires_in * 1000,
        remember,
      });
      return response;
    },
    [applySession],
  );

  const signInWithPassword = useCallback(
    async (identifier: string, password: string, remember: boolean) =>
      startSession(
        await apiFetch<AuthResponse>("/auth/login", null, {
          method: "POST",
          body: JSON.stringify({ identifier, password, remember }),
        }),
        remember,
      ),
    [startSession],
  );

  const signInWithGoogle = useCallback(
    async (credential: string, remember = false) =>
      startSession(
        await apiFetch<AuthResponse>("/auth/google", null, {
          method: "POST",
          body: JSON.stringify({ credential, remember }),
        }),
        remember,
      ),
    [startSession],
  );

  const acceptInvitation = useCallback(
    async (token: string, proof: { credential: string } | { password: string }) =>
      startSession(
        await apiFetch<AuthResponse>("/auth/accept-invitation", null, {
          method: "POST",
          body: JSON.stringify({ token, ...proof }),
        }),
      ),
    [startSession],
  );

  const signOut = useCallback(
    async (options?: { redirectUrl?: string }) => {
      // Déconnexion : aucun écran de chargement. On masque l'application avant de vider la session (sinon un spinner
      // apparaît le temps de la redirection) et on demande à index.html de ne pas afficher son écran de démarrage.
      try {
        sessionStorage.setItem("tip.loggedOut", "1");
      } catch {
        /* stockage indisponible */
      }
      document.getElementById("root")?.style.setProperty("visibility", "hidden");
      // Révocation côté serveur (meilleur effort, sans attendre) : le jeton cesse d'être accepté sur tous les appareils.
      try {
        const current = readSession();
        if (current?.token) {
          void fetch(`${import.meta.env.VITE_API_BASE_URL ?? "/api"}/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${current.token}` },
            keepalive: true,
          }).catch(() => undefined);
        }
      } catch {
        /* ignore */
      }
      applySession(null);
      window.google?.accounts.id.disableAutoSelect();
      window.location.replace(options?.redirectUrl ?? "/");
    },
    [applySession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoaded: true,
      isSignedIn: session !== null,
      getToken,
      signInWithPassword,
      signInWithGoogle,
      acceptInvitation,
      signOut,
    }),
    [session, getToken, signInWithPassword, signInWithGoogle, acceptInvitation, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
