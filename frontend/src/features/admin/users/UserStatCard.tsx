import SmallBox from "../../../components/adminlte/SmallBox";

interface UserStatCardProps {
  label: string;
  value: number | string;
  /** Classe Font Awesome, ex. "fas fa-users". */
  icon: string;
  color?: "info" | "success" | "warning" | "danger" | "primary" | "purple" | "orange" | "teal" | "navy";
  to?: string;
  hint?: string;
}

export default function UserStatCard({ label, value, icon, color = "info", to, hint }: UserStatCardProps) {
  return <SmallBox label={hint ? `${label}` : label} value={value} icon={icon} color={color} to={to} />;
}
