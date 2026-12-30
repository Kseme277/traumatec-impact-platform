import BackLink from "../components/common/BackLink";
import { fetchIssuedCertificates } from "../api/certificates";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import PageMeta from "../components/common/PageMeta";
import Card from "../components/adminlte/Card";
import { Modal } from "../components/ui/modal";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { ApiError } from "../api/client";
import { fetchParticipantDetail } from "../api/participants";
import {
  downloadParticipantBadgeDocx,
  fetchBadgePngUrl,
  fetchParticipantActivity,
  updateParticipantInfo,
  updateParticipantPayment,
  uploadParticipantPhoto,
  type ActivityEvent,
  type BadgeDocxFormat,
  type BadgeDocxLayout,
  type PaymentStatus,
} from "../api/registration";
import { formatEventDateRange } from "../features/events/eventDates";
import ParticipantAvatar from "../features/participants/ParticipantAvatar";
import ParticipantFields, {
  participantFormValid,
  type ParticipantFormValues,
} from "../features/participants/ParticipantFields";
import { RoleBadge } from "../features/participants/participantBadges";
import { BadgeSentIcon, BadgeWordMenu, useBadgeActions } from "../features/participants/BadgeActions";
import { useTranslation } from "../i18n/useTranslation";
import { showError, showSuccess } from "../lib/swal";
import { useTipSWR } from "../lib/swr";

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="text-muted small text-uppercase font-weight-bold">{label}</div>
      <div style={{ wordBreak: "break-word" }}>{children || "—"}</div>
    </div>
  );
}

function StatBox({ icon, label, value, color = "tip-bg-info" }: { icon: string; label: string; value: React.ReactNode; color?: string }) {
  return (
    <div className="col-12 col-sm-6 col-lg-3">
      <div className="info-box mb-3">
        <span className={`info-box-icon ${color}`}>
          <i className={icon} />
        </span>
        <div className="info-box-content">
          <span className="info-box-text" style={{ whiteSpace: "normal" }}>{label}</span>
          <span className="info-box-number" style={{ fontSize: "1.1rem", whiteSpace: "normal" }}>{value}</span>
        </div>
      </div>
    </div>
  );
}

