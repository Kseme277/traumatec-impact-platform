import { useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import Card from "../../components/adminlte/Card";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTheme } from "../../context/ThemeContext";
import {
  fetchEventIntegrations,
  inviteAll,
  removeIntegrationLink,
  saveIntegrationLink,
  setParticipation,
  type ActivityState,
  type EventProviderInfo,
  type ProviderId,
} from "../../api/integrations";
import { CATALOG } from "../integrations/catalog";
import { useRoleLabel } from "../participants/RoleSelect";
import { apexThemeOptions, CHART_COLORS, chartMutedTextColor } from "../../lib/chartTheme";
import { getApiToken } from "../../lib/apiToken";
import { showError, showToast } from "../../lib/swal";
import { revalidateTipKeys, useTipSWR } from "../../lib/swr";
import { useTranslation } from "../../i18n/useTranslation";

const TXT = {
  title: { fr: "Activités en ligne", en: "Online activities" },
  hint: {
    fr: "Associez un cours Moodle et/ou une enquête SurveyMonkey à l'événement, invitez les participants et suivez qui a participé. Sans connexion API, vous mettez à jour les statuts à la main ; les métriques se calculent dans tous les cas.",
    en: "Link a Moodle course and/or a SurveyMonkey survey to the event, invite participants and follow who took part. Without an API connection you update statuses by hand; metrics are computed either way.",
  },
  notConfigured: { fr: "Connexion non configurée", en: "Connection not configured" },
  connected: { fr: "Connexion disponible", en: "Connection available" },
  externalId: { fr: "Identifiant (cours / enquête)", en: "ID (course / survey)" },
  url: { fr: "Lien pour les participants", en: "Link for participants" },
  name: { fr: "Nom affiché", en: "Display name" },
  save: { fr: "Enregistrer le lien", en: "Save link" },
  unlink: { fr: "Retirer", en: "Remove" },
  invite: { fr: "Inviter tous les participants", en: "Invite all participants" },
  invited: { fr: "Invités", en: "Invited" },
  started: { fr: "Commencé", en: "Started" },
  completed: { fr: "Terminé", en: "Completed" },
  rate: { fr: "Taux d'achèvement", en: "Completion rate" },
  score: { fr: "Note moyenne", en: "Average score" },
  coverage: { fr: "Couverture", en: "Coverage" },
  person: { fr: "Participant", en: "Participant" },
  role: { fr: "Rôle", en: "Role" },
  notInvited: { fr: "Non invité", en: "Not invited" },
  search: { fr: "Rechercher un participant…", en: "Search a participant…" },
  saved: { fr: "Lien enregistré", en: "Link saved" },
  invitedDone: { fr: "{n} participant(s) invité(s)", en: "{n} participant(s) invited" },
  openLink: { fr: "Ouvrir", en: "Open" },
  disabled: { fr: "Désactivée", en: "Disabled" },
  disabledHint: { fr: "Cette intégration est désactivée. Activez-la pour relier un cours ou une enquête à cet événement.", en: "This integration is disabled. Enable it to link a course or survey to this event." },
  enable: { fr: "Activer", en: "Enable" },
  manage: { fr: "Gérer les intégrations", en: "Manage integrations" },
  more: { fr: "Autres intégrations", en: "Other integrations" },
  soon: { fr: "Bientôt", en: "Soon" },
} as const;

const STATUS_LABEL = { invited: TXT.invited, started: TXT.started, completed: TXT.completed };

