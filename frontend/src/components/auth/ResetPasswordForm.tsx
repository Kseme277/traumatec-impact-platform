import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { resetPassword } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import PasswordField from "./PasswordField";

export default function ResetPasswordForm() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(token ? null : t("auth.invalidResetLink"));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError(t("auth.passwordsMismatch"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await resetPassword(token, password);
      setMessage(response.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.signInFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <p className="login-box-msg">{t("auth.resetDesc")}</p>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {message ? <div className="alert alert-success">{message}</div> : null}
      {token && !message ? (
        <form onSubmit={(e) => void handleSubmit(e)}>
          <PasswordField
            value={password}
            onChange={setPassword}
            placeholder={t("auth.newPassword")}
            autoComplete="new-password"
          />
          <PasswordField
            value={confirm}
            onChange={setConfirm}
            placeholder={t("auth.confirmPassword")}
            autoComplete="new-password"
          />
          <button type="submit" className="btn btn-tip btn-block" disabled={isSubmitting}>
            {t("auth.resetTitle")}
          </button>
        </form>
      ) : null}
      <p className="mt-3 mb-0">
        <Link to="/" className="small">
          <i className="fas fa-chevron-left mr-1" />
          {t("common.backToSignIn")}
        </Link>
      </p>
    </>
  );
}
