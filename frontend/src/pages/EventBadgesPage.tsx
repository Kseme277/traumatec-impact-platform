import { useState } from "react";
import { Link, useParams } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import PageMeta from "../components/common/PageMeta";
import { useTipSWR } from "../lib/swr";
import Card from "../components/adminlte/Card";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { showError } from "../lib/swal";
import { badgeName, downloadBadgesDocx, fetchBadges, type BadgeDocxFormat, type BadgeDocxLayout, type BadgeItem } from "../api/registration";
import { BadgeSentIcon, useBadgeActions } from "../features/participants/BadgeActions";
import { fetchEvent } from "../api/events";
import { useRoleLabel } from "../features/participants/RoleSelect";
import { useTranslation } from "../i18n/useTranslation";

export default function EventBadgesPage() {
  const { id = "" } = useParams();
  const { t, localeTag } = useTranslation();
  const roleLabel = useRoleLabel();
  const { data: event } = useTipSWR(["event", id] as const, (token) => fetchEvent(token, id));
  const { data, isLoading, error, mutate } = useTipSWR(["badges", id] as const, (token) => fetchBadges(token, id));
  const badges: BadgeItem[] = Array.isArray(data) ? data : (data?.items ?? []);
  const { getToken } = useAuth();
  const [scope, setScope] = useState<"all" | "apprenant" | "enseignant" | "selected">("all");
  const [format, setFormat] = useState<BadgeDocxFormat>("cr80");
  const [layout, setLayout] = useState<BadgeDocxLayout>("card");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const fmtDate = (d?: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(localeTag, { day: "numeric", month: "long", year: "numeric" }) : "");
  const dates = event
    ? event.end_date && event.end_date !== event.start_date
      ? `${fmtDate(event.start_date)} – ${fmtDate(event.end_date)}`
      : fmtDate(event.start_date)
    : "";
  const { sending, sendBadges } = useBadgeActions(id, () => void mutate());

  const toggleChecked = (pid: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });

  const downloadWord = async () => {
    setBusy(true);
    try {
      const token = await getApiToken(getToken);
      await downloadBadgesDocx(token, id, {
        size: format,
        layout,
        role: scope === "apprenant" || scope === "enseignant" ? scope : undefined,
        participantIds: scope === "selected" ? [...checked] : undefined,
      });
    } catch (err) {
      await showError(t("badges.docxError"), err instanceof Error ? err.message : "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageMeta title={t("badges.pageTitle")} description={t("badges.pageDesc")} />
      <div className="tip-no-print">
        <AdminBreadcrumb
          pageTitle={t("badges.pageTitle")}
          crumbs={[
            { label: t("nav.certificates"), to: "/certificats" },
            ...(event ? [{ label: event.title, to: `/certificats?event=${id}` }] : []),
          ]}
        />
        <div className="mb-3 d-flex flex-wrap" style={{ gap: 8 }}>
          <Link to={`/certificats?event=${id}`} className="btn btn-default">
            <i className="fas fa-arrow-left mr-1" />
            {t("attendance.backToParticipants")}
          </Link>
          <button type="button" className="btn btn-tip" disabled={badges.length === 0} onClick={() => window.print()}>
            <i className="fas fa-print mr-1" />
            {t("badges.print")}
          </button>
          <span className="text-muted align-self-center">{t("badges.hint")}</span>
        </div>
        <Card title={t("badges.docxTitle")}>
          <div className="form-row align-items-end">
            <div className="form-group col-md-4">
              <label>{t("badges.docxTitle")}</label>
              <div>
                {(
                  [
                    ["all", t("badges.docxAll")],
                    ["apprenant", t("badges.docxLearners")],
                    ["enseignant", t("badges.docxTeachers")],
                    ["selected", t("badges.docxSelected").replace("{n}", String(checked.size))],
                  ] as const
                ).map(([value, label]) => (
                  <div className="custom-control custom-radio custom-control-inline" key={value}>
                    <input
                      type="radio"
                      className="custom-control-input"
                      id={`badge-scope-${value}`}
                      checked={scope === value}
                      onChange={() => setScope(value)}
                    />
                    <label className="custom-control-label" htmlFor={`badge-scope-${value}`}>
                      {label}
                    </label>
                  </div>
                ))}
              </div>
            </div>
            <div className="form-group col-md-2">
              <label htmlFor="badge-layout">{t("badges.layoutLabel")}</label>
              <select id="badge-layout" className="form-control" value={layout} onChange={(e) => setLayout(e.target.value as BadgeDocxLayout)}>
                <option value="card">{t("badges.layoutCard")}</option>
                <option value="sheet">{t("badges.layoutSheet")}</option>
              </select>
            </div>
            <div className="form-group col-md-3">
              <label htmlFor="badge-format">{t("badges.docxFormat")}</label>
              <select id="badge-format" className="form-control" value={format} onChange={(e) => setFormat(e.target.value as BadgeDocxFormat)}>
                <option value="cr80">{t("badges.sizeCr80")}</option>
                <option value="large">{t("badges.sizeLarge")}</option>
              </select>
            </div>
            <div className="form-group col-md-3">
              <button
                type="button"
                className="btn btn-tip btn-block mb-1"
                disabled={busy || badges.length === 0 || (scope === "selected" && checked.size === 0)}
                onClick={() => void downloadWord()}
              >
                <i className={`fas ${busy ? "fa-spinner fa-spin" : "fa-file-word"} mr-1`} />
                {t("badges.docxDownload")}
              </button>
              <button
                type="button"
                className="btn btn-default btn-block"
                disabled={sending || badges.length === 0 || (scope === "selected" && checked.size === 0)}
                onClick={() => void sendBadges(scope === "selected" ? [...checked] : undefined)}
              >
                <i className={`fas ${sending ? "fa-spinner fa-spin" : "fa-paper-plane"} mr-1`} />
                {scope === "selected" ? t("badges.sendSelected").replace("{n}", String(checked.size)) : t("badges.sendAll")}
              </button>
            </div>
          </div>
          <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
            <button type="button" className="btn btn-sm btn-default" onClick={() => { setChecked(new Set(badges.flatMap((b) => (b.participant_id ? [b.participant_id] : [])))); setScope("selected"); }}>
              {t("badges.selectAll")}
            </button>
            <button type="button" className="btn btn-sm btn-default" onClick={() => setChecked(new Set())}>
              {t("badges.selectNone")}
            </button>
            <small className="text-muted">{layout === "card" ? t("badges.docxCardHint") : t("badges.docxHint")}</small>
          </div>
        </Card>
      </div>

      {isLoading && badges.length === 0 ? (
        <div className="py-4 text-muted tip-no-print">
          <i className="fas fa-spinner fa-spin mr-2" />
          {t("common.loading")}
        </div>
      ) : error ? (
        <div className="alert alert-warning tip-no-print">{t("badges.loadError")}</div>
      ) : badges.length === 0 ? (
        <p className="text-muted tip-no-print">{t("badges.empty")}</p>
      ) : (
        <div className="tip-bcard-sheet">
          {badges.map((b) => (
            <div className={`tip-bcard tip-bcard-${b.role === "enseignant" || b.role === "responsable" ? b.role : "participant"}`} key={b.badge_code}>
              <input
                type="checkbox"
                className="tip-no-print tip-bcard-check"
                checked={!!b.participant_id && checked.has(b.participant_id)}
                onChange={() => { if (b.participant_id) toggleChecked(b.participant_id); setScope("selected"); }}
                aria-label={badgeName(b)}
              />
              <div className="tip-bcard-top">
                <div className="tip-bcard-event">{event?.title}</div>
                <div className="tip-bcard-place">{[event?.city, event?.country].filter(Boolean).join(", ")}</div>
              </div>
              {dates ? <div className="tip-bcard-dates">{dates}</div> : null}
              <div className="tip-bcard-person">
                <div className="tip-bcard-name">
                  {badgeName(b)} <span className="tip-no-print"><BadgeSentIcon sentAt={b.badge_sent_at} localeTag={localeTag} /></span>
                </div>
                {b.institution ? <div className="tip-bcard-inst">{b.institution}</div> : null}
              </div>
              <div className="tip-bcard-qr">
                <span><QRCodeSVG value={b.badge_code} size={72} marginSize={0} fgColor="#0d416b" /></span>
                <span className="tip-bcard-code">N° {b.badge_code}</span>
              </div>
              <div className="tip-bcard-role">{roleLabel(b.role)}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
