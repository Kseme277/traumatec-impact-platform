import BackLink from "../../../components/common/BackLink";
import { useEffect, useState } from "react";
import Card from "../../../components/adminlte/Card";
import Switch from "../../../components/form/switch/Switch";
import { useTranslation } from "../../../i18n/useTranslation";
import type { Utilisateur } from "../../auth/types";
import { useTipAuth } from "../../../context/TipAuthContext";
import { UserAvatar } from "./UserProfileCell";
import InvitationLinkCopy from "./InvitationLinkCopy";
import UserRolesEditor from "./UserRolesEditor";

interface UtilisateurDetailCardProps {
  user: Utilisateur;
  isToggling: boolean;
  isResending: boolean;
  activationLink?: string | null;
  activationHint?: string | null;
  onToggle: (user: Utilisateur) => Promise<boolean>;
  onResend: (user: Utilisateur) => Promise<boolean>;
  onGenerateLink: (user: Utilisateur) => Promise<void>;
  onUserUpdated?: (user: Utilisateur) => void;
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="form-group row border-bottom pb-3">
      <label className="col-sm-3 col-form-label">{label}</label>
      <div className="col-sm-9 pt-2">{children}</div>
    </div>
  );
}

export default function UtilisateurDetailCard({
  user,
  isToggling,
  isResending,
  activationLink,
  activationHint,
  onToggle,
  onResend,
  onGenerateLink,
  onUserUpdated,
}: UtilisateurDetailCardProps) {
  const { t, localeTag } = useTranslation();
  const { tipUser } = useTipAuth();
  const isSelf = tipUser?.id === user.id;
  const [active, setActive] = useState(user.est_actif);

  useEffect(() => {
    setActive(user.est_actif);
  }, [user.est_actif]);

  const handleSwitch = async () => {
    const previous = active;
    setActive(!previous);
    const ok = await onToggle(user);
    if (!ok) {
      setActive(previous);
    }
  };

  return (
    <div className="row">
      <div className="col-xl-8">
        <Card title={t("users.profile")}>
          <p className="text-muted">{t("users.profileDesc")}</p>
          <div className="d-flex align-items-center mb-4">
            <UserAvatar user={user} size="lg" />
            <div className="ml-3">
              <div className="h5 mb-0">{user.prenom} {user.nom}</div>
              <div className="text-muted">{user.email}</div>
            </div>
          </div>
          <div className="form-horizontal">
            <DetailRow label={t("users.fullName")}>
              {user.prenom} {user.nom}
            </DetailRow>
            <DetailRow label={t("users.username")}>{user.username ?? "—"}</DetailRow>
            <DetailRow label={t("common.email")}>{user.email}</DetailRow>
            <DetailRow label={t("users.phone")}>{user.phone ?? "—"}</DetailRow>
            <DetailRow label={t("users.jobTitle")}>{user.job_title ?? "—"}</DetailRow>
            <DetailRow label={t("users.organisation")}>{user.organisation ?? "—"}</DetailRow>
            <DetailRow label={t("users.loginMethod")}>
              {[user.has_google ? t("users.methodGoogle") : null, user.has_password ? t("users.methodPassword") : null]
                .filter(Boolean)
                .join(", ") || "—"}
            </DetailRow>
            <DetailRow label={t("users.lastAccess")}>
              {user.last_access ? new Date(user.last_access).toLocaleString(localeTag) : t("users.never")}
            </DetailRow>
            <DetailRow label={t("users.rolesLabel")}>
              <UserRolesEditor user={user} disabled={isSelf} onUpdated={(updated) => onUserUpdated?.(updated)} />
            </DetailRow>
            <DetailRow label={t("users.createdAt")}>{new Date(user.created_at).toLocaleString(localeTag)}</DetailRow>
          </div>
        </Card>
      </div>

      <div className="col-xl-4">
        <Card title={t("users.access")}>
          <p className="text-muted">{t("users.accessDesc")}</p>
          <div className="d-flex justify-content-between align-items-center border p-3 mb-3">
            <div>
              <strong>{t("users.accountActive")}</strong>
              <div className="small text-muted">{active ? t("users.canSignIn") : t("users.accessSuspended")}</div>
            </div>
            <Switch
              checked={active}
              disabled={isToggling || isSelf}
              aria-label={`${t("common.status")} ${user.email}`}
              onChange={() => void handleSwitch()}
            />
          </div>

          {isSelf && <p className="small text-warning">{t("users.cannotDisableSelf")}</p>}

          <p>
            <span className={`badge badge-${active ? "success" : "secondary"}`}>
              {active ? t("common.active") : t("common.inactive")}
            </span>
          </p>

          <button type="button" className="btn btn-default btn-block btn-sm" disabled={!active || isResending} onClick={() => void onResend(user)}>
            {isResending ? t("common.sending") : t("users.resendInvite")}
          </button>

          <button type="button" className="btn btn-tip btn-block btn-sm" disabled={!active || isResending} onClick={() => void onGenerateLink(user)}>
            {isResending ? t("common.loading") : t("users.getActivationLink")}
          </button>

          {activationLink ? (
            <div className="mt-3">
              <InvitationLinkCopy url={activationLink} hint={activationHint} />
            </div>
          ) : null}

          <BackLink to="/admin/utilisateurs" className="btn btn-default btn-block btn-sm mt-3">
            {t("common.backToList")}
          </BackLink>
        </Card>
      </div>
    </div>
  );
}
