import { Modal } from "../../components/ui/modal";
import { useAuth } from "../../context/AuthContext";
import { downloadAnnualPlanTemplate } from "../../api/events";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";
import EventsImportDropzone from "./EventsImportDropzone";
import type { ImportJobProgress } from "./types";

interface EventsImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSubmitting?: boolean;
  importProgress?: ImportJobProgress | null;
  onImport: (file: File) => Promise<void>;
}

const EXCEL_COLUMNS = [
  "Title",
  "Activity",
  "Project number",
  "Start date",
  "End date",
  "Status",
    "Responsible person",
    "Organizer responsible",
    "Organizer email",
  "Location",
  "Country",
  "Region",
  "Cost center",
  "Participants (expected nb)",
  "Participants (real nb)",
  "Amount (CHF)",
  "Payments done (CHF)",
  "% paid",
  "Balance to pay (CHF)",
];

export default function EventsImportModal({
  isOpen,
  onClose,
  isSubmitting = false,
  importProgress = null,
  onImport,
}: EventsImportModalProps) {
  const { t } = useTranslation();
  const { getToken } = useAuth();

  const handleClose = () => {
    if (!isSubmitting) onClose();
  };

  const handleDownloadTemplate = async () => {
    const token = await getApiToken(getToken);
    await downloadAnnualPlanTemplate(token);
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="modal-lg" showCloseButton={!isSubmitting}>
      <div className="modal-header">
        <h4 className="modal-title">{t("events.importModalTitle")}</h4>
      </div>
      <div className="modal-body">
        <p className="text-muted">{t("events.importModalDesc")}</p>

        <div className="mb-3">
          <button
            type="button"
            className="btn btn-default btn-sm"
            disabled={isSubmitting}
            onClick={() => void handleDownloadTemplate()}
          >
            <i className="fas fa-download mr-1" />
            {t("imports.downloadEventsTemplate")}
          </button>
        </div>

        <EventsImportDropzone isSubmitting={isSubmitting} importProgress={importProgress} onImport={onImport} />

        <section className="border bg-light p-3 mt-4" aria-label={t("events.importColumns")}>
          <p className="small font-weight-bold text-uppercase text-muted mb-2">{t("events.importColumns")}</p>
          <div className="d-flex flex-wrap" style={{ gap: ".35rem" }}>
            {EXCEL_COLUMNS.map((column) => (
              <span key={column} className="badge badge-light border">
                {column}
              </span>
            ))}
          </div>
          <p className="small text-muted mt-2 mb-0">{t("events.importColumnsExtra")}</p>
        </section>
      </div>
      <div className="modal-footer justify-content-end">
        <button type="button" className="btn btn-default" onClick={handleClose} disabled={isSubmitting}>
          {isSubmitting ? t("common.importing") : t("common.close")}
        </button>
      </div>
    </Modal>
  );
}
