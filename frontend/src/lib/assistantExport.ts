import type { AssistantData } from "../api/assistant";

export interface ExportLabels {
  filters: string;
  noFilters: string;
  generatedOn: string;
  footer: string;
  popupBlocked: string;
}

function cellText(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Neutralise les formules tableur (= + - @ ...) en préfixant une apostrophe. */
function csvCell(value: string | number | null | undefined): string {
  let text = cellText(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsv(data: AssistantData): string {
  const header = data.columns.map((c) => csvCell(c.label)).join(";");
  const lines = data.rows.map((row) => data.columns.map((c) => csvCell(row[c.key])).join(";"));
  return `\uFEFF${[header, ...lines].join("\r\n")}\r\n`;
}

function slug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "export"
  );
}

export function downloadCsv(data: AssistantData): void {
  const blob = new Blob([buildCsv(data)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tip-${slug(data.title)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildPrintHtml(data: AssistantData, labels: ExportLabels, localeTag: string): string {
  const logo = `${window.location.origin}/images/logo/tip-logo.svg`;
  const generated = labels.generatedOn.replace("{date}", new Date().toLocaleString(localeTag));
  const filterEntries = Object.entries(data.filters ?? {});
  const filters = filterEntries.length
    ? filterEntries.map(([k, v]) => `<span class="chip"><b>${escapeHtml(k)}</b> : ${escapeHtml(v)}</span>`).join("")
    : `<span class="chip">${escapeHtml(labels.noFilters)}</span>`;
  const head = data.columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
  const body = data.rows
    .map((row) => `<tr>${data.columns.map((c) => `<td>${escapeHtml(cellText(row[c.key]))}</td>`).join("")}</tr>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(data.title)}</title>
<style>
@page { size: A4 landscape; margin: 14mm 12mm 16mm; }
* { box-sizing: border-box; }
body { font-family: "Source Sans Pro", Arial, Helvetica, sans-serif; color: #212529; font-size: 11px; margin: 0; }
header { display: flex; align-items: center; border-bottom: 3px solid #487a91; padding-bottom: 8px; margin-bottom: 10px; }
.logo { width: 52px; height: 52px; border-radius: 50%; background: #487a91; display: flex; align-items: center; justify-content: center; margin-right: 12px; flex: none; }
.logo img { width: 34px; height: 34px; object-fit: contain; }
h1 { font-size: 18px; margin: 0; color: #487a91; }
.meta { color: #6c757d; font-size: 10px; margin-top: 2px; }
.filters { margin: 0 0 10px; }
.chip { display: inline-block; background: #e9f1f4; color: #2f5566; border-radius: 10px; padding: 2px 8px; margin: 0 4px 4px 0; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { background: #487a91; color: #fff; text-align: left; padding: 5px 6px; font-size: 10.5px; }
td { padding: 4px 6px; border-bottom: 1px solid #dee2e6; vertical-align: top; }
tr { page-break-inside: avoid; }
tbody tr:nth-child(even) td { background: #f6f9fa; }
footer { position: fixed; bottom: 0; left: 0; right: 0; border-top: 1px solid #dee2e6; padding-top: 4px; color: #6c757d; font-size: 9px; display: flex; justify-content: space-between; }
@media print { th { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .logo, .chip, tbody tr:nth-child(even) td { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style></head><body>
<header><div class="logo"><img src="${escapeHtml(logo)}" alt=""></div>
<div><h1>${escapeHtml(data.title)}</h1><div class="meta">${escapeHtml(generated)} &middot; ${data.total} ${data.truncated ? `(${data.rows.length} affichées)` : ""}</div></div></header>
<div class="filters"><b>${escapeHtml(labels.filters)} :</b> ${filters}</div>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
<footer><span>${escapeHtml(labels.footer)}</span><span>${escapeHtml(generated)}</span></footer>
</body></html>`;
}

/** Vue imprimable dans un iframe caché, puis window.print() (« Enregistrer en PDF »). */
export function printAsPdf(data: AssistantData, labels: ExportLabels, localeTag: string): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    window.alert(labels.popupBlocked);
    return;
  }
  doc.open();
  doc.write(buildPrintHtml(data, labels, localeTag));
  doc.close();
  const cleanup = () => window.setTimeout(() => iframe.remove(), 1000);
  const run = () => {
    win.focus();
    win.addEventListener("afterprint", cleanup, { once: true });
    win.print();
  };
  // laisser le temps au logo de charger
  const img = doc.querySelector("img");
  if (img && !img.complete) {
    img.addEventListener("load", run, { once: true });
    img.addEventListener("error", run, { once: true });
  } else {
    window.setTimeout(run, 50);
  }
  window.setTimeout(() => iframe.isConnected && iframe.remove(), 5 * 60 * 1000);
}
