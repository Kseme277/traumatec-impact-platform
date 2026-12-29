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
  signInWithGoogle: (credential: string) => Promise<AuthResponse>;
  acceptInvitation: (token: string, credential: string) => Promise<AuthResponse>;
  signOut: (options?: { redirectUrl?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.token || parsed.expiresAt - EXPIRY_MARGIN_MS <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession | null): void {
  try {
    if (session) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    /* mode privé / quota */
  }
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
    (response: AuthResponse) => {
      applySession({
        token: response.access_token,
        expiresAt: Date.now() + response.expires_in * 1000,
      });
      return response;
    },
    [applySession],
  );

  const signInWithGoogle = useCallback(
    async (credential: string) =>
      startSession(
        await apiFetch<AuthResponse>("/auth/google", null, {
          method: "POST",
          body: JSON.stringify({ credential }),
        }),
      ),
    [startSession],
  );

  const acceptInvitation = useCallback(
    async (token: string, credential: string) =>
      startSession(
        await apiFetch<AuthResponse>("/auth/accept-invitation", null, {
          method: "POST",
          body: JSON.stringify({ token, credential }),
        }),
      ),
    [startSession],
  );

  const signOut = useCallback(
    async (options?: { redirectUrl?: string }) => {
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
      signInWithGoogle,
      acceptInvitation,
      signOut,
    }),
    [session, getToken, signInWithGoogle, acceptInvitation, signOut],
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
