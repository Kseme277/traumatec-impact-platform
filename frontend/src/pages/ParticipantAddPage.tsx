import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import PageMeta from "../components/common/PageMeta";
import Card from "../components/adminlte/Card";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { ApiError } from "../api/client";
import { addParticipant, type PaymentStatus } from "../api/registration";
import { useSelectableEvents } from "../features/events/useSelectableEvents";
import ParticipantFields, {
  EMPTY_PARTICIPANT_FORM,
  participantFormValid,
} from "../features/participants/ParticipantFields";
import { useTranslation } from "../i18n/useTranslation";
import { showError, showSuccess } from "../lib/swal";

export default function ParticipantAddPage() {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [eventId, setEventId] = useState(searchParams.get("event") ?? "");
  const [form, setForm] = useState(EMPTY_PARTICIPANT_FORM);
  const [payment, setPayment] = useState<PaymentStatus>("pending");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const { events } = useSelectableEvents({ sortBy: "start_date", sortDir: "desc" });
  const selected = useMemo(() => events.find((e) => e.id === eventId) ?? null, [events, eventId]);
  const paid = Boolean(selected?.registration_paid);

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!eventId || !participantFormValid(form)) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      const created = await addParticipant(token, eventId, { ...form, payment_status: paid ? payment : "not_required" }, photo);
      await showSuccess(t("pm.created"));
      navigate(`/participants/${created.id}`);
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 409
          ? t("pm.errDuplicate")
          : err instanceof ApiError && err.status === 422
            ? err.message || t("pm.errInvalid")
            : err instanceof Error
              ? err.message
              : "";
      await showError(t("registration.adminAddError"), message);
    } finally {
      setSaving(false);
    }
  };

  const eventInvalid = submitted && !eventId;

  return (
    <>
      <PageMeta title={t("pm.addTitle")} description={t("pm.addTitle")} />
      <AdminBreadcrumb pageTitle={t("pm.addTitle")} crumbs={[{ label: t("pm.listTitle"), to: "/participants" }]} />

      <form onSubmit={submit} noValidate className="form-horizontal">
        <Card
          title={t("pm.addTitle")}
          footer={
            <>
              <button type="button" className="btn btn-default mr-2" onClick={() => navigate("/participants")} disabled={saving}>
                {t("common.cancel")}
              </button>
              <button type="submit" className="btn btn-tip" disabled={saving}>
                {saving ? t("common.saving") : t("common.save")}
              </button>
            </>
          }
        >
          <div className="form-group row">
            <label htmlFor="pa-event" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
              {t("pm.event")}
              <span className="text-danger ml-1" aria-hidden="true">
                *
              </span>
            </label>
            <div className="col-sm-9">
              <select
                id="pa-event"
                className={`form-control${eventInvalid ? " is-invalid" : ""}`}
                value={eventId}
                onChange={(e) => setEventId(e.target.value)}
              >
                <option value="">{t("pm.selectEvent")}</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {[ev.project_number, ev.title].filter(Boolean).join(" — ")}
                  </option>
                ))}
              </select>
              {eventInvalid ? <div className="invalid-feedback d-block">{t("registration.required")}</div> : null}
            </div>
          </div>

          <ParticipantFields value={form} onChange={setForm} submitted={submitted} horizontal idPrefix="pa" />

          {paid ? (
            <div className="form-group row">
              <label htmlFor="pa-payment" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
                {t("pm.paymentStatus")}
              </label>
              <div className="col-sm-9">
                <select id="pa-payment" className="form-control" value={payment} onChange={(e) => setPayment(e.target.value as PaymentStatus)}>
                  <option value="pending">{t("pm.paymentPending")}</option>
                  <option value="paid">{t("pm.paymentPaid")}</option>
                  <option value="not_required">{t("pm.paymentNot_required")}</option>
                </select>
              </div>
            </div>
          ) : null}

          <div className="form-group row">
            <label htmlFor="pa-photo" className="col-sm-3 col-form-label text-sm-right font-weight-bold">
              {t("registration.photoOptional")}
            </label>
            <div className="col-sm-9">
              <input
                id="pa-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="form-control-file"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              />
              {preview ? (
                <div className="mt-2 d-flex align-items-center">
                  <img src={preview} alt={t("pm.photoPreview")} className="img-circle elevation-1" style={{ width: 96, height: 96, objectFit: "cover" }} />
                  <button type="button" className="btn btn-link text-danger ml-2" onClick={() => setPhoto(null)}>
                    {t("pm.photoRemove")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      </form>
    </>
  );
}
