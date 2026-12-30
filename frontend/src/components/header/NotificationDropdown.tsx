import { useAuth } from "../../context/AuthContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useClickOutside } from "../adminlte/useClickOutside";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type TipNotification,
} from "../../api/notifications";
import { getApiToken } from "../../lib/apiToken";
import { formatRelativeTime } from "../../lib/formatRelativeTime";
import { notificationVisual } from "../../features/notifications/notificationVisual";
import { useDesktopNotifications } from "../../features/notifications/useDesktopNotifications";
import { useTranslation } from "../../i18n/useTranslation";
import { revalidateTipKeys, useTipSWR } from "../../lib/swr";

export default function NotificationDropdown() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const { t, localeTag } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);

  const { data, mutate } = useTipSWR(
    ["notifications-dropdown"] as const,
    async (token) => {
      const [list, count] = await Promise.all([
        fetchNotifications(token, true, 8),
        fetchUnreadCount(token),
      ]);
      return { items: list, unread: count.count };
    },
    { refreshInterval: 10_000 },
  );

  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;
  const openLink = useCallback((link: string) => navigate(link), [navigate]);
  const { permission, enable } = useDesktopNotifications(items, unread, openLink);

  const refresh = useCallback(async () => {
    await mutate();
    await revalidateTipKeys("notifications");
  }, [mutate]);

  const markAllRead = useCallback(async () => {
    try {
      const token = await getApiToken(getToken);
      await markAllNotificationsRead(token);
    } catch {
      /* ignore */
    } finally {
      await refresh();
    }
  }, [getToken, refresh]);

  // Titre de l'onglet : « (3) … » tant qu'il reste des notifications non lues.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = unread > 0 ? `(${unread}) ${base}` : base;
  }, [unread]);

  useClickOutside(ref, isOpen, () => setIsOpen(false));

  // Ouvrir ou fermer la cloche ne marque RIEN comme lu : seul un clic sur une notification ou « Tout marquer lu » le fait.
  async function handleToggle() {
    const next = !isOpen;
    setIsOpen(next);
    if (next) await mutate();
  }

  async function handleItemClick(item: TipNotification) {
    setIsOpen(false);
    if (!item.read_at) {
      try {
        const token = await getApiToken(getToken);
        await markNotificationRead(token, item.id);
      } catch {
        /* ignore */
      }
      await refresh();
    }
    if (item.link) navigate(item.link);
  }

  return (
    <li ref={ref} className="nav-item dropdown" data-tour="header-notifications">
      <button
        type="button"
        className="nav-link btn btn-link border-0"
        aria-label={t("notifications.title")}
        aria-expanded={isOpen}
        onClick={() => void handleToggle()}
      >
        <i className="fas fa-bell" />
        {unread > 0 ? <span className="badge badge-danger navbar-badge tip-badge-blink">{unread > 99 ? "99+" : unread}</span> : null}
      </button>

      <div className={`dropdown-menu dropdown-menu-lg dropdown-menu-right tip-notif-menu ${isOpen ? "show" : ""}`}>
        <span className="dropdown-item dropdown-header d-flex justify-content-between align-items-center">
          <span>
            {unread} {t("notifications.dropdownTitle")}
          </span>
          {unread > 0 ? (
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => void markAllRead()}>
              {t("notifications.markAllRead")}
            </button>
          ) : null}
        </span>
        <div className="tip-notif-list">
          {items.length === 0 ? (
            <>
              <div className="dropdown-divider" />
              <span className="dropdown-item-text text-center text-muted py-4 d-block">{t("notifications.emptyDropdown")}</span>
            </>
          ) : (
            items.map((item) => {
              const visual = notificationVisual(item.type);
              return (
                <div key={item.id}>
                  <div className="dropdown-divider" />
                  <button type="button" className="dropdown-item tip-notif-item" onClick={() => void handleItemClick(item)} title={item.body}>
                    <i className={`${visual.iconClass} ${visual.colorClass} mr-2`} />
                    <span className={`tip-notif-text ${item.read_at ? "text-muted" : "font-weight-bold"}`}>{item.title}</span>
                    <span className="float-right text-muted text-sm tip-notif-time">{formatRelativeTime(item.created_at, localeTag)}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
        {permission === "default" ? (
          <>
            <div className="dropdown-divider" />
            <button type="button" className="dropdown-item text-center small" onClick={() => void enable()}>
              <i className="fas fa-desktop mr-1" />
              {t("notifications.enableDesktop")}
            </button>
          </>
        ) : null}
        <div className="dropdown-divider" />
        <Link to="/notifications" className="dropdown-item dropdown-footer" onClick={() => setIsOpen(false)}>
          {t("notifications.viewMore")}
        </Link>
      </div>
    </li>
  );
}
