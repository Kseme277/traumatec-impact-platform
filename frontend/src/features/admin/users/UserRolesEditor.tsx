import { useAuth } from "../../../context/AuthContext";
import { useState } from "react";
import { updateUserRoles } from "../../../api/users";
import { getApiToken } from "../../../lib/apiToken";
import { useTranslation } from "../../../i18n/useTranslation";
import { normalizeRoles, type RoleUtilisateur, type Utilisateur } from "../../auth/types";
import { confirmAction, showError, showSuccess } from "../../../lib/swal";
import RoleSelector from "./RoleSelector";

interface UserRolesEditorProps {
  user: Utilisateur;
  disabled?: boolean;
  onUpdated: (user: Utilisateur) => void;
}

export default function UserRolesEditor({ user, disabled = false, onUpdated }: UserRolesEditorProps) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [roles, setRoles] = useState<RoleUtilisateur[]>(normalizeRoles(user.roles, user.role));
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    const confirmed = await confirmAction({
      title: t("confirm.saveRolesTitle"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
    });
    if (!confirmed.isConfirmed) return;
    setIsSaving(true);
    try {
      const token = await getApiToken(getToken);
      const updated = await updateUserRoles(token, user.id, roles);
      onUpdated(updated);
      await showSuccess(t("users.rolesUpdated"));
    } catch (err) {
      await showError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <RoleSelector value={roles} onChange={setRoles} disabled={disabled || isSaving} />
      <button type="button" className="btn btn-tip btn-sm mt-2" disabled={disabled || isSaving} onClick={() => void handleSave()}>
        {isSaving ? t("common.saving") : t("users.saveRoles")}
      </button>
    </div>
  );
}