export default function ParticipantDetailPage() {
  const { participantId = "" } = useParams();
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState<ParticipantFormValues | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0);

  const { data: detail, isLoading, error, mutate } = useTipSWR(
    participantId ? (["participant-detail", participantId] as const) : null,
    (token) => fetchParticipantDetail(token, participantId),
  );
  const { data: activity } = useTipSWR(
    participantId ? (["participant-activity", participantId] as const) : null,
    async (token): Promise<ActivityEvent[]> => {
      const res = await fetchParticipantActivity(token, participantId);
      return Array.isArray(res) ? res : (res.events ?? res.items ?? []);
    },
  );

  const p = detail?.participant;
  const { sending, sendOne } = useBadgeActions(p?.event_id ?? "", () => void mutate());

  const { data: certs } = useTipSWR(
    p && activity && activity.length > 0
      ? (["participant-certs", participantId, activity.length] as const)
      : null,
    (token) =>
      fetchIssuedCertificates(
        token,
        p!.full_name,
        activity!.map((a) => a.event_id),
      ),
  );

  useEffect(() => {
    if (error) void showError(t("pm.notFound"), error.message);
  }, [error, t]);

  const openEdit = () => {
    if (!p) return;
    setForm({
      last_name: p.last_name ?? "",
      first_name: p.first_name ?? "",
      email: p.email ?? "",
      phone: p.phone ?? "",
      profession: p.profession ?? "",
      gender: p.gender === "F" || p.gender === "M" || p.gender === "X" ? p.gender : "",
      institution: p.hospital ?? "",
      role: p.certificate_role === "enseignant" ? "enseignant" : p.certificate_role === "responsable" ? "responsable" : "apprenant",
    });
    setPhoto(null);
    setSubmitted(false);
    setEditOpen(true);
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!p || !form || !participantFormValid(form)) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      await updateParticipantInfo(token, p.event_id, p.id, form);
      if (photo) {
        await uploadParticipantPhoto(token, p.id, photo);
        setPhotoVersion((v) => v + 1);
      }
      await mutate();
      setEditOpen(false);
      await showSuccess(t("pm.updated"));
    } catch (err) {
      const message = err instanceof ApiError && err.status === 409 ? t("pm.errDuplicate") : err instanceof Error ? err.message : "";
      await showError(t("pm.saveError"), message);
    } finally {
      setSaving(false);
    }
  };

  const changePayment = async (status: PaymentStatus) => {
    if (!p) return;
    try {
      const token = await getApiToken(getToken);
      await updateParticipantPayment(token, p.event_id, p.id, status);
      await mutate();
    } catch (err) {
      await showError(t("pm.saveError"), err instanceof Error ? err.message : "");
    }
  };

  const printBadge = async () => {
    if (!p) return;
    const win = window.open("", "_blank");
    try {
      const token = await getApiToken(getToken);
      const url = await fetchBadgePngUrl(token, p.event_id, p.id);
      if (win) {
        // @page = taille nette du badge (PNG 900 x 1417 -> 90 x 142 mm), sans marge
        win.document.write(
          `<!doctype html><title>Badge</title><style>@page{size:90mm 142mm;margin:0}html,body{margin:0;padding:0}img{display:block;width:90mm;height:142mm}</style><img src="${url}" onload="window.print()">`,
        );
        win.document.close();
      }
    } catch (err) {
      win?.close();
      await showError(t("pm.badgeError"), err instanceof Error ? err.message : "");
    }
  };

  const downloadWordBadge = async (layout: BadgeDocxLayout, size: BadgeDocxFormat) => {
    if (!p) return;
    try {
      const token = await getApiToken(getToken);
      await downloadParticipantBadgeDocx(token, p.event_id, p.id, size, layout);
    } catch (err) {
      await showError(t("badges.docxError"), err instanceof Error ? err.message : "");
    }
  };

  const stats = (() => {
    const list = activity ?? [];
    let present = 0;
    let total = 0;
    for (const ev of list) {
      const days = ev.days ?? ev.attendance ?? [];
      present += ev.present_days ?? days.filter((x) => x.present).length;
      total += ev.total_days ?? days.length;
    }
    const last = list.find((ev) => ev.title) ?? null;
    const eligible = list.filter((ev) => {
      const tot = ev.total_days ?? (ev.days ?? ev.attendance ?? []).length;
      const pr = ev.present_days ?? (ev.days ?? ev.attendance ?? []).filter((x) => x.present).length;
      return tot > 0 && pr === tot;
    }).length;
    return { events: list.length, present, total, rate: total > 0 ? Math.round((present / total) * 100) : null, last, eligible };
  })();
  const sourceLabel = (s?: string | null) =>
    s === "import" ? t("pm.sourceImport") : s === "manual" ? t("pm.sourceManual") : s === "form" || s === "public" ? t("pm.sourceForm") : s || "";
  const lastPlace = stats.last ? [stats.last.city, stats.last.country].filter(Boolean).join(", ") : "";

  const title = p?.full_name ?? t("pm.detailTitle");

  return (
    <>
      <PageMeta title={title} description={t("pm.detailTitle")} />
      <AdminBreadcrumb pageTitle={title} crumbs={[{ label: t("pm.listTitle"), to: "/participants" }]} />

      {isLoading && !p ? (
        <div className="py-5 text-muted">
          <i className="fas fa-spinner fa-spin mr-2" />
          {t("common.loading")}
        </div>
      ) : !p ? (
        <Card title={t("pm.detailTitle")}>
          <p className="text-muted mb-2">{t("pm.notFound")}</p>
          <BackLink to="/participants" className="btn btn-default">
            <i className="fas fa-arrow-left mr-1" />
            {t("pm.backToList")}
          </BackLink>
        </Card>
      ) : (
        <>
          <Card>
            <div className="d-flex flex-wrap align-items-center" style={{ gap: 24 }}>
              <ParticipantAvatar key={photoVersion} participantId={p.id} name={p.full_name} hasPhoto={Boolean(p.photo_key)} />
              <div className="flex-grow-1">
                <h3 className="mb-1">{p.full_name}</h3>
                <div className="mb-2">
                  <RoleBadge role={p.certificate_role} />
                  {p.hospital ? <span className="text-muted ml-2">{p.hospital}</span> : null}
                </div>
                <div className="text-muted">
                  {p.email ? (
                    <span className="mr-3">
                      <i className="far fa-envelope mr-1" />
                      {p.email}
                    </span>
                  ) : null}
                  {p.phone ? (
                    <span className="mr-3">
                      <i className="fas fa-phone mr-1" />
                      {p.phone}
                    </span>
                  ) : null}
                  {p.profession ? (
                    <span>
                      <i className="fas fa-briefcase mr-1" />
                      {p.profession}
                    </span>
                  ) : null}
                </div>
              </div>
              {p.badge_code ? (
                <div className="text-center">
                  <div className="small text-muted">{t("pm.badgeNumber")}</div>
                  <code className="font-weight-bold" style={{ fontSize: "1.1rem", letterSpacing: 1 }}>{p.badge_code}</code>
                </div>
              ) : null}
            </div>
            <div className="mt-3 d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
              <BackLink to="/participants" className="btn btn-default">
                <i className="fas fa-arrow-left mr-1" />
                {t("pm.backToList")}
              </BackLink>
              <button type="button" className="btn btn-tip" onClick={openEdit}>
                <i className="fas fa-pen mr-1" />
                {t("pm.edit")}
              </button>
              <button type="button" className="btn btn-default" onClick={() => void printBadge()}>
                <i className="fas fa-print mr-1" />
                {t("pm.printBadge")}
              </button>
              <BadgeWordMenu cardOnly onPick={(layout, size) => void downloadWordBadge(layout, size)} />
              <button
                type="button"
                className="btn btn-default"
                disabled={sending || !p.email}
                title={p.email ? undefined : t("badges.noRecipients")}
                onClick={() => void sendOne(p.id, p.email)}
              >
                <i className={`fas ${sending ? "fa-spinner fa-spin" : "fa-paper-plane"} mr-1`} />
                {p.badge_sent_at ? t("badges.resendOne") : t("badges.sendOne")}
              </button>
              {p.badge_code ? <BadgeSentIcon sentAt={p.badge_sent_at} localeTag={localeTag} /> : null}
            </div>
          </Card>

          <div className="row">
            <StatBox color="tip-bg-info" icon="fas fa-calendar-check" label={t("pm.statEvents")} value={stats.events} />
            <StatBox
              color="tip-bg-success"
              icon="fas fa-user-check"
              label={`${t("pm.statDays")} / ${t("pm.statRate").toLowerCase()}`}
              value={`${stats.present}/${stats.total}${stats.rate !== null ? ` (${stats.rate} %)` : ""}`}
            />
            <StatBox color="tip-bg-warning" icon="fas fa-certificate" label={t("pm.statCertificates")} value={stats.eligible} />
            <StatBox
              color="tip-bg-purple"
              icon="fas fa-flag"
              label={t("pm.statLast")}
              value={stats.last?.start_date ? new Date(stats.last.start_date).toLocaleDateString() : "—"}
            />
          </div>

          <Card title={t("pm.information")}>
            <div className="row px-2">
              <div className="col-md-6">
                <InfoRow label={t("registration.email")}>{p.email}</InfoRow>
                <InfoRow label={t("registration.phone")}>{p.phone}</InfoRow>
                <InfoRow label={t("registration.profession")}>{p.profession}</InfoRow>
                <InfoRow label={t("registration.gender")}>{p.gender ? t(`registration.gender${p.gender}`) : ""}</InfoRow>
                <InfoRow label={t("registration.institution")}>{p.hospital}</InfoRow>
              </div>
              <div className="col-md-6">
                <InfoRow label={t("pm.colLocation")}>{lastPlace}</InfoRow>
                <InfoRow label={t("pm.colSource")}>{sourceLabel(p.registration_source)}</InfoRow>
                <InfoRow label={t("pm.badge")}>{p.badge_code}</InfoRow>
                <div className="mb-3">
                  <div className="text-muted small text-uppercase font-weight-bold">{t("pm.paymentStatus")}</div>
                  <select
                className="form-control form-control-sm d-inline-block"
                style={{ width: "auto" }}
                aria-label={t("pm.paymentStatus")}
                value={(p.payment_status as PaymentStatus) || "not_required"}
                onChange={(e) => void changePayment(e.target.value as PaymentStatus)}
              >
                <option value="not_required">{t("pm.paymentNot_required")}</option>
                <option value="pending">{t("pm.paymentPending")}</option>
                <option value="paid">{t("pm.paymentPaid")}</option>
                  </select>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Certificats" noPadding={(certs?.length ?? 0) > 0}>
            {!certs || certs.length === 0 ? (
              <p className="text-muted mb-0">Aucun certificat émis pour ce participant.</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead>
                    <tr>
                      <th>Événement</th>
                      <th>Code</th>
                      <th>Émis le</th>
                      <th>Statut</th>
                      <th className="text-right">Authentification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((c) => (
                      <tr key={c.code}>
                        <td>
                          <Link to={`/evenements/${c.event_id}`}>{c.event_title}</Link>
                        </td>
                        <td className="text-monospace">{c.code}</td>
                        <td className="text-nowrap text-muted">{new Date(c.issued_at).toLocaleDateString()}</td>
                        <td>
                          <span className={`badge badge-${c.revoked ? "danger" : "info"}`}>{c.revoked ? "Révoqué" : "Valide"}</span>
                        </td>
                        <td className="text-right text-nowrap">
                          <Link to={`/verify/${c.code}`} target="_blank" className="btn btn-sm btn-outline-secondary mr-1">
                            <i className="fas fa-shield-alt mr-1" />
                            Vérifier
                          </Link>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/verify/${c.code}`)}
                            title="Copier le lien de vérification"
                          >
                            <i className="far fa-copy" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title={t("pm.journey")} noPadding={(activity?.length ?? 0) > 0}>
            {!activity || activity.length === 0 ? (
              <p className="text-muted mb-0">{t("pm.noJourney")}</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead>
                    <tr>
                      <th>{t("pm.colEvent")}</th>
                      <th>{t("pm.colDates")}</th>
                      <th>{t("pm.colPlace")}</th>
                      <th>{t("pm.colRole")}</th>
                      <th>{t("pm.colAttendance")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.map((ev) => {
                      const days = ev.days ?? ev.attendance ?? [];
                      const present = ev.present_days ?? days.filter((d) => d.present).length;
                      const totalDays = ev.total_days ?? days.length;
                      return (
                        <tr key={`${ev.event_id}-${ev.participant_id ?? ""}`}>
                          <td>
                            <Link to={`/evenements/${ev.event_id}`}>{ev.title ?? "—"}</Link>
                          </td>
                          <td className="text-nowrap text-muted">
                            {formatEventDateRange({ start_date: ev.start_date ?? null, end_date: ev.end_date ?? null })}
                          </td>
                          <td>{[ev.city, ev.country].filter(Boolean).join(", ") || "—"}</td>
                          <td>
                            <RoleBadge role={ev.role} />
                          </td>
                          <td>
                            {days.map((d) => (
                              <span
                                key={d.day}
                                className={`badge badge-${d.present ? "info" : "secondary"} mr-1`}
                                title={d.present ? t("attendance.present") : t("attendance.absent")}
                              >
                                {new Date(`${d.day}T00:00:00`).toLocaleDateString(undefined, { day: "2-digit", month: "short" })}
                                {" "}
                                <i className={`fas ${d.present ? "fa-check" : "fa-times"}`} />
                              </span>
                            ))}
                            <span className="text-muted small ml-1">
                              {t("pm.presentDays").replace("{present}", String(present)).replace("{total}", String(totalDays))}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} className="modal-lg">
            {form ? (
              <form onSubmit={saveEdit} noValidate>
                <div className="modal-header">
                  <h5 className="modal-title">{t("pm.editTitle")}</h5>
                </div>
                <div className="modal-body">
                  <ParticipantFields value={form} onChange={setForm} submitted={submitted} idPrefix="ed" />
                  <div className="form-group">
                    <label htmlFor="ed-photo">{t("registration.photoOptional")}</label>
                    <input
                      id="ed-photo"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="form-control-file"
                      onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-default" onClick={() => setEditOpen(false)}>
                    {t("common.cancel")}
                  </button>
                  <button type="submit" className="btn btn-tip" disabled={saving}>
                    {saving ? t("common.saving") : t("common.save")}
                  </button>
                </div>
              </form>
            ) : null}
          </Modal>
        </>
      )}
    </>
  );
}
