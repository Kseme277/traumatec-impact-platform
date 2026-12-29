import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { ApiError } from "../../api/client";
import { useTranslation } from "../../i18n/useTranslation";
import GoogleSignInButton from "./GoogleSignInButton";
import PasswordField from "./PasswordField";

export default function SignInForm() {
  const { t } = useTranslation();
  const { signInWithPassword, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const goToDashboard = () => {
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    navigate(from && from !== "/" ? from : "/dashboard", { replace: true });
  };

  const run = async (action: () => Promise<unknown>) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await action();
      goToDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.signInFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => signInWithPassword(identifier.trim(), password, remember));
  };

  return (
    <>
      {error && (
        <div role="alert" className="alert alert-danger">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="input-group mb-3">
          <input
            type="text"
            className="form-control"
            placeholder={t("auth.identifier")}
            autoComplete="username"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
          <div className="input-group-append">
            <div className="input-group-text">
              <span className="fas fa-user" />
            </div>
          </div>
        </div>

        <PasswordField
          value={password}
          onChange={setPassword}
          placeholder={t("auth.passwordLabel")}
          autoComplete="current-password"
        />

        <div className="row align-items-center mb-3">
          <div className="col-7">
            <div className="custom-control custom-checkbox">
              <input
                type="checkbox"
                className="custom-control-input"
                id="remember-me"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <label className="custom-control-label font-weight-normal" htmlFor="remember-me">
                {t("auth.staySignedIn")}
              </label>
            </div>
          </div>
          <div className="col-5 text-right">
            <Link to="/forgot-password" className="small">
              {t("auth.forgotPassword")}
            </Link>
          </div>
        </div>

        <button type="submit" className="btn btn-tip btn-block" disabled={isSubmitting}>
          {isSubmitting ? <span className="spinner-border spinner-border-sm mr-2" /> : null}
          {t("auth.signInSubmit")}
        </button>
      </form>

      <div className="text-center text-muted my-3">— {t("auth.orDivider")} —</div>

      <GoogleSignInButton
        onCredential={(credential) => void run(() => signInWithGoogle(credential, remember))}
        disabled={isSubmitting}
      />
    </>
  );
}
