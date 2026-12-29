import { useTranslation } from "../../i18n/useTranslation";

export type TipLogoSize = "xs" | "sm" | "md" | "lg";
export type TipLogoVariant = "default" | "onDark";
export type TipLogoLayout = "row" | "stack";

export interface TipAnimatedLogoProps {
  className?: string;
  size?: TipLogoSize;
  variant?: TipLogoVariant;
  layout?: TipLogoLayout;
  iconOnly?: boolean;
  showWordmark?: boolean;
  showPlatformName?: boolean;
  showSlogan?: boolean;
  animate?: boolean;
  title?: string;
}

const SIZE_CONFIG: Record<
  TipLogoSize,
  { icon: number; brand: React.CSSProperties; slogan: React.CSSProperties; gap: number }
> = {
  xs: { icon: 28, brand: { fontSize: "0.875rem", fontWeight: 600 }, slogan: { fontSize: 11 }, gap: 8 },
  sm: { icon: 36, brand: { fontSize: "1rem", fontWeight: 600 }, slogan: { fontSize: 12 }, gap: 10 },
  md: { icon: 48, brand: { fontSize: "1.125rem", fontWeight: 600 }, slogan: { fontSize: "0.875rem" }, gap: 12 },
  lg: { icon: 72, brand: { fontSize: "1.5rem", fontWeight: 700, letterSpacing: "-0.02em" }, slogan: { fontSize: "0.875rem" }, gap: 16 },
};

const LOGO_STYLES = `
.tip-logo--default { color: #222d32; }
.tip-logo--on-dark { color: #fff; }
.tip-logo .tip-logo-bar--1 { fill: #487a91; }
.tip-logo .tip-logo-bar--2 { fill: #5f93a9; }
.tip-logo .tip-logo-bar--3 { fill: #8ab4c5; }
.tip-logo--on-dark .tip-logo__slogan { color: rgba(255,255,255,.75); }
.tip-logo--default .tip-logo__slogan { color: #6c757d; }
.tip-logo .tip-logo-bar { animation: tip-logo-pulse 1.8s ease-in-out infinite; }
.tip-logo .tip-logo-bar--2 { animation-delay: .2s; }
.tip-logo .tip-logo-bar--3 { animation-delay: .4s; }
@keyframes tip-logo-pulse { 0%,100% { opacity: 1; } 50% { opacity: .45; } }
`;

const LOGO_BARS = [
  { points: "20.39 18.24 20.39 8 11.52 2.89 11.52 7.55 16.37 10.32 16.35 15.91 20.39 18.24", tone: "tip-logo-bar--1" },
  { points: "14.79 19.86 14.79 11.23 7.33 6.92 7.33 10.94 11.34 13.23 11.32 17.85 14.79 19.86", tone: "tip-logo-bar--2" },
  { points: "9.76 21.15 9.76 14.14 3.69 10.64 3.69 14 6.86 15.81 6.84 19.47 9.76 21.15", tone: "tip-logo-bar--3" },
] as const;

function LogoIcon({
  size,
  animate,
  title,
}: {
  size: number;
  animate: boolean;
  title: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label={title}
      className="tip-logo__svg"
      style={{ flexShrink: 0 }}
    >
      <title>{title}</title>
      {LOGO_BARS.map((bar, index) => (
        <polygon
          key={index}
          points={bar.points}
          className={[bar.tone, animate ? "tip-logo-bar" : undefined].filter(Boolean).join(" ")}
        />
      ))}
    </svg>
  );
}

export default function TipAnimatedLogo({
  className = "",
  size = "md",
  variant = "default",
  layout,
  iconOnly = false,
  showWordmark = true,
  showSlogan = false,
  animate = true,
  title,
}: TipAnimatedLogoProps) {
  const { t } = useTranslation();
  const config = SIZE_CONFIG[size];
  const label = title ?? t("common.appName");
  const brandName = label;
  const resolvedLayout = layout ?? (showSlogan ? "stack" : "row");
  const variantClass = variant === "onDark" ? "tip-logo--on-dark" : "tip-logo--default";
  const showBrand = !iconOnly && showWordmark;
  const showTagline = showBrand && showSlogan;

  const isStack = resolvedLayout === "stack";

  return (
    <span
      className={["tip-logo", variantClass, isStack ? "d-flex flex-column align-items-center text-center" : "d-inline-flex align-items-center", className]
        .filter(Boolean)
        .join(" ")}
      style={isStack ? undefined : { gap: config.gap }}
    >
      <style>{LOGO_STYLES}</style>
      <LogoIcon size={config.icon} animate={animate} title={label} />
      {showBrand ? (
        <span className={isStack ? "d-flex flex-column align-items-center mt-2" : ""} style={{ minWidth: 0 }}>
          <span className="tip-logo__brand" style={{ lineHeight: 1.2, ...config.brand }}>
            {brandName}
          </span>
          {showTagline ? (
            <span className="tip-logo__slogan" style={{ maxWidth: 320, lineHeight: 1.35, ...config.slogan }}>
              {t("common.appSlogan")}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