function ProviderCard({ eventId, info, lang, onChanged }: { eventId: string; info: EventProviderInfo; lang: "fr" | "en"; onChanged: () => Promise<void> }) {
  const { getToken } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [form, setForm] = useState({ external_id: "", url: "", title: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm({ external_id: info.link?.external_id ?? "", url: info.link?.url ?? "", title: info.link?.title ?? "" });
  }, [info.link?.external_id, info.link?.url, info.link?.title]);

  const run = async (fn: (token: string | null) => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    try {
      await fn(await getApiToken(getToken));
      if (okMsg) void showToast(okMsg, "success");
      await onChanged();
    } catch (err) {
      await showError("Erreur", err instanceof Error ? err.message : "");
    } finally {
      setBusy(false);
    }
  };

  const m = info.metrics;
  const options: ApexOptions = {
    ...apexThemeOptions(isDark),
    chart: { type: "donut", background: "transparent", foreColor: chartMutedTextColor(isDark), toolbar: { show: false } },
    labels: [TXT.completed[lang], TXT.started[lang], TXT.invited[lang]],
    colors: [CHART_COLORS.success, CHART_COLORS.warning, isDark ? "#6c757d" : "#ced4da"],
    legend: { position: "bottom", fontSize: "12px" },
    dataLabels: { enabled: false },
    stroke: { width: 0 },
    plotOptions: { pie: { donut: { size: "70%", labels: { show: true, total: { show: true, label: TXT.rate[lang], formatter: () => `${m.completion_rate} %` } } } } },
  };

  return (
    <Card
      title={
        <>
          <img src={CATALOG.find((c) => c.provider === info.provider)?.logo} alt="" width={22} height={22} className="mr-2" style={{ verticalAlign: "-4px" }} />
          {info.name}
          <span className={`badge ml-2 ${info.configured ? "badge-success" : "badge-secondary"}`}>{info.configured ? TXT.connected[lang] : TXT.notConfigured[lang]}</span>
        </>
      }
    >
      <div className="row">
        <div className="col-lg-5 mb-3">
          <div className="form-group">
            <label className="small text-muted mb-1">{TXT.name[lang]}</label>
            <input className="form-control" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="small text-muted mb-1">{TXT.externalId[lang]}</label>
            <input className="form-control" value={form.external_id} onChange={(e) => setForm({ ...form, external_id: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="small text-muted mb-1">{TXT.url[lang]}</label>
            <input className="form-control" placeholder="https://" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          </div>
          <div className="d-flex flex-wrap" style={{ gap: ".5rem" }}>
            <button type="button" className="btn btn-tip btn-sm" disabled={busy} onClick={() => void run((t) => saveIntegrationLink(t, eventId, info.provider, form), TXT.saved[lang])}>
              <i className="fas fa-save mr-1" />
              {TXT.save[lang]}
            </button>
            {info.link ? (
              <>
                {info.link.url ? (
                  <a className="btn btn-default btn-sm" href={info.link.url} target="_blank" rel="noopener noreferrer">
                    <i className="fas fa-external-link-alt mr-1" />
                    {TXT.openLink[lang]}
                  </a>
                ) : null}
                <button type="button" className="btn btn-default btn-sm" disabled={busy} onClick={() => void run((t) => removeIntegrationLink(t, eventId, info.provider))}>
                  {TXT.unlink[lang]}
                </button>
              </>
            ) : null}
          </div>
        </div>

        <div className="col-lg-4 mb-3">
          <div className="tip-act-stats">
            {(
              [
                ["fas fa-user-plus", "info", TXT.coverage[lang], `${m.coverage} %`],
                ["fas fa-paper-plane", "orange", TXT.invited[lang], m.invited],
                ["fas fa-check-circle", "success", TXT.completed[lang], m.completed],
                ["fas fa-star", "purple", TXT.score[lang], m.avg_score ?? "—"],
              ] as const
            ).map(([icon, color, label, value]) => (
              <div className="tip-act-stat" key={label}>
                <span className={`tip-act-icon tip-bg-${color}`}>
                  <i className={icon} />
                </span>
                <div>
                  <span className="tip-act-label">{label}</span>
                  <strong>{value}</strong>
                </div>
              </div>
            ))}
          </div>
          {info.link ? (
            <button
              type="button"
              className="btn btn-outline-primary btn-sm btn-block mt-3"
              disabled={busy}
              onClick={() =>
                void run(async (t) => {
                  const r = await inviteAll(t, eventId, info.provider);
                  void showToast(TXT.invitedDone[lang].replace("{n}", String(r.invited)), "success");
                })
              }
            >
              <i className="fas fa-paper-plane mr-1" />
              {TXT.invite[lang]}
            </button>
          ) : null}
        </div>

        <div className="col-lg-3 mb-3">
          {m.invited > 0 ? (
            <Chart type="donut" height={230} options={options} series={[m.completed, Math.max(0, m.started - m.completed), Math.max(0, m.invited - m.started)]} />
          ) : (
            <div className="tip-act-empty">
              <i className="far fa-paper-plane" />
              <span>{TXT.notInvited[lang]}</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Onglet « Activités en ligne » : liens Moodle / SurveyMonkey, invitations, métriques et statut par participant. */
export default function EventActivitiesPanel({ eventId }: { eventId: string }) {
  const { locale } = useTranslation();
  const lang: "fr" | "en" = locale === "en" ? "en" : "fr";
  const { getToken } = useAuth();
  const roleLabel = useRoleLabel();
  const { isAdmin } = useTipAuth();
  const [q, setQ] = useState("");
  const { data, mutate } = useTipSWR(["event-integrations", eventId] as const, (token) => fetchEventIntegrations(token, eventId), { refreshInterval: 30000 });
  const refresh = async () => {
    await mutate();
    await revalidateTipKeys("event");
  };

  const people = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.participants ?? []).filter((p) => !needle || `${p.full_name} ${p.institution ?? ""}`.toLowerCase().includes(needle));
  }, [data, q]);

  const change = async (participantId: string, provider: ProviderId, status: ActivityState["status"] | "", score?: number | null) => {
    if (!status) return;
    try {
      await setParticipation(await getApiToken(getToken), eventId, provider, participantId, { status, score: status === "completed" ? score ?? null : null });
      await refresh();
    } catch (err) {
      await showError("Erreur", err instanceof Error ? err.message : "");
    }
  };

  if (!data) return <p className="text-muted">…</p>;

  return (
    <>
      <p className="text-muted">{TXT.hint[lang]}</p>
      <div className="row">
        {data.providers.map((p) =>
          p.enabled ? (
            <div className="col-12" key={p.provider}>
              <ProviderCard eventId={eventId} info={p} lang={lang} onChanged={refresh} />
            </div>
          ) : (
            <div className="col-12" key={p.provider}>
              <div className="tip-act-off">
                <img src={CATALOG.find((c) => c.provider === p.provider)?.logo} alt="" width={28} height={28} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{p.name}</strong>
                  <span className="badge badge-secondary ml-2">{TXT.disabled[lang]}</span>
                  <div className="small text-muted">{TXT.disabledHint[lang]}</div>
                </div>
                {isAdmin ? (
                  <Link to="/admin/integrations" className="btn btn-default btn-sm">
                    <i className="fas fa-cog mr-1" />
                    {TXT.enable[lang]}
                  </Link>
                ) : null}
              </div>
            </div>
          ),
        )}
      </div>

      <h6 className="text-muted text-uppercase small mt-2">{TXT.more[lang]}</h6>
      <div className="d-flex flex-wrap mb-3" style={{ gap: ".6rem" }}>
        {CATALOG.filter((c) => !c.provider).map((c) => (
          <span className="tip-act-soon" key={c.id} title={c.description[lang]}>
            <img src={c.logo} alt="" width={20} height={20} />
            {c.name}
            <span className="badge badge-secondary ml-2">{TXT.soon[lang]}</span>
          </span>
        ))}
        {isAdmin ? (
          <Link to="/admin/integrations" className="btn btn-default btn-sm ml-auto">
            <i className="fas fa-plug mr-1" />
            {TXT.manage[lang]}
          </Link>
        ) : null}
      </div>

      <Card title={TXT.title[lang]}>
        <input className="form-control mb-3" style={{ maxWidth: 340 }} placeholder={TXT.search[lang]} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="table-responsive">
          <table className="table table-hover table-sm mb-0">
            <thead>
              <tr>
                <th>{TXT.person[lang]}</th>
                <th>{TXT.role[lang]}</th>
                {data.providers.filter((p) => p.enabled).map((p) => (
                  <th key={p.provider}>
                    <i className={`${p.icon} mr-1`} />
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.participant_id}>
                  <td>{person.full_name}</td>
                  <td>{roleLabel(person.role)}</td>
                  {data.providers.filter((p) => p.enabled).map((p) => {
                    const a = person.activities[p.provider];
                    return (
                      <td key={p.provider} style={{ minWidth: 190 }}>
                        <div className="d-flex align-items-center" style={{ gap: 6 }}>
                          <select
                            className="form-control form-control-sm"
                            value={a?.status ?? ""}
                            onChange={(e) => void change(person.participant_id, p.provider, e.target.value as ActivityState["status"] | "", a?.score)}
                          >
                            <option value="">{TXT.notInvited[lang]}</option>
                            {(Object.keys(STATUS_LABEL) as Array<keyof typeof STATUS_LABEL>).map((st) => (
                              <option key={st} value={st}>
                                {STATUS_LABEL[st][lang]}
                              </option>
                            ))}
                          </select>
                          {a?.status === "completed" ? (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              className="form-control form-control-sm"
                              style={{ width: 70 }}
                              defaultValue={a.score ?? ""}
                              title={TXT.score[lang]}
                              onBlur={(e) => void change(person.participant_id, p.provider, "completed", e.target.value === "" ? null : Number(e.target.value))}
                            />
                          ) : null}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
