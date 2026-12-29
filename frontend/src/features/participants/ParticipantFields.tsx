import type { ReactNode } from "react";
import type { GenderCode, RegistrationRole } from "../../api/registration";
import { useTranslation } from "../../i18n/useTranslation";
import RoleSelect from "./RoleSelect";

export interface ParticipantFormValues {
  last_name: string;
  first_name: string;
  email: string;
  phone: string;
  profession: string;
  gender: GenderCode;
  institution: string;
  role: RegistrationRole;
}

export const EMPTY_PARTICIPANT_FORM: ParticipantFormValues = {
  last_name: "",
  first_name: "",
  email: "",
  phone: "",
  profession: "",
  gender: "",
  institution: "",
  role: "apprenant",
};

export function participantFormValid(v: ParticipantFormValues): boolean {
  return Boolean(v.last_name.trim() && v.first_name.trim() && (v.email.trim() || v.phone.trim()));
}

interface Props {
  value: ParticipantFormValues;
  onChange: (value: ParticipantFormValues) => void;
  /** Affiche les erreurs de validation. */
  submitted: boolean;
  /** Mise en page horizontale AdminLTE (libellé à gauche) ; sinon grille de modal. */
  horizontal?: boolean;
  idPrefix?: string;
}

const STAR = (
  <span className="text-danger ml-1" aria-hidden="true">
    *
  </span>
);

/** Champs identité / contact / rôle d'un participant, partagés entre la modale, la page d'ajout et l'édition. */
export default function ParticipantFields({ value, onChange, submitted, horizontal = false, idPrefix = "pf" }: Props) {
  const { t } = useTranslation();
  const set = <K extends keyof ParticipantFormValues>(k: K, v: ParticipantFormValues[K]) => onChange({ ...value, [k]: v });
  const contactMissing = submitted && !value.email.trim() && !value.phone.trim();

  const wrap = (id: string, label: string, required: boolean, control: ReactNode, error?: string) =>
    horizontal ? (
      <div className="form-group row">
        <label htmlFor={id} className="col-sm-3 col-form-label text-sm-right font-weight-bold">
          {label}
          {required ? STAR : null}
        </label>
        <div className="col-sm-9">
          {control}
          {error ? <div className="invalid-feedback d-block">{error}</div> : null}
        </div>
      </div>
    ) : (
      <div className="form-group col-md-6">
        <label htmlFor={id}>
          {label}
          {required ? STAR : null}
        </label>
        {control}
        {error ? <div className="invalid-feedback d-block">{error}</div> : null}
      </div>
    );

  const text = (
    k: "last_name" | "first_name" | "email" | "phone" | "profession" | "institution",
    label: string,
    opts: { required?: boolean; type?: string; contact?: boolean } = {},
  ) => {
    const id = `${idPrefix}-${k}`;
    const invalid = submitted && ((opts.required && !value[k].trim()) || (opts.contact && contactMissing));
    return wrap(
      id,
      label,
      Boolean(opts.required || opts.contact),
      <input
        id={id}
        type={opts.type ?? "text"}
        className={`form-control${invalid ? " is-invalid" : ""}`}
        value={value[k]}
        onChange={(e) => set(k, e.target.value)}
      />,
      invalid ? (opts.contact ? t("pm.contactRequired") : t("registration.required")) : undefined,
    );
  };

  const fields = (
    <>
      {text("last_name", t("registration.lastName"), { required: true })}
      {text("first_name", t("registration.firstName"), { required: true })}
      {text("email", t("registration.email"), { type: "email", contact: true })}
      {text("phone", t("registration.phone"), { type: "tel", contact: true })}
      {text("profession", t("registration.profession"))}
      {wrap(
        `${idPrefix}-gender`,
        t("registration.gender"),
        false,
        <select id={`${idPrefix}-gender`} className="form-control" value={value.gender} onChange={(e) => set("gender", e.target.value as GenderCode)}>
          <option value="">{t("registration.genderNone")}</option>
          <option value="F">{t("registration.genderF")}</option>
          <option value="M">{t("registration.genderM")}</option>
          <option value="X">{t("registration.genderX")}</option>
        </select>,
      )}
      {text("institution", t("registration.institution"))}
      {wrap(
        `${idPrefix}-role`,
        t("registration.role"),
        false,
        <RoleSelect id={`${idPrefix}-role`} value={value.role} onChange={(r) => set("role", r)} />,
      )}
    </>
  );
  return horizontal ? fields : <div className="form-row">{fields}</div>;
}
