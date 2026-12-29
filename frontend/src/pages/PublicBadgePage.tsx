import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import PageMeta from "../components/common/PageMeta";
import PublicLayout from "../layout/PublicLayout";
import { ApiError } from "../api/client";
import { fetchPublicBadge, publicBadgePdfUrl, publicBadgePngUrl, type PublicBadge } from "../api/registration";
import { useRoleLabel } from "../features/participants/RoleSelect";
import { useTranslation } from "../i18n/useTranslation";

/** Impression / « Enregistrer au format PDF » : page = taille nette du badge (90 x 142 mm), sans marge ni autre contenu. */
const PRINT_BADGE_CSS = `
@media print {
  @page { size: 90mm 142mm; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; width: 90mm; height: 142mm; }
  body * { visibility: hidden !important; }
  #tip-public-badge, #tip-public-badge * { visibility: visible !important; }
  #tip-public-badge {
    position: fixed !important; left: 0; top: 0; width: 90mm; height: 142mm; margin: 0 !important; padding: 0 !important;
    box-sizing: border-box; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important;
    overflow: hidden; break-inside: avoid;
  }
  #tip-public-badge img { display: block; width: 90mm !important; height: 142mm !important; max-width: none !important; }
}
`;

/** Page publique « Mon badge » : badge numérique, programme et support numérique (accès par le code du badge). */
export default function PublicBadgePage() {
  const { code = "" } = useParams();
  const { t, localeTag } = useTranslation();
  const roleLabel = useRoleLabel();
  const [data, setData] = useState<PublicBadge | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "notfound" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    fetchPublicBadge(code)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setState("ok");
      })
      .catch((err) => {
        if (cancelled) return;
        setState(err instanceof ApiError && err.status === 404 ? "notfound" : "failed");
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const fmtDate = (d: string | null, long = false) =>
    d
      ? new Date(`${d}T00:00:00`).toLocaleDateString(
          localeTag,
          long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : undefined,
        )
      : "";

  const days = useMemo(() => {
    const map = new Map<string, PublicBadge["program"]>();
    for (const item of data?.program ?? []) {
      const list = map.get(item.day) ?? [];
      list.push(item);
      map.set(item.day, list);
    }
    return [...map.entries()];
  }, [data]);

  const ev = data?.event;
  const dates = ev
    ? [fmtDate(ev.start_date), fmtDate(ev.end_date)].filter((v, i, a) => v && a.indexOf(v) === i).join(" → ")
    : "";
  const place = ev ? [ev.city, ev.country].filter(Boolean).join(", ") : "";

  let body;
  if (state === "loading") {
    body = (
      <div className="text-center py-4">
        <span className="spinner-border text-secondary" />
      </div>
    );
  } else if (state === "notfound") {
    body = <div className="alert alert-warning">{t("myBadge.notFound")}</div>;
  } else if (state === "failed" || !data || !ev) {
    body = <div className="alert alert-warning">{t("myBadge.unavailable")}</div>;
  } else {
    body = (
      <>
        <div className="tip-reg-card tip-badge-card text-center">
          <div id="tip-public-badge" className="d-inline-block">
            <img
              src={publicBadgePngUrl(code)}
              alt={`${t("myBadge.badgeAlt")} ${data.participant.full_name} (${roleLabel(data.participant.role)})`}
              style={{ width: "100%", maxWidth: 340, height: "auto", borderRadius: 12, boxShadow: "0 2px 12px rgba(15,23,42,.18)" }}
            />
          </div>
          <p className="text-muted small mt-2 mb-0 tip-no-print">{t("myBadge.showHint")}</p>
          <div className="mt-3 tip-no-print">
            <a href={publicBadgePdfUrl(code)} download={`badge-${code}.pdf`} className="btn btn-tip btn-lg">
              <i className="fas fa-download mr-2" />
              {t("myBadge.download")}
            </a>
            <button type="button" className="btn btn-outline-secondary btn-lg ml-2" onClick={() => window.print()}>
              <i className="fas fa-print mr-2" />
              {t("myBadge.print")}
            </button>
          </div>
        </div>

        <div className="tip-reg-card mt-3 tip-no-print">
          <h3 className="tip-reg-section">
            <i className="far fa-calendar-alt" /> {t("myBadge.program")}
          </h3>
          {days.length === 0 ? (
            <p className="text-muted mb-0">{t("myBadge.noProgram")}</p>
          ) : (
            days.map(([day, items]) => (
              <div key={day} className="tip-prog-day">
                <div className="tip-prog-day-title">{fmtDate(day, true)}</div>
                <ul className="tip-prog-list">
                  {items.map((p, i) => (
                    <li key={`${day}-${i}`}>
                      <span className="tip-prog-time">
                        {p.start_time ? `${p.start_time}${p.end_time ? ` – ${p.end_time}` : ""}` : "—"}
                      </span>
                      <span className="tip-prog-main">
                        <strong>{p.title}</strong>
                        {p.speaker_name ? <span className="text-muted"> · {p.speaker_name}</span> : null}
                        {p.room ? (
                          <span className="text-muted small d-block">
                            {t("myBadge.room")} : {p.room}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>

        {data.support.length > 0 ? (
          <div className="tip-reg-card mt-3 tip-no-print">
            <h3 className="tip-reg-section">
              <i className="fas fa-folder-open" /> {t("myBadge.support")}
            </h3>
            <ul className="list-unstyled mb-0">
              {data.support.map((s) => (
                <li key={s.url} className="mb-2">
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    <i className="fas fa-external-link-alt mr-2" />
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <>
      <style>{PRINT_BADGE_CSS}</style>
      <PageMeta title={ev?.title ?? t("myBadge.pageTitle")} description={t("myBadge.pageDesc")} />
      <PublicLayout wide>
        {ev ? (
          <div className="tip-reg-banner">
            <span className="tip-logo-circle">
              <img src="/images/logo/tip-logo.svg" alt="TIP" />
            </span>
            <div className="tip-reg-banner-text">
              <div className="tip-reg-kicker">{t("myBadge.kicker")}</div>
              <h1>{ev.title}</h1>
              <div className="tip-reg-meta">
                {dates ? (
                  <span>
                    <i className="far fa-calendar-alt mr-1" />
                    {dates}
                  </span>
                ) : null}
                {place ? (
                  <span>
                    <i className="fas fa-map-marker-alt mr-1" />
                    {place}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
        {body}
      </PublicLayout>
    </>
  );
}
