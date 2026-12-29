import { useCommandAssistant } from "../../context/CommandAssistantContext";
import { useTranslation } from "../../i18n/useTranslation";

export default function CommandAssistantFab() {
  const { open, isOpen } = useCommandAssistant();
  const { t } = useTranslation();

  if (isOpen) return null;

  return (
    <button
      type="button"
      data-tour="assistant-fab"
      onClick={open}
      aria-label={t("assistant.open")}
      title={t("assistant.open")}
      className="btn btn-tip tip-assistant-fab"
    >
      <i className="fas fa-magic fa-lg" />
    </button>
  );
}
