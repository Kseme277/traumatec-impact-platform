import type { ReactNode } from "react";
import { Link } from "react-router";

type BoxColor = "info" | "success" | "warning" | "danger" | "primary" | "secondary" | "teal" | "purple" | "orange" | "navy" | "pink" | "ao";

interface SmallBoxProps {
  label: ReactNode;
  value: ReactNode;
  /** Classe Font Awesome, ex. "fas fa-building". */
  icon: string;
  color?: BoxColor;
  to?: string;
}

/**
 * Tuile de statistique du tableau de bord AID Impact : bloc coloré avec l'icône à gauche,
 * libellé en majuscules et valeur en gras à droite.
 */
export default function SmallBox({ label, value, icon, color = "info", to }: SmallBoxProps) {
  const inner = (
    <div className="info-box mb-3">
      <span className={`info-box-icon tip-bg-${color}`}>
        <i className={icon} />
      </span>
      <div className="info-box-content">
        <span className="info-box-text text-uppercase">{label}</span>
        <span className="info-box-number" style={{ fontSize: "1.4rem" }}>
          {value}
        </span>
      </div>
    </div>
  );
  return to ? (
    <Link to={to} className="tip-text d-block">
      {inner}
    </Link>
  ) : (
    inner
  );
}
