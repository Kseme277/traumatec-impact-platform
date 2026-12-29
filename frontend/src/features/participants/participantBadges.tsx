import { useTranslation } from "../../i18n/useTranslation";
import { useRoleLabel } from "./RoleSelect";

export function RoleBadge({ role }: { role: string | null | undefined }) {
  const label = useRoleLabel();
  const color = role === "enseignant" ? "warning" : role === "responsable" ? "primary" : "info";
  return <span className={`badge badge-${color}`}>{label(role)}</span>;
}

export function PaymentBadge({ status }: { status: string | null | undefined }) {
  const { t } = useTranslation();
  const s = status || "not_required";
  const color = s === "paid" ? "success" : s === "pending" ? "warning" : "secondary";
  const key = s === "paid" ? "pm.paymentPaid" : s === "pending" ? "pm.paymentPending" : "pm.paymentNot_required";
  return <span className={`badge badge-${color}`}>{t(key)}</span>;
}
