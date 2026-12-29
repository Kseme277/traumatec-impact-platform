import { useCallback, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { confirmAction, showError, showSuccess, showWarning } from "../../lib/swal";
import {
  downloadBadgesDocx,
  fetchBadges,
  sendEventBadges,
  sendParticipantBadge,
  type BadgeDocxFormat,
  type BadgeDocxLayout,
  type BadgeItem,
} from "../../api/registration";
import { useTranslation } from "../../i18n/useTranslation";

/** Menu déroulant « Badges Word » : 1 badge par page (taille du badge) ou planche A4, en CR80 ou grand format. */
export function BadgeWordMenu({
  onPick,
  busy = false,
  disabled = false,
  className = "",
  cardOnly = false,
}: {
  onPick: (layout: BadgeDocxLayout, size: BadgeDocxFormat) => void;
  busy?: boolean;
  disabled?: boolean;
  className?: string;
  /** Fiche individuelle : uniquement « 1 badge par page » (taille du badge). */
  cardOnly?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const items: Array<[BadgeDocxLayout, BadgeDocxFormat, string]> = [
    ["card", "cr80", t("badges.wordCardCr80")],
    ["card", "large", t("badges.wordCardLarge")],
    ["sheet", "cr80", t("badges.wordSheetCr80")],
    ["sheet", "large", t("badges.wordSheetLarge")],
  ];
  return (
    <div className={`btn-group ${className}`}>
      <button type="button" className="btn btn-default dropdown-toggle" disabled={disabled || busy} onClick={() => setOpen((v) => !v)}>
        <i className={`fas ${busy ? "fa-spinner fa-spin" : "fa-file-word"} mr-1`} />
        {t("badges.wordMenu")}
      </button>
      <div className={`dropdown-menu${open ? " show" : ""}`} onClick={() => setOpen(false)}>
        {items.filter(([layout]) => !cardOnly || layout === "card").map(([layout, size, label], i) => (
          <span key={`${layout}-${size}`}>
            {i === 2 ? <div className="dropdown-divider" /> : null}
            <button type="button" className="dropdown-item" onClick={() => onPick(layout, size)}>
              {label}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Téléchargement Word + envoi par e-mail (avec confirmation et résumé) pour un événement. */
export function useBadgeActions(eventId: string, onSent?: () => void) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);

  const downloadWord = useCallback(
    async (layout: BadgeDocxLayout, size: BadgeDocxFormat, participantIds?: string[]) => {
      setBusy(true);
      try {
        const token = await getApiToken(getToken);
        await downloadBadgesDocx(token, eventId, { layout, size, participantIds });
      } catch (err) {
        await showError(t("badges.docxError"), err instanceof Error ? err.message : "");
      } finally {
        setBusy(false);
      }
    },
    [eventId, getToken, t],
  );

  /** ``participantIds`` vide/absent : tous les participants de l'événement ayant une adresse e-mail. */
  const sendBadges = useCallback(
    async (participantIds?: string[]) => {
      setSending(true);
      try {
        const token = await getApiToken(getToken);
        const data = await fetchBadges(token, eventId);
        let badges: BadgeItem[] = Array.isArray(data) ? data : (data?.items ?? []);
        if (participantIds?.length) {
          const wanted = new Set(participantIds);
          badges = badges.filter((b) => b.participant_id && wanted.has(b.participant_id));
        }
        const withEmail = badges.filter((b) => b.has_email);
        if (withEmail.length === 0) {
          await showWarning(t("badges.confirmTitle"), t("badges.noRecipients"));
          return;
        }
        const ok = await confirmAction({
          title: t("badges.confirmTitle"),
          text: t("badges.confirmText")
            .replace("{n}", String(withEmail.length))
            .replace("{m}", String(badges.length - withEmail.length)),
          confirmText: t("badges.confirmBtn"),
          cancelText: t("common.cancel"),
        });
        if (!ok.isConfirmed) return;
        const result = await sendEventBadges(
          token,
          eventId,
          withEmail.flatMap((b) => (b.participant_id ? [b.participant_id] : [])),
        );
        const text =
          t("badges.summaryText")
            .replace("{sent}", String(result.sent))
            .replace("{failed}", String(result.failed))
            .replace("{skipped}", String(badges.length - withEmail.length + result.skipped_no_email)) +
          (result.failures.length ? `\n${result.failures.map((f) => f.full_name).join(", ")}` : "");
        await (result.failed ? showWarning(t("badges.summaryTitle"), text) : showSuccess(t("badges.summaryTitle"), text));
        onSent?.();
      } catch (err) {
        await showError(t("badges.sendError"), err instanceof Error ? err.message : "");
      } finally {
        setSending(false);
      }
    },
    [eventId, getToken, onSent, t],
  );

  const sendOne = useCallback(
    async (participantId: string, email: string | null | undefined) => {
      if (!email) {
        await showWarning(t("badges.sendOne"), t("badges.noRecipients"));
        return;
      }
      const ok = await confirmAction({
        title: t("badges.resendOne"),
        text: t("badges.confirmOne").replace("{email}", email),
        confirmText: t("badges.confirmBtn"),
        cancelText: t("common.cancel"),
      });
      if (!ok.isConfirmed) return;
      setSending(true);
      try {
        const token = await getApiToken(getToken);
        await sendParticipantBadge(token, eventId, participantId);
        await showSuccess(t("badges.sendOne"), t("badges.sendOk").replace("{email}", email));
        onSent?.();
      } catch (err) {
        await showError(t("badges.sendError"), err instanceof Error ? err.message : "");
      } finally {
        setSending(false);
      }
    },
    [eventId, getToken, onSent, t],
  );

  return { busy, sending, downloadWord, sendBadges, sendOne };
}

/** Icône « badge envoyé » (avion en papier vert + date) ou « non envoyé » (grisée). */
export function BadgeSentIcon({ sentAt, localeTag }: { sentAt?: string | null; localeTag: string }) {
  const { t } = useTranslation();
  if (!sentAt) {
    return <i className="far fa-envelope text-muted" title={t("badges.notSent")} aria-label={t("badges.notSent")} style={{ opacity: 0.45 }} />;
  }
  const label = t("badges.sentOn").replace("{d}", new Date(sentAt).toLocaleString(localeTag));
  return <i className="fas fa-paper-plane text-success" title={label} aria-label={label} />;
}
