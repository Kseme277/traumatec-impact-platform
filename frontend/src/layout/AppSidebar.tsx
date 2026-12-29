import UserAvatar from "../components/auth/UserAvatar";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { filterNavItems } from "../config/navByRole";
import { useSidebar } from "../context/SidebarContext";
import { useTipAuth } from "../context/TipAuthContext";
import { DOCS_URL, isDocsConfigured } from "../config/docs";
import { showToast } from "../lib/swal";
import { useTranslation } from "../i18n/useTranslation";
import { buildNavItemDefs } from "./buildNavItems";

const AppSidebar: React.FC = () => {
  const { hasRole, tipUser } = useTipAuth();
  const [query, setQuery] = useState("");
  const { closeMobile } = useSidebar();
  const { t } = useTranslation();
  const location = useLocation();

  const allNavItems = useMemo(() => filterNavItems(buildNavItemDefs(t), hasRole), [hasRole, t]);

  // Recherche du menu (SidebarSearch d'AdminLTE) : filtre les entrées et sous-entrées.
  const navItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allNavItems;
    return allNavItems
      .map((item) => {
        if (item.name.toLowerCase().includes(q)) return item;
        const subs = item.subItems?.filter((sub) => sub.name.toLowerCase().includes(q));
        return subs && subs.length > 0 ? { ...item, subItems: subs } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [allNavItems, query]);

  const isPathActive = (path: string) =>
    location.pathname === path || (path !== "/dashboard" && location.pathname.startsWith(`${path}/`));

  const [openId, setOpenId] = useState<string | null>(null);

  // Ouvre automatiquement le groupe qui contient la page courante.
  useEffect(() => {
    const match = navItems.find((item) => item.subItems?.some((sub) => isPathActive(sub.path)));
    if (match) setOpenId(match.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, navItems]);

  return (
    <aside className="main-sidebar sidebar-dark-primary elevation-4">
      <Link to="/dashboard" className="brand-link" onClick={closeMobile}>
        <img
          src="/images/logo/tip-logo.svg"
          alt="TIP"
          className="brand-image img-circle elevation-3 tip-brand-image"
        />
        <span className="brand-text font-weight-light">Processing Support Platform</span>
      </Link>
      <div className="sidebar">
        <div className="user-panel mt-3 pb-3 mb-3 d-flex align-items-center">
          <div className="image">
            <UserAvatar size="sm" className="elevation-2" />
          </div>
          <div className="info">
            <Link to="/profil" className="d-block" onClick={closeMobile}>
              {[tipUser?.prenom, tipUser?.nom].filter(Boolean).join(" ") || tipUser?.email || ""}
            </Link>
          </div>
        </div>

        <div className="form-inline">
          <div className="input-group">
            <input
              className="form-control form-control-sidebar"
              type="search"
              placeholder={t("common.search")}
              aria-label={t("common.search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="input-group-append">
              <button type="button" className="btn btn-sidebar" tabIndex={-1} aria-hidden="true">
                <i className="fas fa-search fa-fw" />
              </button>
            </div>
          </div>
        </div>

        <nav className="mt-2">
          <ul className="nav nav-pills nav-sidebar flex-column" role="menu">
            {navItems.map((item) => {
              const hasChildren = Boolean(item.subItems?.length);
              const open = hasChildren && (openId === item.id || query.trim() !== "");
              const active = hasChildren
                ? Boolean(item.subItems?.some((sub) => isPathActive(sub.path)))
                : Boolean(item.path && isPathActive(item.path));

              if (item.docs) {
                const configured = isDocsConfigured();
                return (
                  <li key={item.id} className="nav-item" data-tour={item.tourId}>
                    <a
                      href={configured ? DOCS_URL : "#"}
                      target={configured ? "_blank" : undefined}
                      rel={configured ? "noopener noreferrer" : undefined}
                      className="nav-link"
                      onClick={(e) => {
                        closeMobile();
                        if (!configured) {
                          e.preventDefault();
                          void showToast(t("docs.soon"));
                        }
                      }}
                    >
                      {item.icon}
                      <p>{item.name}</p>
                    </a>
                  </li>
                );
              }

              if (!hasChildren) {
                return (
                  <li key={item.id} className="nav-item" data-tour={item.tourId}>
                    <Link
                      to={item.path ?? "#"}
                      className={`nav-link ${active ? "active" : ""}`}
                      onClick={closeMobile}
                    >
                      {item.icon}
                      <p>{item.name}</p>
                    </Link>
                  </li>
                );
              }

              return (
                <li key={item.id} className={`nav-item ${open ? "menu-open" : ""}`} data-tour={item.tourId}>
                  <a
                    href="#"
                    className={`nav-link ${active ? "active" : ""}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setOpenId(open ? null : item.id);
                    }}
                  >
                    {item.icon}
                    <p>
                      {item.name}
                      <i className="right fas fa-angle-left" />
                    </p>
                  </a>
                  <ul className="nav nav-treeview">
                    {item.subItems!.map((sub) => (
                      <li key={sub.path} className="nav-item" data-tour={sub.tourId}>
                        <Link
                          to={sub.path}
                          className={`nav-link ${location.pathname === sub.path ? "active" : ""}`}
                          onClick={closeMobile}
                        >
                          <i className="far fa-circle nav-icon" />
                          <p>{sub.name}</p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </aside>
  );
};

export default AppSidebar;
