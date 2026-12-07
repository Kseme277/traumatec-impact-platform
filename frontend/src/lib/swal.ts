import Swal from "sweetalert2";

const brandColor = "#465fff";

export async function confirmAction(options: {
  title: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  icon?: "warning" | "question" | "info";
}) {
  return Swal.fire({
    title: options.title,
    text: options.text,
    icon: options.icon ?? "question",
    showCancelButton: true,
    confirmButtonColor: brandColor,
    cancelButtonColor: "#667085",
    confirmButtonText: options.confirmText ?? "Confirmer",
    cancelButtonText: options.cancelText ?? "Annuler",
    reverseButtons: true,
    focusCancel: true,
  });
}

export async function promptComment(options: {
  title: string;
  text?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
  required?: boolean;
}) {
  const result = await Swal.fire({
    title: options.title,
    text: options.text,
    input: "textarea",
    inputPlaceholder: options.placeholder ?? "",
    inputAttributes: { "aria-label": options.placeholder ?? "" },
    showCancelButton: true,
    confirmButtonColor: brandColor,
    cancelButtonColor: "#667085",
    confirmButtonText: options.confirmText ?? "Confirmer",
    cancelButtonText: options.cancelText ?? "Annuler",
    reverseButtons: true,
    focusCancel: true,
    preConfirm: (value) => {
      const trimmed = String(value ?? "").trim();
      if (options.required !== false && !trimmed) {
        Swal.showValidationMessage(options.placeholder ?? "Required");
        return false;
      }
      return trimmed;
    },
  });
  return {
    isConfirmed: result.isConfirmed,
    value: result.isConfirmed ? String(result.value ?? "").trim() : "",
  };
}

export function showSuccess(title: string, text?: string) {
  return Swal.fire({
    title,
    text,
    icon: "success",
    confirmButtonColor: brandColor,
    confirmButtonText: "OK",
  });
}

export function showWarning(title: string, text?: string) {
  return Swal.fire({
    title,
    text,
    icon: "warning",
    confirmButtonColor: brandColor,
    confirmButtonText: "OK",
  });
}

export function showError(title: string, text?: string) {
  return Swal.fire({
    title,
    text,
    icon: "error",
    confirmButtonColor: brandColor,
    confirmButtonText: "Fermer",
  });
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Modale « informations manquantes » : liste des champs + action pour les compléter. */
export function showMissingInfo(options: {
  title: string;
  description?: string;
  items: string[];
  confirmText: string;
  cancelText: string;
}) {
  const list = options.items
    .map((item) => `<li style="margin:4px 0">${escapeHtml(item)}</li>`)
    .join("");
  return Swal.fire({
    title: options.title,
    icon: "warning",
    html:
      (options.description
        ? `<p style="margin:0 0 12px;color:#667085">${escapeHtml(options.description)}</p>`
        : "") + `<ul style="text-align:left;margin:0 auto;max-width:420px;padding-left:20px;list-style:disc">${list}</ul>`,
    showCancelButton: true,
    confirmButtonColor: brandColor,
    cancelButtonColor: "#667085",
    confirmButtonText: options.confirmText,
    cancelButtonText: options.cancelText,
    reverseButtons: true,
  });
}
