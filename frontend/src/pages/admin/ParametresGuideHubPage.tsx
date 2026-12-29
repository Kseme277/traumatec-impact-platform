import { useAuth } from "../../context/AuthContext";
import { Plug, RefreshCw } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import ComponentCard from "../../components/common/ComponentCard";
import HelpTipAlert from "../../components/common/HelpTipAlert";
import PageMeta from "../../components/common/PageMeta";
import Label from "../../components/form/Label";
import Input from "../../components/form/input/InputField";
import Button from "../../components/ui/button/Button";
import Badge from "../../components/ui/badge/Badge";
import { ApiError } from "../../api/client";
import {
  fetchGuidesBridgeConfig,
  testGuidesBridgeConfig,
  updateGuidesBridgeConfig,
} from "../../api/guidesBridge";
import { getApiToken } from "../../lib/apiToken";
import { showError, showSuccess } from "../../lib/swal";
import { useTipSWR } from "../../lib/swr";
import { useTranslation } from "../../i18n/useTranslation";

export default function ParametresGuideHubPage() {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const [companySlug, setCompanySlug] = useState("");
  const [bridgeEmail, setBridgeEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const { data: config, isLoading, mutate } = useTipSWR(
    ["guides-bridge-config"] as const,
    async (token) => {
      if (!token) throw new ApiError(t("guidesBridge.loadFailed"), 401);
      return fetchGuidesBridgeConfig(token);
    },
    {
      onError: async (err) => {
        const message = err instanceof ApiError ? err.message : t("guidesBridge.loadFailed");
        await showError(t("common.error"), message);
      },
    },
  );

  const loading = isLoading && !config;

  useEffect(() => {
    if (!config) return;
    setCompanySlug(config.company_slug);
    setBridgeEmail(config.bridge_email);
    setPassword("");
  }, [config]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const token = await getApiToken(getToken);
      if (!token) throw new ApiError(t("guidesBridge.saveFailed"), 401);
      const payload = {
        company_slug: companySlug.trim(),
        bridge_email: bridgeEmail.trim(),
        ...(password.trim() ? { password: password.trim() } : {}),
      };
      const updated = await updateGuidesBridgeConfig(token, payload);
      await mutate(updated, { revalidate: false });
      setPassword("");
      await showSuccess(t("guidesBridge.saved"), t("guidesBridge.savedDesc"));
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t("guidesBridge.saveFailed");
      await showError(t("common.error"), message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    try {
      const token = await getApiToken(getToken);
      if (!token) throw new ApiError(t("guidesBridge.testFailed"), 401);
      const result = await testGuidesBridgeConfig(token);
      if (result.success) {
        await showSuccess(
          t("guidesBridge.testOk"),
          result.email
            ? t("guidesBridge.testOkDesc").replace("{email}", result.email)
            : result.message,
        );
      } else {
        await showError(t("guidesBridge.testFailed"), result.message);
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t("guidesBridge.testFailed");
      await showError(t("common.error"), message);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <>
      <PageMeta title={`${t("guidesBridge.title")} | TIP`} description={t("guidesBridge.desc")} />
      <AdminBreadcrumb
        pageTitle={t("guidesBridge.title")}
        crumbs={[{ label: t("nav.admin"), to: "/admin/utilisateurs" }]}
      />

      <div className="mb-6">
        <HelpTipAlert
          variant="info"
          title={t("guidesBridge.tipTitle")}
          message={t("guidesBridge.tipMessage")}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ComponentCard title={t("guidesBridge.formTitle")} desc={t("guidesBridge.formDesc")}>
          {loading ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("common.loading")}</p>
          ) : (
            <form className="space-y-5" onSubmit={(e) => void handleSubmit(e)}>
              <div>
                <Label htmlFor="guides-company-slug">{t("guidesBridge.companySlug")}</Label>
                <Input
                  id="guides-company-slug"
                  value={companySlug}
                  onChange={(e) => setCompanySlug(e.target.value)}
                  placeholder="traumatec-cm"
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("guidesBridge.companySlugHint")}</p>
              </div>

              <div>
                <Label htmlFor="guides-bridge-email">{t("guidesBridge.bridgeEmail")}</Label>
                <Input
                  id="guides-bridge-email"
                  type="email"
                  value={bridgeEmail}
                  onChange={(e) => setBridgeEmail(e.target.value)}
                  placeholder="admin@traumatec.cm"
                />
              </div>

              <div>
                <Label htmlFor="guides-bridge-password">{t("guidesBridge.bridgePassword")}</Label>
                <Input
                  id="guides-bridge-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    config?.password_configured
                      ? t("guidesBridge.passwordPlaceholder")
                      : t("guidesBridge.passwordRequired")
                  }
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("guidesBridge.passwordHint")}</p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button type="submit" size="sm" disabled={isSaving}>
                  {isSaving ? t("common.saving") : t("common.save")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  startIcon={<Plug className="size-4" />}
                  disabled={isTesting || isSaving}
                  onClick={() => void handleTest()}
                >
                  {isTesting ? t("guidesBridge.testing") : t("guidesBridge.testConnection")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  startIcon={<RefreshCw className="size-4" />}
                  disabled={loading}
                  onClick={() => void mutate()}
                >
                  {t("common.refresh")}
                </Button>
              </div>
            </form>
          )}
        </ComponentCard>

        <ComponentCard title={t("guidesBridge.infraTitle")} desc={t("guidesBridge.infraDesc")}>
          {config ? (
            <>
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="font-medium text-gray-700 dark:text-gray-300">{t("guidesBridge.status")}</dt>
                  <dd className="mt-1">
                    <Badge color={config.enabled ? "success" : "warning"}>
                      {config.enabled ? t("guidesBridge.enabled") : t("guidesBridge.disabled")}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-700 dark:text-gray-300">{t("guidesBridge.source")}</dt>
                  <dd className="mt-1 text-gray-600 dark:text-gray-400">
                    {config.configured_in_database
                      ? t("guidesBridge.sourceDatabase")
                      : t("guidesBridge.sourceEnv")}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-700 dark:text-gray-300">API</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-gray-600 dark:text-gray-400">
                    {config.api_url || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-700 dark:text-gray-300">Web</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-gray-600 dark:text-gray-400">
                    {config.web_url || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-700 dark:text-gray-300">Proxy TIP</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-gray-600 dark:text-gray-400">
                    {config.proxy_web_url || "—"}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">{t("guidesBridge.infraHint")}</p>
            </>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("common.loading")}</p>
          )}
        </ComponentCard>
      </div>
    </>
  );
}
