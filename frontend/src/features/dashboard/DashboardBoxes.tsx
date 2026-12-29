import type { ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "../../i18n/useTranslation";

type BoxColor = "info" | "success" | "warning" | "danger" | "primary" | "purple" | "orange" | "teal" | "navy" | "ao";

interface StatBoxProps {
  color: BoxColor;
  value: ReactNode;
  label: ReactNode;
  icon: string;
  to: string;
  /** Sous-texte sous le libellé (ex. « dont X personnes uniques »). */
  sub?: ReactNode;
}

/** Small-box AdminLTE (Dashboard v1) : bloc coloré avec lien « Plus d'infos ». */
export function StatBox({ color, value, label, icon, to, sub }: StatBoxProps) {
  const { t } = useTranslation();
  return (
    <div className={`small-box tip-bg-${color}`}>
      <div className="inner">
        <h3>{value}</h3>
        <p className="mb-0">{label}</p>
        <p className="mb-0" style={{ fontSize: ".8rem", minHeight: "1.2rem" }}>
          {sub ?? " "}
        </p>
      </div>
      <div className="icon">
        <i className={icon} />
      </div>
      <Link to={to} className="small-box-footer">
        {t("dashStats.moreInfo")} <i className="fas fa-arrow-circle-right" />
      </Link>
    </div>
  );
}

/** Mini-anneau façon knob (SVG), à poser sur fond coloré. */
export function Knob({ percent, label }: { percent: number; label: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="text-center">
      <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${label} ${Math.round(p)}%`}>
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(p / 100) * c} ${c}`}
          transform="rotate(-90 32 32)"
        />
        <text x="32" y="37" textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="700">
          {Math.round(p)}%
        </text>
      </svg>
      <div className="text-sm mt-1">{label}</div>
    </div>
  );
}
