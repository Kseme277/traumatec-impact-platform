/** Adresse de base à encoder dans les QR codes destinés à un autre appareil (téléphone). */

declare const __LAN_HOST__: string;

const STORAGE_KEY = "tip.publicBaseUrl";

export function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

function clean(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** Priorité : adresse saisie par l'utilisateur > VITE_PUBLIC_URL > IP du réseau local (si on est sur localhost) > origine courante. */
export function getPublicBaseUrl(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return clean(saved);
  } catch {
    /* stockage indisponible */
  }
  const fromEnv = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  if (fromEnv) return clean(fromEnv);
  const { protocol, hostname, port, origin } = window.location;
  if (isLocalHostname(hostname) && typeof __LAN_HOST__ === "string" && __LAN_HOST__) {
    return `${protocol}//${__LAN_HOST__}${port ? `:${port}` : ""}`;
  }
  return origin;
}

export function setPublicBaseUrl(url: string): void {
  try {
    if (url.trim()) localStorage.setItem(STORAGE_KEY, clean(url));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* stockage indisponible */
  }
}

/** Vrai si un téléphone ne pourra pas ouvrir cette adresse (localhost = le téléphone lui-même). */
export function isUnreachableFromPhone(baseUrl: string): boolean {
  try {
    return isLocalHostname(new URL(baseUrl).hostname);
  } catch {
    return true;
  }
}

/** La caméra du navigateur exige HTTPS (sauf localhost). */
export function needsHttpsForCamera(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl);
    return u.protocol === "http:" && !isLocalHostname(u.hostname);
  } catch {
    return false;
  }
}
