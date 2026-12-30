import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";

interface BackLinkProps {
  /** Destination de secours (accès direct, nouvel onglet). */
  to: string;
  className?: string;
  children: ReactNode;
}

/** Bouton « retour » : revient à la page d'où l'on vient (file, historique, liste filtrée) ; sinon va vers `to`. */
export default function BackLink({ to, className, children }: BackLinkProps) {
  const navigate = useNavigate();
  const canGoBack = typeof window !== "undefined" && (window.history.state?.idx ?? 0) > 0;
  return (
    <Link
      to={to}
      className={className}
      onClick={(e) => {
        if (canGoBack) {
          e.preventDefault();
          navigate(-1);
        }
      }}
    >
      {children}
    </Link>
  );
}
