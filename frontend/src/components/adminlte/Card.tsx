import { useState, type ReactNode } from "react";
import { useTranslation } from "../../i18n/useTranslation";
import "../../features/events/eventsWidgets.css";

type CardColor = "default" | "success" | "danger" | "warning" | "info" | "plain";

interface CardProps {
  title?: ReactNode;
  /** Couleur du liseré supérieur (défaut : bleu-vert TIP). */
  color?: CardColor;
  /** Boutons / liens affichés à droite de l'en-tête. */
  tools?: ReactNode;
  /** Contenu de pied de carte (boutons Annuler / Enregistrer…). */
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Supprime le padding du corps (tableaux pleine largeur). */
  noPadding?: boolean;
  /** Ajoute le bouton réduire/agrandir (fa-minus / fa-plus) dans les card-tools. */
  collapsible?: boolean;
  /** Carte repliée au départ (avec collapsible). */
  defaultCollapsed?: boolean;
  children?: ReactNode;
}

/** Carte AdminLTE avec liseré coloré, équivalent des panneaux AID Impact. */
export default function Card({
  title,
  color = "default",
  tools,
  footer,
  className = "",
  bodyClassName = "",
  noPadding = false,
  collapsible = false,
  defaultCollapsed = false,
  children,
}: CardProps) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const colorClass = color === "default" ? "" : `card-${color}`;
  const toolsNode =
    tools || collapsible ? (
      <div className="card-tools">
        {tools}
        {collapsible ? (
          <button
            type="button"
            className="btn btn-tool"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            title={collapsed ? t("widgets.expand") : t("widgets.collapse")}
            aria-label={collapsed ? t("widgets.expand") : t("widgets.collapse")}
          >
            <i className={`fas ${collapsed ? "fa-plus" : "fa-minus"}`} aria-hidden />
          </button>
        ) : null}
      </div>
    ) : null;
  const content = (
    <>
      <div className={`card-body ${noPadding ? "p-0" : ""} ${bodyClassName}`.trim()}>{children}</div>
      {footer ? <div className="card-footer text-right">{footer}</div> : null}
    </>
  );
  return (
    <div className={`card ${colorClass} ${className}`.trim()}>
      {title || toolsNode ? (
        <div className="card-header">
          {title ? <h3 className="card-title">{title}</h3> : null}
          {toolsNode}
        </div>
      ) : null}
      {collapsible ? (
        <div className={`tip-card-collapse${collapsed ? " is-collapsed" : ""}`}>
          <div className="tip-card-collapse-inner">{content}</div>
        </div>
      ) : (
        content
      )}
    </div>
  );
}
