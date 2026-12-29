type BadgeVariant = "light" | "solid";
type BadgeSize = "sm" | "md";
type BadgeColor =
  | "primary"
  | "success"
  | "error"
  | "warning"
  | "info"
  | "light"
  | "dark";

interface BadgeProps {
  variant?: BadgeVariant; // Light or solid variant
  size?: BadgeSize; // Badge size
  color?: BadgeColor; // Badge color
  startIcon?: React.ReactNode; // Icon at the start
  endIcon?: React.ReactNode; // Icon at the end
  children: React.ReactNode; // Badge content
}

const colorMap: Record<BadgeColor, string> = {
  primary: "primary",
  success: "success",
  error: "danger",
  warning: "warning",
  info: "info",
  light: "light",
  dark: "dark",
};

const Badge: React.FC<BadgeProps> = ({
  variant = "light",
  color = "primary",
  size = "md",
  startIcon,
  endIcon,
  children,
}) => {
  const bs = colorMap[color];
  const className = `badge badge-${bs}`;

  return (
    <span
      className={className}
      style={{
        fontSize: size === "sm" ? "0.72rem" : "0.82rem",
        padding: size === "sm" ? "0.25em 0.55em" : "0.35em 0.7em",
        ...(variant === "light" && color !== "light" ? { opacity: 0.92 } : {}),
      }}
    >
      {startIcon && <span className="mr-1">{startIcon}</span>}
      {children}
      {endIcon && <span className="ml-1">{endIcon}</span>}
    </span>
  );
};

export default Badge;
