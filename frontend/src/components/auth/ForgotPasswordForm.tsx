import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/client";
import { requestPasswordReset } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";

export default function ForgotPasswordForm() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await requestPasswordReset(email.trim());
      setMessage(response.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.signInFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <p className="login-box-msg">{t("auth.forgotDesc")}</p>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {message ? <div className="alert alert-success">{message}</div> : null}
      {!message ? (
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="input-group mb-3">
            <input
              type="email"
              className="form-control"
              placeholder="Email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="input-group-append">
              <div className="input-group-text">
                <span className="fas fa-envelope" />
              </div>
            </div>
          </div>
          <button type="submit" className="btn btn-tip btn-block" disabled={isSubmitting}>
            {t("auth.sendResetLink")}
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
