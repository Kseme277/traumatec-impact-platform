import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useSidebar } from "../../context/SidebarContext";
import { useTutorial } from "../../context/TutorialContext";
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
  const { t } = useTranslation();
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const updateRect = useCallback(() => {
    if (!isActive || !currentStep?.target || currentStep.center) {
      setRect(null);
      return;
    }
    const element = document.querySelector(`[data-tour="${currentStep.target}"]`);
    if (!element) {
      setRect(null);
      return;
    }
    const box = element.getBoundingClientRect();
    setRect({
      top: box.top - PADDING,
      left: box.left - PADDING,
      width: box.width + PADDING * 2,
      height: box.height + PADDING * 2,
    });
    element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [currentStep, isActive]);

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
    const timer = window.setTimeout(updateRect, 280);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [isActive, currentStep, updateRect]);

  if (!isActive || !currentStep) return null;

  const isLast = stepIndex >= steps.length - 1;
  const isFirst = stepIndex === 0;
  const title = t(currentStep.titleKey);
  const body = t(currentStep.bodyKey);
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
    <div className="popover bs-popover-bottom show" style={{ ...popoverStyle, display: "block" }}>
      <h3 className="popover-header">
        <small className="d-block text-uppercase text-muted">{stepLabel}</small>
        {title}
      </h3>
      <div className="popover-body">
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
