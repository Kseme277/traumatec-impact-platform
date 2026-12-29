import { useTranslation } from "../../../i18n/useTranslation";
import { ALL_ROLES, type RoleUtilisateur } from "../../auth/types";

const ROLE_META: Record<RoleUtilisateur, { icon: string; titleKey: string; descKey: string }> = {
  administrateur: { icon: "fas fa-user-shield", titleKey: "users.roleAdminFull", descKey: "users.roleAdminDesc" },
  support_administratif: { icon: "fas fa-user-cog", titleKey: "users.roleSupport", descKey: "users.roleSupportDesc" },
  controle_procedure: { icon: "fas fa-clipboard-check", titleKey: "users.roleControle", descKey: "users.roleControleDesc" },
  validateur: { icon: "fas fa-check-double", titleKey: "users.roleValidateur", descKey: "users.roleValidateurDesc" },
  preparateur: { icon: "fas fa-user-cog", titleKey: "users.roleSupport", descKey: "users.roleSupportDesc" },
};

interface RoleSelectorProps {
  value: RoleUtilisateur[];
  onChange: (roles: RoleUtilisateur[]) => void;
  disabled?: boolean;
}

export default function RoleSelector({ value, onChange, disabled = false }: RoleSelectorProps) {
  const { t } = useTranslation();

  const toggleRole = (role: RoleUtilisateur) => {
    if (disabled) return;
    const next = value.includes(role) ? value.filter((r) => r !== role) : [...value, role];
    if (next.length === 0) return; // au moins un rôle
    onChange(next);
  };

  return (
    <div>
      {ALL_ROLES.filter((r) => r !== "preparateur").map((role) => {
        const meta = ROLE_META[role];
        const id = `role-${role}`;
        return (
          <div key={role} className="custom-control custom-checkbox mb-3">
            <input
              type="checkbox"
              className="custom-control-input"
              id={id}
              checked={value.includes(role)}
              disabled={disabled}
              onChange={() => toggleRole(role)}
            />
            <label className="custom-control-label" htmlFor={id}>
              <strong>{t(meta.titleKey)}</strong>
              <small className="d-block text-muted font-weight-normal">{t(meta.descKey)}</small>
            </label>
          </div>
        );
      })}
    </div>
  );
}
