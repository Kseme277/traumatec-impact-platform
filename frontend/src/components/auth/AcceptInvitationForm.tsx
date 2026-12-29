import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { fetchInvitation, useAuth, type InvitationInfo } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import GoogleSignInButton from "./GoogleSignInButton";
import PasswordField from "./PasswordField";

export default function AcceptInvitationForm() {
  const { t } = useTranslation();
  const { acceptInvitation } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [isLoadingInvitation, setIsLoadingInvitation] = useState(Boolean(token));
  const [error, setError] = useState<string | null>(token ? null : t("auth.invalidInvitation"));
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setIsLoadingInvitation(true);
    fetchInvitation(token)
      .then((info) => {
        if (!cancelled) setInvitation(info);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : t("auth.invitationInvalid"));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingInvitation(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const submitProof = async (proof: { credential: string } | { password: string }) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await acceptInvitation(token, proof);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.accountActivationFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePassword = (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError(t("auth.passwordsMismatch"));
      return;
    }
    void submitProof({ password });
  };

  return (
    <>
      <h1 className="h4 text-center mb-1">{t("auth.activateAccount")}</h1>
      <p className="login-box-msg">{t("auth.activateAccountDesc")}</p>

      {error && (
        <div role="alert" className="alert alert-danger">
          {error}
        </div>
      )}

      {isLoadingInvitation ? <p className="text-muted small">{t("auth.checkingInvitation")}</p> : null}

      {invitation ? (
        <>
          <div className="callout callout-info">
            <p className="font-weight-bold mb-1">
              {invitation.prenom} {invitation.nom}
            </p>
            <p className="mb-2">{invitation.email}</p>
            <p className="small text-muted mb-0">{t("auth.invitationSameEmail")}</p>
          </div>
          <form onSubmit={handlePassword}>
            <PasswordField value={password} onChange={setPassword} placeholder={t("auth.newPassword")} autoComplete="new-password" />
            <PasswordField value={confirm} onChange={setConfirm} placeholder={t("auth.confirmPassword")} autoComplete="new-password" />
            <button type="submit" className="btn btn-tip btn-block" disabled={isSubmitting}>
              {t("auth.setPasswordSubmit")}
            </button>
          </form>
          <div className="text-center text-muted my-3">— {t("auth.orDivider")} —</div>
          <GoogleSignInButton
            onCredential={(credential) => void submitProof({ credential })}
            disabled={isSubmitting}
            text="continue_with"
          />
          {isSubmitting ? <p className="mt-3 text-center text-muted small">{t("auth.activating")}</p> : null}
        </>
      ) : null}

      <Link to="/" className="small d-inline-block mt-3">
        <i className="fas fa-chevron-left mr-1" />
        {t("common.backToSignIn")}
      </Link>
    </>
  );
}
