import type { ReactNode } from "react";

type TileColor = "success" | "warning" | "danger" | "info" | "primary" | "secondary" | "purple" | "navy" | "orange" | "teal" | "pink" | "ao";

interface StatusTileProps {
  label: ReactNode;
  value: ReactNode;
  icon: string;
  color: TileColor;
}

/** Grande tuile colorée plein cadre (statut de projet : Open / Closed / Cancelled…). */
export default function StatusTile({ label, value, icon, color }: StatusTileProps) {
  return (
    <div className={`info-box tip-bg-${color} mb-3`} style={{ minHeight: 110 }}>
      <span className="info-box-icon" style={{ width: 110, background: "rgba(0,0,0,.15)" }}>
        <i className={icon} />
      </span>
      <div className="info-box-content">
        <span className="info-box-text text-uppercase">{label}</span>
        <span className="info-box-number" style={{ fontSize: "1.6rem" }}>
          {value}
        </span>
      </div>
    </div>
  );
}
