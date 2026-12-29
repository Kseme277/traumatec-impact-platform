import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import PageMeta from "../components/common/PageMeta";
import PublicLayout from "../layout/PublicLayout";
import RoleSelect from "../features/participants/RoleSelect";
import { ApiError } from "../api/client";
import {
  fetchPublicEvent,
  registerPublic,
  type GenderCode,
  type PublicEvent,
  type RegistrationResult,
  type RegistrationRole,
} from "../api/registration";
import { useTranslation } from "../i18n/useTranslation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FormState = {
  last_name: string;
  first_name: string;
  email: string;
  phone: string;
  profession: string;
  gender: GenderCode;
  institution: string;
  role: RegistrationRole;
  consent: boolean;
};

const EMPTY: FormState = {
  last_name: "",
  first_name: "",
  email: "",
  phone: "",
  profession: "",
  gender: "",
  institution: "",
  role: "apprenant",
  consent: false,
};

export default function PublicRegistrationPage() {
  const { eventId = "" } = useParams();
  const { t, localeTag } = useTranslation();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ok" | "notfound" | "failed">("loading");
  const [form, setForm] = useState<FormState>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<RegistrationResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    fetchPublicEvent(eventId)
      .then((data) => {
        if (cancelled) return;
        setEvent(data);
        setLoadState("ok");
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadState(err instanceof ApiError && (err.status === 404 || err.status === 422) ? "notfound" : "failed");
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const invalid = (key: keyof FormState): boolean => {
    if (!submitted) return false;
    if (key === "email") return !EMAIL_RE.test(form.email.trim());
    if (key === "consent") return !form.consent;
    if (key === "role" || key === "gender") return false;
    return !form[key].toString().trim();
  };
  const cls = (key: keyof FormState) => `form-control${invalid(key) ? " is-invalid" : ""}`;

  const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString(localeTag) : "");
  const dates = event
    ? [fmtDate(event.start_date), fmtDate(event.end_date)].filter((v, i, a) => v && a.indexOf(v) === i).join(" → ")
    : "";
  const place = event ? event.location || [event.city, event.country].filter(Boolean).join(", ") : "";
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    const ok =
      form.last_name.trim() &&
      form.first_name.trim() &&
      EMAIL_RE.test(form.email.trim()) &&
      form.phone.trim() &&
      form.profession.trim() &&
      form.institution.trim() &&
      form.consent;
    if (!ok) return;
    setSubmitting(true);
    try {
      const res = await registerPublic(eventId, {
        last_name: form.last_name.trim(),
        first_name: form.first_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        profession: form.profession.trim(),
        gender: form.gender || undefined,
        institution: form.institution.trim(),
        role: form.role,
        consent: true,
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403) setFormError(t("registration.errClosed"));
        else if (err.status === 409) setFormError(t("registration.errDuplicate"));
        else if (err.status === 422) setFormError(`${t("registration.errInvalid")} ${err.message}`.trim());
        else setFormError(t("registration.errUnavailable"));
      } else {
        setFormError(t("registration.errUnavailable"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const banner = event ? (
    <div className="tip-reg-banner">
      <span className="tip-logo-circle">
        <img src="/images/logo/tip-logo.svg" alt="TIP" />
      </span>
      <div className="tip-reg-banner-text">
        <div className="tip-reg-kicker">{t("registration.pageTitle")}</div>
        <h1>{event.title}</h1>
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
  ) : null;

  const field = (id: string, key: keyof FormState, label: string, extra: { type?: string; autoComplete?: string; err?: string } = {}) => (
    <div className="form-group col-md-6">
      <label htmlFor={id}>
        {label} <span className="tip-req">*</span>
      </label>
      <input
        id={id}
        type={extra.type ?? "text"}
        className={cls(key)}
        value={form[key] as string}
        onChange={(e) => set(key, e.target.value as never)}
        autoComplete={extra.autoComplete}
      />
      <div className="invalid-feedback">{extra.err ?? t("registration.required")}</div>
    </div>
  );

  let body;
  if (loadState === "loading") {
    body = (
      <div className="text-center py-4">
        <span className="spinner-border text-secondary" />
      </div>
    );
  } else if (loadState === "notfound") {
    body = <div className="alert alert-warning">{t("registration.notFound")}</div>;
  } else if (loadState === "failed" || !event) {
    body = <div className="alert alert-warning">{t("registration.errUnavailable")}</div>;
  } else if (result) {
    const name = result.full_name || `${form.first_name} ${form.last_name}`;
    body = (
      <div className="tip-reg-card tip-reg-success">
        <div className="tip-no-print text-center">
          <div className="tip-reg-check">
            <i className="fas fa-check" />
          </div>
          <h2>{t("registration.successTitle")}</h2>
          <p className="text-muted">{t("registration.successText")}</p>
          {result.badge_code ? (
            <p className="mb-0">
              <i className="far fa-envelope mr-1" />
              {t("myBadge.emailSent")}
            </p>
          ) : null}
        </div>
        <dl className="tip-reg-summary">
          <dt>{t("registration.summaryName")}</dt>
          <dd>{name}</dd>
          <dt>{t("registration.summaryEvent")}</dt>
          <dd>{event.title}</dd>
          {dates ? (
            <>
              <dt>{t("registration.summaryDates")}</dt>
              <dd>{dates}</dd>
            </>
          ) : null}
          {place ? (
            <>
              <dt>{t("registration.summaryPlace")}</dt>
              <dd>{place}</dd>
            </>
          ) : null}
        </dl>
        {result.badge_code ? (
          <div className="text-center">
            <div className="tip-reg-badge" id="tip-public-badge">
              <div className="font-weight-bold mb-2">{name}</div>
              <QRCodeSVG value={result.badge_code} size={170} marginSize={1} />
              <div className="mt-2" style={{ fontFamily: "monospace", letterSpacing: 1 }}>
                {result.badge_code}
              </div>
              <div className="small text-muted">{event.title}</div>
            </div>
            <div className="mt-3 tip-no-print">
              <button type="button" className="btn btn-tip btn-lg" onClick={() => window.print()}>
                <i className="fas fa-download mr-2" />
                {t("registration.printBadge")}
              </button>
              <Link to={`/mon-badge/${encodeURIComponent(result.badge_code)}`} className="btn btn-outline-secondary btn-lg ml-2">
                <i className="fas fa-id-badge mr-2" />
                {t("myBadge.openBadge")}
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    );
  } else if (!event.registration_open) {
    body = (
      <div className="alert alert-secondary">
        <i className="fas fa-lock mr-2" />
        {t("registration.closed")}
      </div>
    );
  } else {
    body = (
      <form onSubmit={onSubmit} noValidate className="tip-reg-card">
        {formError ? <div className="alert alert-danger">{formError}</div> : null}
        <h3 className="tip-reg-section">
          <i className="far fa-id-card" /> {t("registration.sectionIdentity")}
        </h3>
        <div className="form-row">
          <div className="form-group col-md-6">
            <label htmlFor="reg-gender">{t("registration.gender")}</label>
            <select id="reg-gender" className="form-control" value={form.gender} onChange={(e) => set("gender", e.target.value as GenderCode)}>
              <option value="">{t("registration.genderNone")}</option>
              <option value="F">{t("registration.genderF")}</option>
              <option value="M">{t("registration.genderM")}</option>
              <option value="X">{t("registration.genderX")}</option>
            </select>
          </div>
          {field("reg-last", "last_name", t("registration.lastName"), { autoComplete: "family-name" })}
          {field("reg-first", "first_name", t("registration.firstName"), { autoComplete: "given-name" })}
        </div>
        <h3 className="tip-reg-section">
          <i className="far fa-envelope" /> {t("registration.sectionContact")}
        </h3>
        <div className="form-row">
          {field("reg-email", "email", t("registration.email"), { type: "email", autoComplete: "email", err: t("registration.emailInvalid") })}
          {field("reg-phone", "phone", t("registration.phone"), { type: "tel", autoComplete: "tel" })}
        </div>
        <h3 className="tip-reg-section">
          <i className="fas fa-briefcase" /> {t("registration.sectionWork")}
        </h3>
        <div className="form-row">
          {field("reg-prof", "profession", t("registration.profession"))}
          {field("reg-inst", "institution", t("registration.institution"))}
        </div>
        <h3 className="tip-reg-section">
          <i className="fas fa-user-tag" /> {t("registration.role")}
        </h3>
        <div className="form-group">
          <RoleSelect id="reg-role" value={form.role} onChange={(v) => set("role", v)} />
        </div>
        <div className="form-group tip-reg-consent">
          <div className="custom-control custom-checkbox">
            <input
              id="reg-consent"
              type="checkbox"
              className={`custom-control-input${invalid("consent") ? " is-invalid" : ""}`}
              checked={form.consent}
              onChange={(e) => set("consent", e.target.checked)}
            />
            <label htmlFor="reg-consent" className="custom-control-label">
              {t("registration.consent")} <span className="tip-req">*</span>
            </label>
            <div className="invalid-feedback">{t("registration.consentRequired")}</div>
          </div>
        </div>
        <button type="submit" className="btn btn-tip btn-lg btn-block" disabled={submitting}>
          {submitting ? <span className="spinner-border spinner-border-sm mr-2" /> : null}
          {t("registration.submit")}
        </button>
      </form>
    );
  }

  return (
    <>
      <PageMeta title={event?.title ?? t("registration.pageTitle")} description={t("registration.pageDesc")} />
      <PublicLayout wide>
        {banner}
        {body}
      </PublicLayout>
    </>
  );
}
