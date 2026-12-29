import { useRef, useEffect } from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean; // Control close button visibility
  isFullscreen?: boolean; // Default to false for backwards compatibility
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  className,
  showCloseButton = true,
  isFullscreen = false,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscape);
    }

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }

    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <>
      <div className="modal-backdrop show" style={{ zIndex: 1050 }} onClick={isFullscreen ? undefined : onClose} />
      <div
        className="modal d-block show"
        style={{ zIndex: 1055, overflowY: "auto" }}
        role="dialog"
        aria-modal="true"
        onClick={isFullscreen ? undefined : onClose}
      >
        <div
          className={`modal-dialog modal-dialog-centered ${isFullscreen ? "modal-fullscreen" : ""} ${className ?? ""}`.trim()}
          style={isFullscreen ? { maxWidth: "100%", margin: 0, height: "100%" } : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            ref={modalRef}
            className="modal-content position-relative"
            style={isFullscreen ? { height: "100%", borderRadius: 0 } : undefined}
          >
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="close position-absolute"
                style={{ right: "0.9rem", top: "0.6rem", zIndex: 5 }}
                aria-label="Close"
              >
                <span aria-hidden="true">&times;</span>
              </button>
            )}
            <div>{children}</div>
          </div>
        </div>
      </div>
    </>
  );
};
