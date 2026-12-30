#!/usr/bin/env node
// Exporte la documentation intégrée (frontend/src/config/docsContent.ts) en Markdown :
//   node scripts/export-docs.mjs   →   docs/GUIDE_UTILISATEUR.md  et  docs/USER_GUIDE.md
// Source unique : le contenu de la page Documentation de l'application.
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(new URL("..", import.meta.url).pathname);
const require = createRequire(join(root, "frontend", "package.json"));
const esbuild = require("esbuild");

const out = join(mkdtempSync(join(tmpdir(), "tip-docs-")), "docs.mjs");
esbuild.buildSync({ entryPoints: [join(root, "frontend/src/config/docsContent.ts")], bundle: true, format: "esm", outfile: out, logLevel: "silent" });
const { DOC_MODULES, ROLE_LABELS } = await import(pathToFileURL(out).href);

const T = {
  fr: { title: "Guide utilisateur — Processing Support Platform", intro: "Ce guide est généré depuis la page **Documentation** de l'application (menu Documentation), qui propose en plus des visites guidées interactives. Ne le modifiez pas à la main : éditez `frontend/src/config/docsContent.ts` puis relancez `node scripts/export-docs.mjs`.", roles: "Concerne", everyone: "tous les rôles", toc: "Sommaire" },
  en: { title: "User guide — Processing Support Platform", intro: "This guide is generated from the application's **Documentation** page (Documentation menu), which also offers interactive guided tours. Do not edit it by hand: edit `frontend/src/config/docsContent.ts` then run `node scripts/export-docs.mjs` again.", roles: "For", everyone: "all roles", toc: "Contents" },
};

const cell = (s) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function block(b, l) {
  switch (b.type) {
    case "p": return `${b.text[l]}\n`;
    case "steps": return b.items.map((i, n) => `${n + 1}. ${i[l]}`).join("\n") + "\n";
    case "list": return b.items.map((i) => `- ${i[l]}`).join("\n") + "\n";
    case "tip": return `> 💡 ${b.text[l]}\n`;
    case "warn": return `> ⚠️ ${b.text[l]}\n`;
    case "info": return `> ℹ️ ${b.text[l]}\n`;
    case "table": {
      const head = `| ${b.head.map((h) => cell(h[l])).join(" | ")} |`;
      const sep = `| ${b.head.map(() => "---").join(" | ")} |`;
      const rows = b.rows.map((r) => `| ${r.map((c) => cell(c[l])).join(" | ")} |`);
      return [head, sep, ...rows].join("\n") + "\n";
    }
    default: return "";
  }
}

// Même règle que les ancres GitHub : minuscules, lettres (accents gardés), chiffres et tirets.
const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");

for (const [l, file] of [["fr", "GUIDE_UTILISATEUR.md"], ["en", "USER_GUIDE.md"]]) {
  const t = T[l];
  const lines = [`# ${t.title}`, "", t.intro, "", `## ${t.toc}`, ""];
  for (const m of DOC_MODULES) lines.push(`- [${m.title[l]}](#${slug(m.title[l])}) — ${m.summary[l]}`);
  for (const m of DOC_MODULES) {
    const roles = m.roles.length ? m.roles.map((r) => ROLE_LABELS[r][l]).join(", ") : t.everyone;
    lines.push("", `## ${m.title[l]}`, "", `*${t.roles} : ${roles}*`, "", m.summary[l], "");
    for (const s of m.sections) {
      lines.push(`### ${s.title[l]}`, "");
      for (const b of s.blocks) lines.push(block(b, l));
    }
  }
  writeFileSync(join(root, "docs", file), lines.join("\n") + "\n");
  console.log("écrit : docs/" + file);
}
