import BackLink from "../../components/common/BackLink";
import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router";
import AdminBreadcrumb from "../../components/common/AdminBreadcrumb";
import PageMeta from "../../components/common/PageMeta";
import UtilisateurDetailCard from "../../features/admin/users/UtilisateurDetailCard";
import { useAdminUsers } from "../../features/admin/users/useAdminUsers";
import type { Utilisateur } from "../../features/auth/types";
import { useTranslation } from "../../i18n/useTranslation";

export default function UtilisateurDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const userId = Number(id);
  const location = useLocation();
  const { users, isLoading, toggleStatus, resendInvite, generateActivationLink } =
    useAdminUsers();
  const [user, setUser] = useState<Utilisateur | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [activationLink, setActivationLink] = useState<string | null>(
    (location.state as { invitationUrl?: string } | null)?.invitationUrl ?? null,
  );
  const [activationHint, setActivationHint] = useState<string | null>(
    (location.state as { invitationHint?: string } | null)?.invitationHint ?? null,
  );

  useEffect(() => {
    if (!Number.isFinite(userId)) {
      setUser(null);
      return;
    }
    setUser(users.find((entry) => entry.id === userId) ?? null);
  }, [users, userId]);

  const handleToggle = async (target: Utilisateur) => {
    setIsToggling(true);
    const ok = await toggleStatus(target);
    setIsToggling(false);
    return ok;
  };

  const applyActivationResponse = (
    response: { invitation_url?: string | null; invitation_hint?: string | null } | null,
  ) => {
    if (response?.invitation_url) {
      setActivationLink(response.invitation_url);
      setActivationHint(response.invitation_hint ?? null);
    }
  };

  const handleResend = async (target: Utilisateur) => {
    setIsResending(true);
    const response = await resendInvite(target);
    applyActivationResponse(response);
    setIsResending(false);
    return response !== null;
  };

  const handleGenerateLink = async (target: Utilisateur) => {
    setIsResending(true);
    const response = await generateActivationLink(target);
    applyActivationResponse(response);
    setIsResending(false);
  };

  if (isLoading) {
    return <p className="py-5 text-center text-muted">{t("common.loading")}</p>;
  }

  if (!user) {
    return (
      <div className="py-5 text-center">
        <p className="text-muted">{t("users.notFound")}</p>
        <BackLink to="/admin/utilisateurs" className="btn btn-default btn-sm">
          {t("common.backToList")}
        </BackLink>
      </div>
    );
  }

  return (
    <>
      <PageMeta
        title={`${user.prenom} ${user.nom} | ${t("users.title")} TIP`}
        description={t("users.profileDesc")}
      />
      <AdminBreadcrumb
        pageTitle={`${user.prenom} ${user.nom}`}
        crumbs={[
          { label: t("nav.admin"), to: "/" },
          { label: t("users.title"), to: "/admin/utilisateurs" },
        ]}
      />

      <UtilisateurDetailCard
        user={user}
        isToggling={isToggling}
        isResending={isResending}
        activationLink={activationLink}
        activationHint={activationHint}
        onToggle={handleToggle}
        onResend={handleResend}
        onGenerateLink={handleGenerateLink}
        onUserUpdated={setUser}
      />
    </>
  );
}
