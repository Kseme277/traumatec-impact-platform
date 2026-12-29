import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "../i18n/useTranslation";

const COOKIE_KEY = "tip-cookie-consent";

function readConsent(): string | null {
  try {
    return window.localStorage.getItem(COOKIE_KEY);
  } catch {
    return null;
  }
}

interface PagerLink {
  to: string;
  label: string;
}

interface PublicLayoutProps {
  title?: ReactNode;
  /** Ligne méta sous le titre (dates, lieu…). */
  meta?: ReactNode;
  prev?: PagerLink;
  next?: PagerLink;
  /** Pleine largeur d'écran (formulaires). */
  wide?: boolean;
  /** Variante « portail » : menu ancré, contenu pleine largeur, section contact. */
  portal?: boolean;
  children: ReactNode;
}

/** Mise en page des pages publiques : en-tête blanc, contenu centré, pied sombre, bandeau cookies. */
export default function PublicLayout({ title, meta, prev, next, wide = false, portal = false, children }: PublicLayoutProps) {
  const { t, locale, setLocale } = useTranslation();
  const [consent, setConsent] = useState<string | null>(() => readConsent());
  const [menuOpen, setMenuOpen] = useState(false);

  const choose = (value: "accepted" | "refused") => {
    try {
      window.localStorage.setItem(COOKIE_KEY, value);
    } catch {
      /* ignore */
    }
    setConsent(value);
  };
  const resetConsent = () => {
    try {
      window.localStorage.removeItem(COOKIE_KEY);
    } catch {
      /* ignore */
    }
    setConsent(null);
  };

  return (
    <div className="tip-public" id="top">
      <header className="tip-public-header">
        <div className="tip-public-header-inner">
          <Link to="/" className="tip-public-brand">
            <span className="tip-logo-circle sm">
              <img src="/images/logo/tip-logo.svg" alt="TIP" />
            </span>
            <span className="tip-public-brand-text">Processing Support Platform</span>
          </Link>
          <button
            type="button"
            className="tip-public-burger"
            aria-label="Menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <i className={`fas ${menuOpen ? "fa-times" : "fa-bars"}`} />
          </button>
          <nav className={`tip-public-nav${menuOpen ? " open" : ""}`} aria-label={t("publicLayout.navLabel")}>
            {portal ? (
              <>
                <a href="#top" className="active" onClick={() => setMenuOpen(false)}>{t("verifyPortal.navHome")}</a>
                <a href="#how" onClick={() => setMenuOpen(false)}>{t("verifyPortal.navHow")}</a>
                <a href="#verify" onClick={() => setMenuOpen(false)}>{t("verifyPortal.navVerify")}</a>
                <a href="#contact" onClick={() => setMenuOpen(false)}>{t("verifyPortal.navContact")}</a>
                <button type="button" className="tip-public-lang" onClick={() => setLocale(locale === "fr" ? "en" : "fr")}>
                  <i className="fas fa-globe mr-1" />
                  {locale === "fr" ? "FR" : "EN"}
                </button>
                <Link to="/" className="btn btn-sm btn-tip tip-portal-login">{t("verifyPortal.signIn")}</Link>
              </>
            ) : (
            <>
            <Link to="/" className="active">{t("publicLayout.navHome")}</Link>
            <Link to="/">{t("publicLayout.navSignIn")}</Link>
            <Link to="/verify">{locale === "fr" ? "Vérifier un certificat" : "Verify a certificate"}</Link>
            <button type="button" className="tip-public-lang" onClick={() => setLocale(locale === "fr" ? "en" : "fr")}>
              <i className="fas fa-globe mr-1" />
              {locale === "fr" ? "Français" : "English"}
              <i className="fas fa-chevron-down ml-1" style={{ fontSize: ".65rem" }} />
            </button>
            </>
            )}
          </nav>
        </div>
      </header>

      <main className={portal ? "tip-portal-main" : `tip-public-main${wide ? " tip-public-main-wide" : ""}`}>
        {title ? <h1 className="tip-public-title">{title}</h1> : null}
        {meta ? <div className="tip-public-meta">{meta}</div> : null}
        {children}
        {prev || next ? (
          <div className="tip-public-pager tip-no-print">
            {prev ? (
              <Link to={prev.to} className="btn">
                <i className="fas fa-chevron-left mr-2" />
                {prev.label}
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link to={next.to} className="btn">
                {next.label}
                <i className="fas fa-chevron-right ml-2" />
              </Link>
            ) : null}
          </div>
        ) : null}
      </main>

      <footer className="tip-public-footer">
        <div className="tip-public-footer-inner">
          <div className="d-flex align-items-center" style={{ gap: 10 }}>
            <span className="tip-logo-circle sm">
              <img src="/images/logo/tip-logo.svg" alt="TIP" />
            </span>
            <span className="font-weight-bold text-white">Processing Support Platform</span>
          </div>
          <div>
            <Link to="/">{t("publicLayout.navHome")}</Link>
            <Link to="/">{t("publicLayout.navSignIn")}</Link>
            <button type="button" onClick={resetConsent}>
              {t("publicLayout.manageCookies")}
            </button>
          </div>
        </div>
      </footer>

      {consent === null ? (
        <div className="tip-public-cookie" role="dialog" aria-live="polite" aria-label={t("publicLayout.cookieTitle")}>
          <h2 className="h6 font-weight-bold mb-2">{t("publicLayout.cookieTitle")}</h2>
          <p className="mb-3">{t("publicLayout.cookieText")}</p>
          <div className="d-flex flex-wrap" style={{ gap: ".5rem" }}>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => choose("refused")}>
              {t("publicLayout.cookieRefuse")}
            </button>
            <button type="button" className="btn btn-sm btn-tip" onClick={() => choose("accepted")}>
              {t("publicLayout.cookieAccept")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
