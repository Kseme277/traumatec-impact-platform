import { useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { useTipAuth } from "../../context/TipAuthContext";
import { DOCS_URL, isDocsConfigured } from "../../config/docs";
import { showToast } from "../../lib/swal";
import { useTranslation } from "../../i18n/useTranslation";
import { clearTipSwrCache } from "../../lib/swr";
import { normalizeRoles, roleLabel } from "./types";
import { confirmAction } from "../../lib/swal";
import UserAvatar from "../../components/auth/UserAvatar";
import { useClickOutside } from "../../components/adminlte/useClickOutside";

export default function UserDropdown() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const { signOut } = useAuth();
  const { tipUser } = useTipAuth();

  const prenom = tipUser?.prenom ?? t("common.user");
  const nom = tipUser?.nom ?? "";
  const email = tipUser?.email ?? "";
  const roles = normalizeRoles(tipUser?.roles, tipUser?.role);

  const closeDropdown = () => setIsOpen(false);
  useClickOutside(ref, isOpen, closeDropdown);

  const handleSignOut = async () => {
    const confirmed = await confirmAction({
      title: t("confirm.logoutTitle"),
      text: t("confirm.logoutText"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
      icon: "question",
    });
    if (!confirmed.isConfirmed) return;
    closeDropdown();
    await clearTipSwrCache();
    await signOut({ redirectUrl: "/" });
  };

  return (
    <li ref={ref} className="nav-item dropdown">
      <button
        type="button"
        className="nav-link btn btn-link border-0 text-white d-flex align-items-center py-1"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
      >
        <UserAvatar size="sm" className="mr-2" />
        <span className="d-none d-md-inline">
          {prenom} {nom}
        </span>
        <i className="fas fa-caret-down ml-2 d-none d-md-inline" />
      </button>

      <div className={`dropdown-menu dropdown-menu-right ${isOpen ? "show" : ""}`} style={{ minWidth: 260 }}>
        <span className="dropdown-item-text">
          <strong className="d-block">
            {prenom} {nom}
          </strong>
          <small className="d-block text-muted text-truncate">{email}</small>
          <span className="d-block mt-1">
            {roles.map((r) => (
              <span key={r} className="badge badge-info mr-1">
                {roleLabel(r, t)}
              </span>
            ))}
          </span>
        </span>
        <div className="dropdown-divider" />
        <Link to="/profil" className="dropdown-item" onClick={closeDropdown}>
          <i className="fas fa-user mr-2" />
          {t("users.myProfile")}
        </Link>
        {isDocsConfigured() ? (
          <a
            href={DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="dropdown-item"
            onClick={closeDropdown}
          >
            <i className="fas fa-book mr-2" />
            {t("docs.link")}
          </a>
        ) : (
          <button
            type="button"
            className="dropdown-item"
            onClick={() => {
              closeDropdown();
              void showToast(t("docs.soon"));
            }}
          >
            <i className="fas fa-book mr-2" />
            {t("docs.link")}
          </button>
        )}
        <div className="dropdown-divider" />
        <button type="button" className="dropdown-item" onClick={() => void handleSignOut()}>
          <i className="fas fa-power-off mr-2" />
          {t("users.signOut")}
        </button>
      </div>
    </li>
  );
}
