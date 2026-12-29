import type { ReactNode } from "react";
import { Link } from "react-router";

export interface MetricCardProps {
  label: string;
  value: number | string;
  icon: ReactNode;
  /** Classes Bootstrap de fond de l'icône (ex. "bg-info text-white"). */
  iconBgClassName: string;
  to?: string;
  hint?: string;
  onClick?: () => void;
}

const cardClassName = "info-box mb-0 tip-text";

function MetricCardContent({ label, value, icon, iconBgClassName, hint, interactive }: MetricCardProps & { interactive?: boolean }) {
  return (
    <>
      <span className={`info-box-icon ${iconBgClassName}`}>{icon}</span>
      <div className="info-box-content">
        <span className="info-box-text">{label}</span>
        <span className="info-box-number">{value}</span>
        {hint ? <small className="text-muted">{hint}</small> : null}
      </div>
      {interactive ? <i className="fas fa-chevron-right text-muted align-self-center mr-2" aria-hidden="true" /> : null}
    </>
  );
}

export default function MetricCard({ label, value, icon, iconBgClassName, to, hint, onClick }: MetricCardProps) {
  if (to) {
    return (
      <Link to={to} className={cardClassName} aria-label={`${label}: ${value}`}>
        <MetricCardContent
          label={label}
          value={value}
          icon={icon}
          iconBgClassName={iconBgClassName}
          hint={hint ?? undefined}
          interactive
        />
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${cardClassName} w-100 text-left border-0`}
        aria-label={`${label}: ${value}`}
      >
        <MetricCardContent
          label={label}
          value={value}
          icon={icon}
          iconBgClassName={iconBgClassName}
          hint={hint}
          interactive
        />
      </button>
    );
  }

  return (
    <div className={cardClassName}>
      <MetricCardContent label={label} value={value} icon={icon} iconBgClassName={iconBgClassName} hint={hint} />
    </div>
  );
}
