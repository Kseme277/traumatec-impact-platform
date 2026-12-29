import { useAuth } from "../../context/AuthContext";
import { useCallback, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useClickOutside } from "../adminlte/useClickOutside";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  type TipNotification,
} from "../../api/notifications";
import { getApiToken } from "../../lib/apiToken";
import { formatRelativeTime } from "../../lib/formatRelativeTime";
import { notificationVisual } from "../../features/notifications/notificationVisual";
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
        fetchNotifications(token, true, 6),
        fetchUnreadCount(token),
      ]);
      return { items: list, unread: count.count };
    },
    { refreshInterval: 30_000 },
  );

  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  const clearUnread = useCallback(async () => {
    try {
      const token = await getApiToken(getToken);
      await markAllNotificationsRead(token);
    } catch {
      /* ignore */
    } finally {
      await mutate({ items: [], unread: 0 }, { revalidate: false });
      await revalidateTipKeys("notifications");
    }
  }, [getToken, mutate]);

  useClickOutside(ref, isOpen, () => void handleClose());

  async function handleToggle() {
    const next = !isOpen;
    if (next) {
      setIsOpen(true);
      await mutate();
      return;
    }
    setIsOpen(false);
    await clearUnread();
  }

  async function handleClose() {
    setIsOpen(false);
    await clearUnread();
  }

  async function handleItemClick(item: TipNotification) {
    const link = item.link;
    setIsOpen(false);
    await clearUnread();
    if (link) {
      navigate(link);
    }
  }

  return (
    <li ref={ref} className="nav-item dropdown">
      <button
        type="button"
        className="nav-link btn btn-link border-0"
        aria-label={t("notifications.title")}
        aria-expanded={isOpen}
        onClick={() => void handleToggle()}
      >
        <i className="fas fa-envelope" />
        {unread > 0 ? <span className="badge badge-warning navbar-badge">{unread}</span> : null}
      </button>

      <div className={`dropdown-menu dropdown-menu-lg dropdown-menu-right tip-notif-menu ${isOpen ? "show" : ""}`}>
        <span className="dropdown-item dropdown-header">
          {unread} {t("notifications.dropdownTitle")}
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
                    <span className="tip-notif-text">{item.title}</span>
                    <span className="float-right text-muted text-sm tip-notif-time">{formatRelativeTime(item.created_at, localeTag)}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="dropdown-divider" />
        <Link to="/notifications" className="dropdown-item dropdown-footer" onClick={() => void handleClose()}>
          {t("notifications.viewMore")}
        </Link>
      </div>
    </li>
  );
}
