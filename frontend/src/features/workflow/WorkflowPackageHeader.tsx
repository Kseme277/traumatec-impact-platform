import Card from "../../components/adminlte/Card";
import Badge from "../../components/ui/badge/Badge";
import WorkflowPhaseDeadline from "./WorkflowPhaseDeadline";
import WorkflowStatusStepper from "../documents/WorkflowStatusStepper";
import { workflowStatusLabel } from "../auth/types";
import { workflowStatusBadgeColor } from "../documents/workflowStatusVisual";
import { formatWorkflowPackageTitle } from "./workflowPackageTitle";
import type { WorkflowState } from "../../api/workflow";

/** En-tête commun des pages détail workflow : titre, statut, étapes libellées, échéance. */
export default function WorkflowPackageHeader({
  state,
  t,
}: {
  state: WorkflowState;
  t: (key: string) => string;
}) {
  const packageTitle = formatWorkflowPackageTitle(state.project_number, state.event_title);
  return (
    <Card>
      <div className="d-flex flex-wrap align-items-start justify-content-between mb-4" style={{ gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="h5 font-weight-bold mb-1" title={packageTitle}>
            {packageTitle}
          </h2>
          <WorkflowPhaseDeadline phaseDueAt={state.phase_due_at} isOverdue={state.is_overdue} />
        </div>
        <Badge color={workflowStatusBadgeColor(state.workflow_status)}>
          {workflowStatusLabel(state.workflow_status, t)}
        </Badge>
      </div>
      <WorkflowStatusStepper status={state.workflow_status} />
    </Card>
  );
}
