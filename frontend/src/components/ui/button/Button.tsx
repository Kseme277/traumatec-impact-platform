import { ReactNode } from "react";

interface ButtonProps {
  children: ReactNode; // Button text or content
  size?: "sm" | "md"; // Button size
  variant?:
    | "primary"
    | "outline"
    | "success"
    | "danger"
    | "warning"
    | "info"
    | "secondary"
    | "light"
    | "link";
  startIcon?: ReactNode; // Icon before the text
  endIcon?: ReactNode; // Icon after the text
  onClick?: () => void; // Click handler
  type?: "button" | "submit" | "reset";
  disabled?: boolean; // Disabled state
  className?: string; // Extra classes
}

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: "btn-tip",
  outline: "btn-outline-secondary",
  success: "btn-success",
  danger: "btn-danger",
  warning: "btn-warning",
  info: "btn-info",
  secondary: "btn-secondary",
  light: "btn-light",
  link: "btn-link",
};

const Button: React.FC<ButtonProps> = ({
  children,
  size = "md",
  variant = "primary",
  startIcon,
  endIcon,
  onClick,
  type = "button",
  className = "",
  disabled = false,
}) => {
  const classes = ["btn", variantClasses[variant], size === "sm" ? "btn-sm" : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} className={classes} onClick={onClick} disabled={disabled}>
      {startIcon && <span className="mr-1 d-inline-flex align-items-center">{startIcon}</span>}
      {children}
      {endIcon && <span className="ml-1 d-inline-flex align-items-center">{endIcon}</span>}
    </button>
  );
};

export default Button;
