import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useSidebar } from "../../context/SidebarContext";
import { useTutorial } from "../../context/TutorialContext";
import { getTour } from "../../config/tutorialSteps";
import { useTranslation } from "../../i18n/useTranslation";

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PADDING = 8;

export default function AppTutorial() {
  const { isActive, currentStep, stepIndex, steps, nextStep, prevStep, stopTutorial } = useTutorial();
  const { isCollapsed, isMobileOpen, toggleSidebar } = useSidebar();
  const { t, locale } = useTranslation();
  const { tourId } = useTutorial();
  const retryRef = useRef<number | undefined>(undefined);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const updateRect = useCallback(
    (attempt = 0) => {
      window.clearTimeout(retryRef.current);
      if (!isActive || !currentStep?.target || currentStep.center) {
        setRect(null);
        return;
      }
      const element = document.querySelector(`[data-tour="${currentStep.target}"]`);
      if (!element) {
        // La page vient peut-être de s'ouvrir (données en cours de chargement) : on réessaie pendant ~4 s.
        setRect(null);
        if (attempt < 20) retryRef.current = window.setTimeout(() => updateRect(attempt + 1), 200);
        return;
      }
      const box = element.getBoundingClientRect();
      setRect({
        top: box.top - PADDING,
        left: box.left - PADDING,
        width: box.width + PADDING * 2,
        height: box.height + PADDING * 2,
      });
      if (attempt === 0 || attempt > 0) element.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    [currentStep, isActive],
  );

  useEffect(() => {
    if (!isActive) return;
    if (window.innerWidth >= 992 && isCollapsed) {
      toggleSidebar();
    }
    if (window.innerWidth < 992 && !isMobileOpen) {
      toggleSidebar();
    }
  }, [isActive, isCollapsed, isMobileOpen, toggleSidebar]);

  useEffect(() => {
    if (!isActive || !currentStep) return;
    const timer = window.setTimeout(() => {
      if (currentStep.id === "generation" || currentStep.id === "documents") {
        document.querySelector<HTMLElement>('[data-tour="nav-documents"]')?.click();
      }
      if (currentStep.id === "admin") {
        document.querySelector<HTMLElement>('[data-tour="nav-admin"]')?.click();
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [currentStep, isActive]);

  useEffect(() => {
    if (!isActive) return;
    const timer = window.setTimeout(() => updateRect(0), 280);
    const onMove = () => updateRect(99);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(retryRef.current);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [isActive, currentStep, updateRect]);

  if (!isActive || !currentStep) return null;

  const isLast = stepIndex >= steps.length - 1;
  const isFirst = stepIndex === 0;
  const lang = locale === "en" ? "en" : "fr";
  const title = currentStep.title?.[lang] ?? t(currentStep.titleKey ?? "");
  const body = currentStep.body?.[lang] ?? t(currentStep.bodyKey ?? "");
  const tour = getTour(tourId);
  const tourLabel = tour ? tour.title[lang] : null;
  const stepLabel = t("tutorial.stepOf")
    .replace("{current}", String(stepIndex + 1))
    .replace("{total}", String(steps.length));

  const placed = !currentStep.center && rect;
  const popoverStyle: CSSProperties = placed
    ? {
        position: "fixed",
        top: Math.min(rect.top + rect.height + 16, window.innerHeight - 220),
        left: Math.min(Math.max(16, rect.left), window.innerWidth - 436),
        width: 420,
        maxWidth: "calc(100vw - 2rem)",
        zIndex: 1080,
      }
    : {
        position: "fixed",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: 420,
        maxWidth: "calc(100vw - 2rem)",
        zIndex: 1080,
      };

  const tooltip = (
    <div className="popover bs-popover-bottom show" style={{ ...popoverStyle, display: "block", transition: "top .3s ease, left .3s ease" }}>
      <h3 className="popover-header">
        <small className="d-block text-uppercase text-muted">
          {tourLabel ? `${tourLabel} · ` : ""}
          {stepLabel}
        </small>
        {title}
      </h3>
      <div className="popover-body">
        <div className="progress mb-2" style={{ height: 4 }}>
          <div className="progress-bar" style={{ width: `${Math.round(((stepIndex + 1) / steps.length) * 100)}%`, background: "#487a91" }} />
        </div>
        <p>{body}</p>
        <div className="d-flex align-items-center justify-content-between">
          <button type="button" onClick={stopTutorial} className="btn btn-link btn-sm text-muted p-0">
            {t("tutorial.skip")}
          </button>
          <div>
            {!isFirst && (
              <button type="button" className="btn btn-default btn-sm mr-2" onClick={prevStep}>
                {t("tutorial.prev")}
              </button>
            )}
            <button type="button" className="btn btn-tip btn-sm" onClick={isLast ? stopTutorial : nextStep}>
              {isLast ? t("tutorial.finish") : t("tutorial.next")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 1070 }} role="dialog" aria-modal="true" aria-label={t("tutorial.dialogLabel")}>
      {rect && !currentStep.center ? (
        <div
          className="border border-info"
          style={{
            position: "fixed",
            pointerEvents: "none",
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            borderWidth: 3,
            transition: "all .3s",
            boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.62)",
          }}
        />
      ) : (
        <div className="tip-tour-backdrop" />
      )}
      {tooltip}
    </div>,
    document.body,
  );
}
