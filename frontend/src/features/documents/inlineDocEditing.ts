/**
 * Édition en place sur le rendu docx-preview : association paragraphes rendus <-> blocs du backend
 * (via alignBlocks), lecture / écriture du texte d'un paragraphe sans toucher à la mise en forme.
 */
import { alignBlocksDetailed, type AlignBlock } from "./alignBlocks";

export interface DocBinding {
  el: HTMLElement;
  /** Un paragraphe rendu peut refléter plusieurs blocs (ex. en-tête « première page » + « par défaut »). */
  ids: string[];
}

export interface BindResult {
  bindings: DocBinding[];
  /** Blocs du corps de document retrouvés dans le rendu. */
  matchedBodyBlocks: number;
  totalBodyBlocks: number;
}

export const TIP_IDS_ATTR = "data-tip-ids";

const TAB_CHAR = "\u2003"; // docx-preview rend <w:tab/> par une cadratin

/** Texte d'un paragraphe rendu, au format des blocs du backend (tabulation = \t, saut de ligne = \n). */
export function paragraphText(el: HTMLElement): string {
  let out = "";
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out += (child.nodeValue ?? "").replace(/\u2003/g, "\t");
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = (child as HTMLElement).tagName;
        if (tag === "BR") out += "\n";
        else walk(child);
      }
    });
  };
  walk(el);
  return out;
}

/**
 * Remplace le texte d'un paragraphe : le premier passage de texte porte tout le contenu (donc sa mise en forme),
 * les autres passages sont vidés ; images, signets et structure sont conservés.
 */
export function setParagraphText(el: HTMLElement, text: string): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  el.querySelectorAll("br").forEach((br) => br.remove());

  let host = nodes.find((n) => (n.nodeValue ?? "").replace(/[\s\u2003\u00a0]+/g, "") !== "") ?? nodes[0];
  if (!host) {
    const span = document.createElement("span");
    host = document.createTextNode("");
    span.appendChild(host);
    el.appendChild(span);
  }
  for (const n of nodes) if (n !== host) n.nodeValue = "";

  const parts = text.replace(/\t/g, TAB_CHAR).split("\n");
  host.nodeValue = parts[0];
  let anchor: Node = host;
  for (let i = 1; i < parts.length; i += 1) {
    const br = document.createElement("br");
    const tx = document.createTextNode(parts[i]);
    anchor.parentNode?.insertBefore(br, anchor.nextSibling);
    br.parentNode?.insertBefore(tx, br.nextSibling);
    anchor = tx;
  }
}

function partOf(id: string): string {
  return id.split(":")[0];
}

function zoneOf(id: string): "body" | "hdr" | "ftr" {
  const part = partOf(id);
  if (part.startsWith("hdr")) return "hdr";
  if (part.startsWith("ftr")) return "ftr";
  return "body";
}

/** Associe les paragraphes du rendu aux blocs (corps, tableaux, en-têtes, pieds de page). */
export function bindDocument(root: HTMLElement, blocks: AlignBlock[]): BindResult {
  const bindings = new Map<HTMLElement, string[]>();
  const add = (el: HTMLElement, id: string) => {
    const list = bindings.get(el) ?? [];
    if (!list.includes(id)) list.push(id);
    bindings.set(el, list);
  };

  // Corps : tous les <p> des <article> dans l'ordre du document (tableaux compris).
  const bodyBlocks = blocks.filter((b) => zoneOf(b.id) === "body");
  const bodyEls = Array.from(root.querySelectorAll<HTMLElement>("article p")).filter(
    (p) => !p.closest("header, footer"),
  );
  const body = alignBlocksDetailed(bodyEls.map(paragraphText), bodyBlocks);
  bodyEls.forEach((el, i) => {
    const bi = body.matches[i];
    if (bi !== null) add(el, bodyBlocks[bi].id);
  });

  // En-têtes / pieds : chaque conteneur est aligné sur chaque partie du document ; les meilleures parties gagnent.
  for (const zone of ["hdr", "ftr"] as const) {
    const parts = new Map<string, AlignBlock[]>();
    for (const b of blocks) {
      if (zoneOf(b.id) !== zone) continue;
      const key = partOf(b.id);
      parts.set(key, [...(parts.get(key) ?? []), b]);
    }
    if (parts.size === 0) continue;
    const containers = root.querySelectorAll<HTMLElement>(zone === "hdr" ? "header" : "footer");
    containers.forEach((container) => {
      const els = Array.from(container.querySelectorAll<HTMLElement>("p"));
      const texts = els.map(paragraphText);
      const results = [...parts.values()].map((list) => ({ list, res: alignBlocksDetailed(texts, list) }));
      const best = Math.max(...results.map((r) => r.res.matched));
      if (best === 0) return;
      for (const { list, res } of results) {
        if (res.matched !== best) continue;
        els.forEach((el, i) => {
          const bi = res.matches[i];
          if (bi !== null) add(el, list[bi].id);
        });
      }
    });
  }

  return {
    bindings: [...bindings].map(([el, ids]) => ({ el, ids })),
    matchedBodyBlocks: body.matched,
    totalBodyBlocks: bodyBlocks.filter((b) => b.text.trim() !== "").length,
  };
}
