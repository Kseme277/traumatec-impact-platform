import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { fetchInvitation, useAuth, type InvitationInfo } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import { ChevronLeftIcon } from "../../icons";
import GoogleSignInButton from "./GoogleSignInButton";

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

  const handleCredential = async (credential: string) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await acceptInvitation(token, credential);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.accountActivationFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1">
      <div className="w-full max-w-md pt-10 mx-auto">
        <Link
          to="/"
          className="inline-flex items-center text-sm text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
        >
          <ChevronLeftIcon className="size-5" />
          {t("common.backToSignIn")}
        </Link>
      </div>
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
        <div className="mb-5 sm:mb-8">
          <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
            {t("auth.activateAccount")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("auth.activateAccountDesc")}</p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-900/50 dark:bg-error-950/30 dark:text-error-300"
          >
            {error}
          </div>
        )}

        {isLoadingInvitation ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("auth.checkingInvitation")}</p>
        ) : null}

        {invitation ? (
          <>
            <div className="mb-6 rounded-lg border border-gray-200 p-4 text-sm dark:border-gray-800">
              <p className="font-medium text-gray-800 dark:text-white/90">
                {invitation.prenom} {invitation.nom}
              </p>
              <p className="mt-1 text-gray-600 dark:text-gray-400">{invitation.email}</p>
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{t("auth.invitationSameEmail")}</p>
            </div>
            <GoogleSignInButton
              onCredential={(c) => void handleCredential(c)}
              disabled={isSubmitting}
              text="continue_with"
            />
            {isSubmitting ? (
              <p className="mt-3 text-center text-sm text-gray-500 dark:text-gray-400">{t("auth.activating")}</p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
