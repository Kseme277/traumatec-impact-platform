import { useCallback, useEffect, useRef, useState } from "react";
import type { TipNotification } from "../../api/notifications";

type Permission = NotificationPermission | "unsupported";

function currentPermission(): Permission {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

/**
 * Notifications du système (bureau / téléphone) pour les nouvelles notifications TIP.
 * - La permission se demande sur clic (`enable`) : les navigateurs ignorent une demande automatique.
 * - Au premier chargement on ne notifie pas l'existant ; seules les notifications arrivées ensuite sont affichées.
 * - Une notification regroupée (ex. « 5 présents pointés ») est ré-affichée quand son contenu change.
 */
export function useDesktopNotifications(items: TipNotification[], unread: number, onOpen: (link: string) => void) {
  const [permission, setPermission] = useState<Permission>(currentPermission);
  const seen = useRef<Set<string> | null>(null);

  const enable = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    setPermission(await Notification.requestPermission());
  }, []);

  // Le navigateur n'accepte une demande de permission que suite à un geste : on la fait au premier clic dans l'application
  // (une seule fois ; si l'utilisateur ferme la fenêtre, le bouton de la cloche reste disponible).
  useEffect(() => {
    if (permission !== "default") return;
    let asked = false;
    try {
      asked = localStorage.getItem("tip.notifAsked") === "1";
    } catch {
      /* stockage indisponible */
    }
    if (asked) return;
    const onFirstGesture = () => {
      try {
        localStorage.setItem("tip.notifAsked", "1");
      } catch {
        /* ignore */
      }
      void enable();
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: true });
    return () => window.removeEventListener("pointerdown", onFirstGesture);
  }, [permission, enable]);

  // Au premier chargement de la session, un rappel si des notifications attendent déjà.
  const announced = useRef(false);
  useEffect(() => {
    if (permission !== "granted" || announced.current || unread <= 0) return;
    announced.current = true;
    try {
      if (sessionStorage.getItem("tip.unreadAnnounced") === "1") return;
      sessionStorage.setItem("tip.unreadAnnounced", "1");
      const notif = new Notification(`${unread} notification${unread > 1 ? "s" : ""} non lue${unread > 1 ? "s" : ""}`, {
        body: items.find((n) => !n.read_at)?.title ?? "",
        tag: "tip-unread-summary",
        icon: "/favicon.svg",
      });
      notif.onclick = () => {
        window.focus();
        onOpen("/notifications");
        notif.close();
      };
    } catch {
      /* contexte non autorisé */
    }
  }, [permission, unread, items, onOpen]);

  useEffect(() => {
    const keys = items.map((n) => `${n.id}:${n.created_at}`);
    if (seen.current === null) {
      seen.current = new Set(keys);
      return;
    }
    if (permission !== "granted") {
      keys.forEach((k) => seen.current?.add(k));
      return;
    }
    for (const n of items.filter((i) => !i.read_at)) {
      const key = `${n.id}:${n.created_at}`;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      try {
        const notif = new Notification(n.title, { body: n.body, tag: n.id, icon: "/favicon.svg" });
        notif.onclick = () => {
          window.focus();
          if (n.link) onOpen(n.link);
          notif.close();
        };
      } catch {
        /* contexte non autorisé (ex. HTTP hors localhost) */
      }
    }
  }, [items, permission, onOpen]);

  return { permission, enable };
}
