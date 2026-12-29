import type { WorkflowStep } from "../../api/workflow";
import { useTranslation } from "../../i18n/useTranslation";
import Card from "../../components/adminlte/Card";
import Timeline from "../../components/adminlte/Timeline";
import { workflowStepsToTimeline } from "./workflowTimeline";

interface WorkflowHistoryPanelProps {
  history: WorkflowStep[];
}

export default function WorkflowHistoryPanel({ history }: WorkflowHistoryPanelProps) {
  const { t, localeTag } = useTranslation();
  const items = workflowStepsToTimeline(history, t, localeTag);

  return (
    <Card collapsible title={t("workflow.history")}>
      <div>
        <p className="small text-muted">{t("workflow.historyDesc")}</p>
        {history.length === 0 ? (
          <p className="small font-italic text-muted mb-0">{t("workflow.historyEmpty")}</p>
        ) : (
          <div style={{ maxHeight: 420, overflowY: "auto" }}>
            <Timeline items={items} />
          </div>
        )}
      </div>
    </Card>
  );
}
