import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";

/** Boutons d'en-tête AdminLTE : mode sombre et plein écran. */
export default function HeaderToolButtons() {
  const { theme, toggleTheme } = useTheme();
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen?.();
    }
  };

  return (
    <>
      <li className="nav-item">
        <button
          type="button"
          className="nav-link btn btn-link"
          onClick={toggleTheme}
          title={theme === "dark" ? "Mode clair" : "Mode sombre"}
          aria-label={theme === "dark" ? "Mode clair" : "Mode sombre"}
        >
          <i className={`fas ${theme === "dark" ? "fa-sun" : "fa-moon"}`} />
        </button>
      </li>
      <li className="nav-item">
        <button
          type="button"
          className="nav-link btn btn-link"
          onClick={toggleFullscreen}
          title={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
          aria-label={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
        >
          <i className={`fas ${isFullscreen ? "fa-compress-arrows-alt" : "fa-expand-arrows-alt"}`} />
        </button>
      </li>
    </>
  );
}
