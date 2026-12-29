import type { ApexOptions } from "apexcharts";

/** Palette AdminLTE pleine (voir lib/statColors.ts) : bleu info, vert, jaune, rouge, violet, orange, teal. */
export const CHART_PALETTE = ["#17a2b8", "#28a745", "#ffc107", "#dc3545", "#6f42c1", "#fd7e14", "#20c997", "#0D416B"];

export const CHART_COLORS = {
  success: "#28a745",
  warning: "#ffc107",
  danger: "#dc3545",
  info: "#17a2b8",
  purple: "#6f42c1",
  orange: "#fd7e14",
  teal: "#20c997",
  navy: "#0D416B",
  ao: "#95C125",
  primary: "#487a91",
  grid: "#e5e7eb",
} as const;

/** Thème courant : paramètre explicite, sinon classe dark-mode de <body> (AdminLTE). */
function resolveDark(isDark?: boolean): boolean {
  if (typeof isDark === "boolean") return isDark;
  return typeof document !== "undefined" && document.body.classList.contains("dark-mode");
}

export function apexThemeOptions(isDark?: boolean): Pick<ApexOptions, "theme" | "tooltip"> {
  const mode = resolveDark(isDark) ? "dark" : "light";
  return {
    theme: { mode, palette: "palette1" },
    tooltip: { theme: mode },
  };
}

export function chartMutedTextColor(isDark?: boolean): string {
  return resolveDark(isDark) ? "#adb5bd" : "#6c757d";
}

export function chartPrimaryTextColor(isDark?: boolean): string {
  return resolveDark(isDark) ? "#f8f9fa" : "#343a40";
}

export function chartGridColor(isDark?: boolean): string {
  return resolveDark(isDark) ? "#454d55" : CHART_COLORS.grid;
}
