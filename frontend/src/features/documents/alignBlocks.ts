/**
 * Alignement paragraphes rendus (docx-preview) <-> blocs de texte du backend.
 *
 * Fonction pure (aucun accès DOM) : on compare des textes normalisés, dans l'ordre du document.
 * 1. Plus longue sous-suite commune (LCS) sur les textes normalisés identiques : robuste aux doublons
 *    ("1", "2", "3" répétés dans des tableaux) et aux paragraphes que le rendu ne montre pas.
 * 2. Passes « floues » dans les intervalles entre deux ancres : texte proche (inclusion / préfixe commun),
 *    pour les paragraphes que le rendu découpe ou complète (champs, tabulations).
 * Un paragraphe ou un bloc sans correspondance reste simplement non aligné (modifiable via le panneau).
 */

export interface AlignBlock {
  id: string;
  text: string;
}

/** Normalisation de comparaison : espaces/tabulations/insécables fusionnés, apostrophes et casse unifiés. */
export function normalizeText(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[\s\u00a0\u2000-\u200b\u202f\u205f\u3000\ufeff]+/g, " ")
    .trim()
    .toLowerCase();
}

function squash(s: string): string {
  return s.replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Deux textes normalisés sont-ils « le même paragraphe » à une mise en forme / un champ près ? */
export function similarText(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const sa = squash(a);
  const sb = squash(b);
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  const [short, long] = sa.length <= sb.length ? [sa, sb] : [sb, sa];
  if (short.length >= 4 && long.includes(short) && short.length / long.length >= 0.5) return true;
  let p = 0;
  while (p < short.length && short[p] === long[p]) p += 1;
  return p >= 12 && p / short.length >= 0.6;
}

const MAX_LCS_CELLS = 16_000_000;

/** Paires [indexDom, indexBloc] des textes strictement égaux, strictement croissantes. */
function lcsPairs(dom: string[], blocks: string[]): [number, number][] {
  const n = dom.length;
  const m = blocks.length;
  const pairs: [number, number][] = [];
  if (n === 0 || m === 0) return pairs;

  if (n * m > MAX_LCS_CELLS) {
    // Document énorme : repli glouton avec fenêtre de recherche.
    let bi = 0;
    for (let di = 0; di < n; di += 1) {
      const limit = Math.min(m, bi + 40);
      for (let k = bi; k < limit; k += 1) {
        if (blocks[k] === dom[di]) {
          pairs.push([di, k]);
          bi = k + 1;
          break;
        }
      }
    }
    return pairs;
  }

  const w = m + 1;
  const table = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * w + j] =
        dom[i] === blocks[j]
          ? table[(i + 1) * w + j + 1] + 1
          : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (dom[i] === blocks[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * w + j] >= table[i * w + j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

export interface AlignResult {
  /** Pour chaque paragraphe rendu : index du bloc associé, ou null. */
  matches: (number | null)[];
  /** Nombre de paragraphes alignés. */
  matched: number;
}

/**
 * @param domTexts textes bruts des paragraphes rendus, dans l'ordre du document
 * @param blocks   blocs du backend, dans l'ordre du document
 */
export function alignBlocksDetailed(domTexts: string[], blocks: AlignBlock[]): AlignResult {
  const matches: (number | null)[] = new Array(domTexts.length).fill(null);

  // Seuls les paragraphes non vides participent (le backend n'expose que du texte non vide).
  const domIdx: number[] = [];
  const domNorm: string[] = [];
  domTexts.forEach((t, i) => {
    const n = normalizeText(t);
    if (n) {
      domIdx.push(i);
      domNorm.push(n);
    }
  });
  const blockIdx: number[] = [];
  const blockNorm: string[] = [];
  blocks.forEach((b, i) => {
    const n = normalizeText(b.text);
    if (n) {
      blockIdx.push(i);
      blockNorm.push(n);
    }
  });

  const anchors = lcsPairs(domNorm, blockNorm);
  const link = (d: number, b: number) => {
    matches[domIdx[d]] = blockIdx[b];
  };
  for (const [d, b] of anchors) link(d, b);

  // Passes floues dans chaque intervalle entre ancres.
  const bounds: [number, number][] = [[-1, -1], ...anchors, [domNorm.length, blockNorm.length]];
  for (let a = 0; a < bounds.length - 1; a += 1) {
    const [d0, b0] = bounds[a];
    const [d1, b1] = bounds[a + 1];
    let cursor = b0 + 1;
    for (let d = d0 + 1; d < d1; d += 1) {
      for (let b = cursor; b < b1; b += 1) {
        if (similarText(domNorm[d], blockNorm[b])) {
          link(d, b);
          cursor = b + 1;
          break;
        }
      }
    }
  }

  return { matches, matched: matches.filter((m) => m !== null).length };
}

export function alignBlocks(domTexts: string[], blocks: AlignBlock[]): (number | null)[] {
  return alignBlocksDetailed(domTexts, blocks).matches;
}
