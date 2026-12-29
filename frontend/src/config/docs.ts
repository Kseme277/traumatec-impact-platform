/** Lien externe « Documentation » (nouvel onglet). Vide = lien masqué. */
export const DOCS_URL: string = (import.meta.env.VITE_DOCS_URL ?? "").trim();

export function isDocsConfigured(): boolean {
  return DOCS_URL.length > 0;
}
