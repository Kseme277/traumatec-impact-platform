import { useState, type FormEvent } from "react";
import { Modal } from "../../components/ui/modal";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { addParticipant } from "../../api/registration";
import { useTranslation } from "../../i18n/useTranslation";
import { showError, showSuccess } from "../../lib/swal";
import ParticipantFields, { EMPTY_PARTICIPANT_FORM, participantFormValid } from "./ParticipantFields";

interface Props {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  onAdded: () => void;
}

export default function AddParticipantModal({ eventId, isOpen, onClose, onAdded }: Props) {
  const { t } = useTranslation();
  const { getToken } = useAuth();
  const [form, setForm] = useState(EMPTY_PARTICIPANT_FORM);
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!participantFormValid(form)) return;
    setSaving(true);
    try {
      const token = await getApiToken(getToken);
      await addParticipant(token, eventId, form, photo);
      await showSuccess(t("registration.adminAdded"));
      setForm(EMPTY_PARTICIPANT_FORM);
      setPhoto(null);
      setSubmitted(false);
      onAdded();
      onClose();
    } catch (err) {
      await showError(t("registration.adminAddError"), err instanceof Error ? err.message : "");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="modal-lg">
      <form onSubmit={submit} noValidate>
        <div className="modal-header">
          <h5 className="modal-title">{t("registration.adminAddTitle")}</h5>
        </div>
        <div className="modal-body">
          <ParticipantFields value={form} onChange={setForm} submitted={submitted} idPrefix="add" />
          <div className="form-group">
            <label htmlFor="add-photo">{t("registration.photoOptional")}</label>
            <input
              id="add-photo"
              type="file"
              accept="image/*"
              className="form-control-file"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-default" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn btn-tip" disabled={saving}>
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
