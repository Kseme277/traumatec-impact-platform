import { useTranslation } from "../../i18n/useTranslation";
import { workflowStatusLabel } from "../auth/types";
import type { WorkflowStatus } from "./types";
import { WORKFLOW_PIPELINE, workflowPipelineIndex } from "./workflowStatusVisual";

interface WorkflowStatusStepperProps {
  status: WorkflowStatus;
  compact?: boolean;
}

const COLOR_DONE = "#00a65a";
const COLOR_CURRENT = "#f39c12";
const COLOR_REJECTED = "#dd4b39";
const COLOR_TODO = "#d2d6de";

export default function WorkflowStatusStepper({ status, compact = false }: WorkflowStatusStepperProps) {
  const { t } = useTranslation();
  const activeIndex = workflowPipelineIndex(status);
  const isRejected = status === "procedure_rejected" || status === "validator_rejected";
  const dot = compact ? 12 : 16;

  return (
    <div className="w-100">
      <div className="d-flex" style={{ gap: 0 }}>
        {WORKFLOW_PIPELINE.map((step, index) => {
          const done = index < activeIndex || (index === activeIndex && status === "approved");
          const current = index === activeIndex && !isRejected && status !== "approved";
          const rejectedHere =
            (status === "procedure_rejected" && index === 2) || (status === "validator_rejected" && index === 4);
          const color = rejectedHere ? COLOR_REJECTED : done ? COLOR_DONE : current ? COLOR_CURRENT : COLOR_TODO;
          const label = workflowStatusLabel(step, t);

          return (
            <div
              key={step}
              className="text-center"
              style={{ flex: "1 1 0", minWidth: 0, position: "relative" }}
              title={label}
            >
              {index > 0 ? (
                <span
                  aria-hidden
                  style={{
                    position: "absolute",
                    top: dot / 2 - 1.5,
                    left: "-50%",
                    width: "100%",
                    height: 3,
                    background: index <= activeIndex ? COLOR_DONE : COLOR_TODO,
                  }}
                />
              ) : null}
              <span
                className="d-inline-block rounded-circle"
                style={{
                  position: "relative",
                  width: dot,
                  height: dot,
                  background: color,
                  boxShadow: rejectedHere || current ? `0 0 0 4px ${color}33` : undefined,
                }}
              />
              {!compact ? (
                <div
                  className="small mt-2 px-1"
                  style={{
                    lineHeight: 1.2,
                    fontWeight: current || rejectedHere ? 600 : 400,
                    color: current || rejectedHere || done ? "var(--tip-text)" : "var(--tip-text-muted)",
                    overflowWrap: "anywhere",
                  }}
                >
                  {label}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {!compact && isRejected ? (
        <p className="text-danger small mt-3 mb-0">
          <i className="fas fa-exclamation-circle mr-1" />
          {workflowStatusLabel(status, t)} · {t("documents.workflowRejectedHint")}
        </p>
      ) : null}
    </div>
  );
}
