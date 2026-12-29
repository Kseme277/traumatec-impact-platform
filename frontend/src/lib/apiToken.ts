import type { useAuth } from "../context/AuthContext";

type GetTokenFn = ReturnType<typeof useAuth>["getToken"];

/** Jeton de session TIP pour les appels API (conservé en sessionStorage par AuthProvider). */
export async function getApiToken(getToken: GetTokenFn): Promise<string | null> {
  return getToken();
}
