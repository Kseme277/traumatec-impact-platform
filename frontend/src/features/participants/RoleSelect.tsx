import { useTranslation } from "../../i18n/useTranslation";
import type { RegistrationRole } from "../../api/registration";

export function roleLabelKey(role: string | null | undefined): string {
  if (role === "enseignant") return "registration.roleEnseignant";
  if (role === "responsable") return "registration.roleResponsable";
  return "registration.roleApprenant";
}

export function useRoleLabel() {
  const { t } = useTranslation();
  return (role: string | null | undefined) => t(roleLabelKey(role));
}

interface Props {
  id?: string;
  value: RegistrationRole;
  onChange: (value: RegistrationRole) => void;
}

export default function RoleSelect({ id, value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <select id={id} className="form-control" value={value} onChange={(e) => onChange(e.target.value as RegistrationRole)}>
      <option value="apprenant">{t("registration.roleApprenant")}</option>
      <option value="enseignant">{t("registration.roleEnseignant")}</option>
      <option value="responsable">{t("registration.roleResponsable")}</option>
    </select>
  );
}
