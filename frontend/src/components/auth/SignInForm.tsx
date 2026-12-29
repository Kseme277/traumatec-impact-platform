import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { ApiError } from "../../api/client";
import TipAnimatedLogo from "../brand/TipAnimatedLogo";
import { useTranslation } from "../../i18n/useTranslation";
import { ChevronLeftIcon } from "../../icons";
import GoogleSignInButton from "./GoogleSignInButton";

export default function SignInForm() {
  const { t } = useTranslation();
  const { signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const goToDashboard = () => {
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    navigate(from && from !== "/" ? from : "/dashboard", { replace: true });
  };

  const handleCredential = async (credential: string) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await signInWithGoogle(credential);
      goToDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("auth.signInFailed"));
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
          {t("common.backToHome")}
        </Link>
      </div>
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
        <div className="mb-5 sm:mb-8">
          <div className="mb-6 flex justify-center lg:hidden">
            <TipAnimatedLogo size="md" layout="stack" showWordmark showPlatformName showSlogan animate />
          </div>
          <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
            {t("auth.signIn")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("auth.signInDesc")}</p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-900/50 dark:bg-error-950/30 dark:text-error-300"
          >
            {error}
          </div>
        )}

        <GoogleSignInButton onCredential={(c) => void handleCredential(c)} disabled={isSubmitting} />
        {isSubmitting ? (
          <p className="mt-3 text-center text-sm text-gray-500 dark:text-gray-400">{t("auth.signingIn")}</p>
        ) : null}

        <div className="mt-6 space-y-2">
          <p className="text-sm font-normal text-center text-gray-700 dark:text-gray-400 sm:text-start">
            {t("auth.firstLoginHint")}
          </p>
          <p className="text-sm text-center text-gray-500 dark:text-gray-500 sm:text-start">
            {t("auth.noPublicSignup")}
          </p>
        </div>
      </div>
    </div>
  );
}
