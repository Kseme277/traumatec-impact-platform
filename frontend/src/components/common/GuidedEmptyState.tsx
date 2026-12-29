import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface GuidedEmptyStateProps {
  icon: LucideIcon;
  title: string;
  message: string;
  children?: ReactNode;
  className?: string;
}

export default function GuidedEmptyState({
  icon: Icon,
  title,
  message,
  children,
  className = "",
}: GuidedEmptyStateProps) {
  return (
    <div
      className={`text-center px-4 py-5 bg-light ${className}`.trim()}
      style={{ border: "1px dashed #ced4da" }}
    >
      <Icon size={36} strokeWidth={1.5} className="mx-auto" style={{ color: "var(--tip-card-accent)" }} />
      <h5 className="mt-3 mb-2">{title}</h5>
      <p className="text-muted mx-auto mb-0" style={{ maxWidth: 440 }}>
        {message}
      </p>
      {children ? <div className="mt-3 d-flex flex-wrap align-items-center justify-content-center">{children}</div> : null}
    </div>
  );
}
