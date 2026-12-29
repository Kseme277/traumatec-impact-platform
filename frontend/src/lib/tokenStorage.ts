/** Clés legacy où des jetons ne doivent jamais persister. */
const LEGACY_AUTH_KEYS = [
  "traumatec_access_token",
  "access_token",
  "auth_token",
  "token",
  "jwt",
  "id_token",
  "refresh_token",
] as const;

/** Supprime d'éventuels jetons laissés par d'anciennes versions (XSS / persistance). */
export function purgeLegacyAuthTokens(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_AUTH_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    /* quota / mode privé */
  }
}
