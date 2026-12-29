import type { ReactNode } from "react";
import { Link } from "react-router";

interface TableIconButtonProps {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  variant?: "default" | "danger" | "success";
}

const variantClasses: Record<NonNullable<TableIconButtonProps["variant"]>, string> = {
  default: "btn-outline-secondary",
  danger: "btn-outline-danger",
  success: "btn-outline-success",
};

export default function TableIconButton({
  label,
  children,
  onClick,
  href,
  disabled = false,
  variant = "default",
}: TableIconButtonProps) {
  const className = `btn btn-sm ${variantClasses[variant]}`;

  if (href && !disabled) {
    return (
      <Link to={href} className={className} aria-label={label} title={label}>
        {children}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
