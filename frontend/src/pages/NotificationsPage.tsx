import { useAuth } from "../context/AuthContext";
import { useState } from "react";
import { Link } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import PageMeta from "../components/common/PageMeta";
import Card from "../components/adminlte/Card";
import SpinnerLoader from "../components/common/SpinnerLoader";
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "../api/notifications";
import { ApiError } from "../api/client";
import { getApiToken } from "../lib/apiToken";
import { formatRelativeTime } from "../lib/formatRelativeTime";
import { notificationVisual } from "../features/notifications/notificationVisual";
import { useTranslation } from "../i18n/useTranslation";
import { confirmAction, showError } from "../lib/swal";
import { revalidateTipKeys, useTipSWR } from "../lib/swr";

const POLL_MS = 30_000;

export default function NotificationsPage() {
  const { getToken } = useAuth();
  const { t, localeTag } = useTranslation();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const { data, isLoading, error, mutate } = useTipSWR(
    ["notifications", filter] as const,
    async (token) => {
      const [list, countRes] = await Promise.all([
        fetchNotifications(token, filter === "unread", 100),
        fetchUnreadCount(token),
      ]);
      return { items: list, unreadTotal: countRes.count };
    },
    { refreshInterval: POLL_MS },
  );

  const items = data?.items ?? [];
  const unreadCount = data?.unreadTotal ?? 0;
  const showLoading = isLoading && !data;
  const errorMessage = error
    ? error instanceof ApiError
      ? error.message
      : t("notifications.loadError")
    : null;

  async function handleRead(id: string) {
    const token = await getApiToken(getToken);
    await markNotificationRead(token, id);
    await mutate();
    await revalidateTipKeys("notifications-dropdown");
  }

  async function handleReadAll() {
    const confirmed = await confirmAction({
      title: t("notifications.markAllRead"),
      text: t("notifications.markAllReadConfirm"),
      confirmText: t("confirm.proceed"),
      cancelText: t("common.cancel"),
    });
    if (!confirmed.isConfirmed) return;
    try {
      const token = await getApiToken(getToken);
      await markAllNotificationsRead(token);
      await mutate();
      await revalidateTipKeys("notifications-dropdown");
    } catch (err: unknown) {
      await showError(t("common.error"), err instanceof ApiError ? err.message : t("notifications.loadError"));
    }
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(localeTag, { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <PageMeta title={t("notifications.metaTitle")} description={t("notifications.metaDesc")} />
      <AdminBreadcrumb pageTitle={t("notifications.title")} />

      <Card
        title={
          <>
            {t("notifications.title")}
            {unreadCount > 0 ? (
              <span className="badge badge-secondary ml-2">
                {unreadCount} {t("notifications.unreadCount")}
              </span>
            ) : null}
          </>
        }
        tools={
          <div className="d-flex align-items-center">
            <div className="btn-group btn-group-sm mr-2">
              <button type="button" className={`btn ${filter === "all" ? "btn-tip" : "btn-default"}`} onClick={() => setFilter("all")}>
                {t("notifications.all")}
              </button>
              <button type="button" className={`btn ${filter === "unread" ? "btn-tip" : "btn-default"}`} onClick={() => setFilter("unread")}>
                {t("notifications.unread")}
              </button>
            </div>
            <button type="button" className="btn btn-sm btn-default" disabled={unreadCount === 0} onClick={() => void handleReadAll()}>
              {t("notifications.markAllRead")}
            </button>
          </div>
        }
        noPadding
      >
        {showLoading ? <SpinnerLoader message={t("common.loading")} /> : null}
        {errorMessage ? <div className="alert alert-danger m-3">{errorMessage}</div> : null}

        {items.length === 0 && !showLoading ? (
          <div className="text-center text-muted py-5">
            <i className="far fa-bell fa-3x mb-3" />
            <p className="mb-1 font-weight-bold">{t("notifications.empty")}</p>
          </div>
        ) : (
          <ul className="list-group list-group-flush">
            {items.map((item) => {
              const visual = notificationVisual(item.type);
              return (
                <li
                  key={item.id}
                  className="list-group-item d-flex align-items-start py-3 tip-notif-row"
                  style={item.read_at ? undefined : { borderLeft: "4px solid var(--tip-card-accent, #487a91)", background: "var(--tip-surface-2)" }}
                >
                  <i className={`${visual.iconClass} ${visual.colorClass} fa-lg mr-3 mt-1`} />
                  <div className="flex-grow-1">
                    <div className="d-flex justify-content-between">
                      <div>
                        <p className="font-weight-bold mb-1">{item.title}</p>
                        <p className="mb-1 text-muted">{item.body}</p>
                      </div>
                      {!item.read_at ? (
                        <span className="badge badge-secondary align-self-start">{t("notifications.unreadBadge")}</span>
                      ) : null}
                    </div>
                    <small className="text-muted" title={formatDate(item.created_at)}>
                      {formatRelativeTime(item.created_at, localeTag)}
                    </small>
                  </div>
                  <div className="ml-3">
                    {item.link ? (
                      <Link to={item.link} onClick={() => void handleRead(item.id)}>
                        {t("notifications.open")}
                      </Link>
                    ) : (
                      <button type="button" className="btn btn-link p-0" onClick={() => void handleRead(item.id)}>
                        {t("notifications.markRead")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
