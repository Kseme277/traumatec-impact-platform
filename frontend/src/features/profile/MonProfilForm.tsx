import { FormEvent, useEffect, useState } from "react";
import Card from "../../components/adminlte/Card";
import UserAvatar from "../../components/auth/UserAvatar";
import { useAuth } from "../../context/AuthContext";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import { changePassword, updateMe } from "../../api/users";
import { ApiError } from "../../api/client";
import { roleLabel } from "../auth/types";
import { showError, showSuccess } from "../../lib/swal";

const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

function formatDate(value: string | null | undefined, localeTag: string, withTime = false) {
  if (!value) return null;
  return new Date(value).toLocaleString(localeTag, {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row py-2 border-bottom">
      <div className="col-sm-4 text-muted">{label}</div>
      <div className="col-sm-8">{children}</div>
    </div>
  );
}

export default function MonProfilForm() {
  const { t, locale, localeTag, setLocale } = useTranslation();
  const { getToken } = useAuth();
  const { tipUser, refreshProfile } = useTipAuth();
  const [form, setForm] = useState({
    prenom: "",
    nom: "",
    username: "",
    phone: "",
    job_title: "",
    organisation: "",
  });
  const [saving, setSaving] = useState(false);
  const [pwd, setPwd] = useState({ current: "", next: "", confirm: "" });
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (tipUser) {
      setForm({
        prenom: tipUser.prenom,
        nom: tipUser.nom,
        username: tipUser.username ?? "",
        phone: tipUser.phone ?? "",
        job_title: tipUser.job_title ?? "",
        organisation: tipUser.organisation ?? "",
      });
    }
  }, [tipUser]);

  if (!tipUser) return null;

  const hasPassword = tipUser.has_password !== false;
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.prenom.trim() || !form.nom.trim()) {
      await showError(t("common.required"), t("profile.requiredFields"));
      return;
    }
    setSaving(true);
    try {
      const token = await getToken();
      await updateMe(token, {
        prenom: form.prenom.trim(),
        nom: form.nom.trim(),
        username: form.username.trim() || null,
        phone: form.phone.trim() || null,
        job_title: form.job_title.trim() || null,
        organisation: form.organisation.trim() || null,
      });
      await refreshProfile();
      setSaving(false);
      await showSuccess(t("profile.updateSuccess"), t("profile.updateSuccessDesc"));
    } catch (err) {
      await showError(
        t("profile.saveFailed"),
        err instanceof ApiError ? err.message : t("common.unknownError"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPwdError(null);
    if (hasPassword && !pwd.current) return setPwdError(t("profile.currentRequired"));
    if (!PASSWORD_RE.test(pwd.next)) return setPwdError(t("profile.passwordRuleError"));
    if (pwd.next !== pwd.confirm) return setPwdError(t("profile.passwordMismatch"));
    setPwdSaving(true);
    try {
      const token = await getToken();
      await changePassword(token, {
        ...(hasPassword ? { current_password: pwd.current } : {}),
        new_password: pwd.next,
      });
      setPwd({ current: "", next: "", confirm: "" });
      await refreshProfile();
      setPwdSaving(false);
      await showSuccess(t("profile.passwordChanged"));
    } catch (err) {
      setPwdError(err instanceof ApiError ? err.message : t("common.unknownError"));
    } finally {
      setPwdSaving(false);
    }
  };

  const roles = tipUser.roles?.length ? tipUser.roles : [tipUser.role];
  const methods = [
    tipUser.has_google ? t("profile.methodGoogle") : null,
    hasPassword ? t("profile.methodPassword") : null,
  ].filter(Boolean) as string[];

  return (
    <div className="row">
      <div className="col-lg-8">
        <form onSubmit={handleSubmit}>
          <Card
            title={t("profile.personalInfo")}
            className="mb-4"
            bodyClassName="p-4"
            footer={
              <button type="submit" className="btn btn-tip" disabled={saving}>
                {saving ? t("common.saving") : t("common.save")}
              </button>
            }
          >
            <div className="d-flex align-items-center mb-4">
              <UserAvatar size="xl" className="mr-4" />
              <div>
                <div className="h5 mb-0">
                  {tipUser.prenom} {tipUser.nom}
                </div>
                <div className="text-muted">{tipUser.email}</div>
                {tipUser.avatar_url ? (
                  <small className="text-muted d-block mt-1">
                    <i className="fab fa-google mr-1" />
                    {t("users.photoFromGoogle")}
                  </small>
                ) : null}
              </div>
            </div>
            <div className="row">
              <div className="form-group col-md-6">
                <label htmlFor="pf-prenom">
                  {t("common.firstName")} <span className="required-mark">*</span>
                </label>
                <input id="pf-prenom" className="form-control" value={form.prenom} onChange={set("prenom")} />
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pf-nom">
                  {t("common.lastName")} <span className="required-mark">*</span>
                </label>
                <input id="pf-nom" className="form-control" value={form.nom} onChange={set("nom")} />
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pf-email">{t("common.email")}</label>
                <input id="pf-email" className="form-control" value={tipUser.email} readOnly disabled />
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pf-username">{t("profile.username")}</label>
                <input id="pf-username" className="form-control" value={form.username} onChange={set("username")} autoComplete="username" />
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pf-phone">{t("profile.phone")}</label>
                <input id="pf-phone" type="tel" className="form-control" value={form.phone} onChange={set("phone")} />
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pf-lang">{t("profile.language")}</label>
                <select
                  id="pf-lang"
                  className="form-control"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value as typeof locale)}
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="form-group col-md-6 mb-0">
                <label htmlFor="pf-job">{t("profile.jobTitle")}</label>
                <input id="pf-job" className="form-control" value={form.job_title} onChange={set("job_title")} />
              </div>
              <div className="form-group col-md-6 mb-0">
                <label htmlFor="pf-org">{t("profile.organisation")}</label>
                <input id="pf-org" className="form-control" value={form.organisation} onChange={set("organisation")} />
              </div>
            </div>
          </Card>
        </form>
      </div>

      <div className="col-lg-4">
        <Card title={t("profile.account")} className="mb-4" bodyClassName="py-2 px-4">
          <InfoRow label={t("profile.roles")}>
            {roles.map((r) => (
              <span key={r} className="badge badge-secondary mr-1">
                {roleLabel(r, t)}
              </span>
            ))}
          </InfoRow>
          <InfoRow label={t("profile.createdAt")}>{formatDate(tipUser.created_at, localeTag)}</InfoRow>
          <InfoRow label={t("profile.lastLogin")}>
            {formatDate(tipUser.last_access, localeTag, true) ?? t("profile.never")}
          </InfoRow>
          {methods.length > 0 && <InfoRow label={t("profile.loginMethod")}>{methods.join(", ")}</InfoRow>}
        </Card>
      </div>

      <div className="col-lg-8">
        <form onSubmit={handlePassword}>
          <Card
            title={t("profile.security")}
            className="mb-4"
            bodyClassName="p-4"
            footer={
              <button type="submit" className="btn btn-tip" disabled={pwdSaving}>
                {pwdSaving ? t("common.saving") : hasPassword ? t("profile.changePassword") : t("profile.setPassword")}
              </button>
            }
          >
            {!hasPassword && <p className="text-muted">{t("profile.noPasswordYet")}</p>}
            {hasPassword && (
              <div className="form-group">
                <label htmlFor="pw-cur">
                  {t("profile.currentPassword")} <span className="required-mark">*</span>
                </label>
                <input
                  id="pw-cur"
                  type="password"
                  className="form-control"
                  autoComplete="current-password"
                  value={pwd.current}
                  onChange={(e) => setPwd({ ...pwd, current: e.target.value })}
                />
              </div>
            )}
            <div className="row">
              <div className="form-group col-md-6">
                <label htmlFor="pw-new">
                  {t("profile.newPassword")} <span className="required-mark">*</span>
                </label>
                <input
                  id="pw-new"
                  type="password"
                  className="form-control"
                  autoComplete="new-password"
                  value={pwd.next}
                  onChange={(e) => setPwd({ ...pwd, next: e.target.value })}
                />
                <small className="form-text text-muted">{t("profile.passwordRule")}</small>
              </div>
              <div className="form-group col-md-6">
                <label htmlFor="pw-conf">
                  {t("profile.confirmPassword")} <span className="required-mark">*</span>
                </label>
                <input
                  id="pw-conf"
                  type="password"
                  className="form-control"
                  autoComplete="new-password"
                  value={pwd.confirm}
                  onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })}
                />
              </div>
            </div>
            {pwdError && <div className="text-danger small">{pwdError}</div>}
          </Card>
        </form>
      </div>
    </div>
  );
}
