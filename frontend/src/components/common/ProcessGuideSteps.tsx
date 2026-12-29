export type ProcessGuideStepStatus = "done" | "current" | "upcoming";

export interface ProcessGuideStep {
  id: string;
  label: string;
  hint?: string;
  status: ProcessGuideStepStatus;
}

interface ProcessGuideStepsProps {
  steps: ProcessGuideStep[];
  className?: string;
}

export default function ProcessGuideSteps({ steps, className = "" }: ProcessGuideStepsProps) {
  return (
    <ol className={`row list-unstyled mb-0 ${className}`.trim()}>
      {steps.map((step, index) => {
        const isDone = step.status === "done";
        const isCurrent = step.status === "current";
        const color = isDone ? "success" : isCurrent ? "primary" : "secondary";

        return (
          <li key={step.id} className="col-sm-6 col-xl-3 mb-3">
            <div
              className={`callout callout-${isDone ? "success" : isCurrent ? "info" : ""} h-100 mb-0 d-flex align-items-start`}
              style={!isDone && !isCurrent ? { borderLeftColor: "#ced4da" } : undefined}
            >
              <span
                className={`badge badge-${color} badge-pill mr-3 d-inline-flex align-items-center justify-content-center`}
                style={{ width: 28, height: 28, fontSize: "0.85rem" }}
                aria-hidden
              >
                {isDone ? "✓" : index + 1}
              </span>
              <div className="text-left" style={{ minWidth: 0 }}>
                <p className="mb-0 font-weight-bold">{step.label}</p>
                {step.hint ? <small className="text-muted d-block mt-1">{step.hint}</small> : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
