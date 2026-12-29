import { useAuth } from "../../context/AuthContext";
import TemplateErrorPage from "../common/TemplateErrorPage";
import PageMeta from "../common/PageMeta";
import { useTranslation } from "../../i18n/useTranslation";
import { clearTipSwrCache } from "../../lib/swr";
import { confirmAction } from "../../lib/swal";

interface AuthErrorScreenProps {
  title?: string;
  message: string;
  statusCode?: number | null;
  onRetry?: () => void;
}

type ErrorVariant = "forbidden" | "server" | "unavailable";

interface ErrorPresentation {
  title: string;
  variant: ErrorVariant;
  imageLight?: string;
}

function resolveErrorPresentation(
  statusCode: number | null | undefined,
  titleOverride: string | undefined,
  t: (key: string) => string,
): ErrorPresentation {
  const isServerError =
    statusCode === 0 ||
    statusCode === 502 ||
    statusCode === 504 ||
    (statusCode !== null && statusCode !== undefined && statusCode >= 500);
  const isUnavailable = statusCode === 503;

  if (titleOverride) {
    return {
      title: titleOverride,
      variant: "forbidden",
    };
  }

  if (isUnavailable) {
    return {
      title: t("auth.serviceUnavailable"),
      variant: "unavailable",
      imageLight: "/images/error/503.svg",
    };
  }

  if (isServerError) {
    return {
      title: t("auth.serverError"),
      variant: "server",
      imageLight: "/images/error/500.svg",
    };
  }

  return {
    title: t("auth.accessDenied"),
    variant: "forbidden",
  };
}

export default function AuthErrorScreen({
  title,
  message,
  statusCode,
  onRetry,
}: AuthErrorScreenProps) {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const presentation = resolveErrorPresentation(statusCode, title, t);
  const isDanger = presentation.variant !== "forbidden";

  const handleSignOut = async () => {
    const confirmed = await confirmAction({
      title: t("confirm.logoutTitle"),
      text: t("confirm.logoutText"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
      icon: "question",
    });
    if (!confirmed.isConfirmed) return;
    await clearTipSwrCache();
    await signOut({ redirectUrl: "/" });
  };

  return (
    <>
      <PageMeta
        title={`${presentation.title} | ${t("common.appName")}`}
        description={message}
      />
      <TemplateErrorPage
        code={isDanger ? (statusCode && statusCode >= 500 ? statusCode : 500) : 403}
        tone={isDanger ? "danger" : "warning"}
        title={presentation.title}
        message={message}
        actions={
          <>
            {onRetry && (
              <button type="button" onClick={onRetry} className="btn btn-tip mr-2">
                {t("common.retry")}
              </button>
            )}
            <button type="button" onClick={() => void handleSignOut()} className="btn btn-default">
              {t("common.signOut")}
            </button>
          </>
        }
      />
    </>
  );
}
