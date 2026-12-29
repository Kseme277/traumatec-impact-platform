interface SpinnerLoaderProps {
  message?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizeStyle = {
  sm: { width: "1.25rem", height: "1.25rem" },
  md: { width: "2rem", height: "2rem" },
  lg: { width: "2.5rem", height: "2.5rem" },
} as const;

export default function SpinnerLoader({
  message,
  className = "",
  size = "md",
}: SpinnerLoaderProps) {
  return (
    <div
      className={`d-flex flex-column align-items-center justify-content-center py-5 ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div
        className="spinner-border"
        style={{ ...sizeStyle[size], color: "var(--tip-card-accent)" }}
        aria-hidden="true"
      />
      {message ? <p className="text-muted mt-3 mb-0">{message}</p> : null}
    </div>
  );
}
