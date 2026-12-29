import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { checkInvitationEmail } from "../../../api/users";
import { useTranslation } from "../../../i18n/useTranslation";
import { normalizeRoles, type RoleUtilisateur, type UtilisateurCreatePayload } from "../../auth/types";
import RoleSelector from "./RoleSelector";
import { confirmAction } from "../../../lib/swal";

interface UtilisateurFormProps {
  initial?: UtilisateurCreatePayload;
  isSubmitting?: boolean;
  submitLabel?: string;
  onSubmit: (payload: UtilisateurCreatePayload) => Promise<void>;
  onCancel?: () => void;
}

export default function UtilisateurForm({
  initial = { email: "", nom: "", prenom: "", roles: ["support_administratif"] },
  isSubmitting = false,
  submitLabel,
  onSubmit,
  onCancel,
}: UtilisateurFormProps) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [form, setForm] = useState<UtilisateurCreatePayload>({
    ...initial,
    roles: normalizeRoles(initial.roles, initial.role ?? "support_administratif"),
  });
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [emailBlocked, setEmailBlocked] = useState(false);

  const selectedRoles = normalizeRoles(form.roles, form.role);

  const handleRolesChange = (roles: RoleUtilisateur[]) => {
    setForm((current) => ({ ...current, role: undefined, roles }));
  };

  useEffect(() => {
    const value = form.email.trim();
    if (!value.includes("@")) {
      setEmailHint(null);
      setEmailBlocked(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const token = await getToken();
          const check = await checkInvitationEmail(token, value);
          setEmailBlocked(!check.can_create);
          if (check.message) {
            setEmailHint(check.message);
          } else {
            setEmailHint(t("users.emailOAuthHint"));
          }
        } catch {
          setEmailHint(null);
          setEmailBlocked(false);
        }
      })();
    }, 450);

    return () => window.clearTimeout(timer);
  }, [form.email, getToken, t]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (emailBlocked) return;
    const roles = normalizeRoles(form.roles, form.role);
    const payload = { ...form, roles, role: roles[0] };
    const confirmed = await confirmAction({
      title: t("confirm.createUserTitle"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
    });
    if (!confirmed.isConfirmed) return;
    await onSubmit(payload);
  };

  const resolvedSubmitLabel = submitLabel ?? t("users.createInvite");

  return (
    <form onSubmit={handleSubmit} className="form-horizontal">
      <div className="form-group row mb-4">
        <label className="col-sm-3 col-form-label">
          {t("common.firstName")} <span className="required-mark">*</span>
        </label>
        <div className="col-sm-9">
          <input
            className="form-control"
            required
            value={form.prenom}
            onChange={(e) => setForm({ ...form, prenom: e.target.value })}
            placeholder={t("common.firstName")}
          />
        </div>
      </div>
      <div className="form-group row mb-4">
        <label className="col-sm-3 col-form-label">
          {t("common.lastName")} <span className="required-mark">*</span>
        </label>
        <div className="col-sm-9">
          <input
            className="form-control"
            required
            value={form.nom}
            onChange={(e) => setForm({ ...form, nom: e.target.value })}
            placeholder={t("common.lastName")}
          />
        </div>
      </div>

      <div className="form-group row mb-4">
        <label className="col-sm-3 col-form-label">
          {t("common.email")} <span className="required-mark">*</span>
        </label>
        <div className="col-sm-9">
          <input
            className={`form-control ${emailBlocked ? "is-invalid" : ""}`}
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder={t("users.emailOAuthPlaceholder")}
          />
          {emailHint && (
            <small role="status" className={`form-text ${emailBlocked ? "text-danger" : "text-muted"}`}>
              {emailHint}
            </small>
          )}
        </div>
      </div>

      <div className="form-group row mb-4">
        <label className="col-sm-3 col-form-label">
          {t("users.rolesLabel")} <span className="required-mark">*</span>
        </label>
        <div className="col-sm-9 pt-2">
          <RoleSelector value={selectedRoles} onChange={handleRolesChange} disabled={isSubmitting} />
        </div>
      </div>

      <div className="text-right border-top pt-4">
        {onCancel && (
          <button type="button" className="btn btn-default mr-2" onClick={onCancel} disabled={isSubmitting}>
            {t("common.cancel")}
          </button>
        )}
        <button type="submit" className="btn btn-success" disabled={isSubmitting || emailBlocked || selectedRoles.length === 0}>
          {isSubmitting ? t("common.sending") : resolvedSubmitLabel}
        </button>
      </div>
    </form>
  );
}
