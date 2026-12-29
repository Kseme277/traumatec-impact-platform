import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Utilisateur } from "../../auth/types";
import { roleLabel } from "../../auth/types";

const AVATAR_COLORS = ["bg-info", "bg-success", "bg-warning", "bg-primary", "bg-teal", "bg-danger"];

function initialsFor(user: Pick<Utilisateur, "prenom" | "nom" | "email">): string {
  const first = user.prenom.trim();
  const last = user.nom.trim();
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  if (first.length >= 2) return first.slice(0, 2).toUpperCase();
  if (first) return first.charAt(0).toUpperCase();
  return user.email.charAt(0).toUpperCase() || "U";
}

function colorClassFor(user: Pick<Utilisateur, "email" | "id">): string {
  let hash = user.id;
  for (const char of user.email) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

interface UserAvatarProps {
  user: Utilisateur;
  size?: "sm" | "md" | "lg" | "xl";
  linkTo?: string;
}

const avatarSizes = { sm: 36, md: 40, lg: 64, xl: 112 };

export function UserAvatar({ user, size = "md", linkTo }: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [user.avatar_url]);
  const initials = initialsFor(user);
  const fullName = `${user.prenom} ${user.nom}`.trim();
  const px = avatarSizes[size];
  const boxStyle = { width: px, height: px, fontSize: px * 0.38 };

  const content = user.avatar_url && !failed ? (
    <img
      src={user.avatar_url}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="rounded-circle flex-shrink-0"
      style={{ ...boxStyle, objectFit: "cover" }}
    />
  ) : (
    <span
      className={`d-inline-flex align-items-center justify-content-center rounded-circle font-weight-bold text-white flex-shrink-0 ${colorClassFor(user)}`}
      style={boxStyle}
      aria-hidden
    >
      {initials}
    </span>
  );

  if (linkTo) {
    return (
      <Link to={linkTo} className="d-inline-flex flex-shrink-0" title={fullName} aria-label={fullName}>
        {content}
      </Link>
    );
  }

  return content;
}

interface UserProfileCellProps {
  user: Utilisateur;
  subtitle?: string;
  showPrimaryRole?: boolean;
  hideAvatar?: boolean;
  linkTo?: string;
  t?: (key: string) => string;
}

export default function UserProfileCell({
  user,
  subtitle,
  showPrimaryRole = false,
  hideAvatar = false,
  linkTo,
  t,
}: UserProfileCellProps) {
  const fullName = `${user.prenom} ${user.nom}`.trim();
  const roleText = showPrimaryRole ? roleLabel(user.role, t) : subtitle;

  const nameBlock = (
    <div className="text-truncate" style={{ minWidth: 0 }}>
      <span className="d-block text-truncate font-weight-bold" title={fullName}>
        {fullName}
      </span>
      {roleText ? (
        <small className="d-block text-truncate text-muted" title={roleText}>
          {roleText}
        </small>
      ) : null}
    </div>
  );

  if (hideAvatar) {
    return linkTo ? <Link to={linkTo}>{nameBlock}</Link> : nameBlock;
  }

  return (
    <div className="d-flex align-items-center" style={{ minWidth: 0 }}>
      <span className="mr-2 d-inline-flex">
        <UserAvatar user={user} />
      </span>
      {linkTo ? <Link to={linkTo}>{nameBlock}</Link> : nameBlock}
    </div>
  );
}
