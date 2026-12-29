import { useRef, useState } from "react";
import { useLanguage, type AppLocale } from "../../context/LanguageContext";
import { useClickOutside } from "../adminlte/useClickOutside";

const LANGUAGES: { code: AppLocale; label: string; flagSrc: string }[] = [
  { code: "fr", label: "Français", flagSrc: "/images/country/country-02.svg" },
  { code: "en", label: "English", flagSrc: "/images/country/country-04.svg" },
];

export default function LanguageDropdown() {
  const { locale, setLocale } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const current = LANGUAGES.find((l) => l.code === locale) ?? LANGUAGES[0];
  useClickOutside(ref, isOpen, () => setIsOpen(false));

  return (
    <li ref={ref} className="nav-item dropdown">
      <button
        type="button"
        className="nav-link btn btn-link border-0"
        aria-label="Changer de langue"
        aria-expanded={isOpen ? "true" : "false"}
        onClick={() => setIsOpen((open) => !open)}
      >
        <img src={current.flagSrc} alt="" width={22} height={16} style={{ objectFit: "cover" }} aria-hidden="true" />
      </button>
      <div className={`dropdown-menu dropdown-menu-right ${isOpen ? "show" : ""}`}>
        <span className="dropdown-header">Langue</span>
        {LANGUAGES.map((lang) => (
          <button
            key={lang.code}
            type="button"
            className={`dropdown-item ${locale === lang.code ? "active" : ""}`}
            onClick={() => {
              setLocale(lang.code);
              setIsOpen(false);
            }}
          >
            <img src={lang.flagSrc} alt="" width={20} height={14} className="mr-2" style={{ objectFit: "cover" }} />
            {lang.label}
          </button>
        ))}
      </div>
    </li>
  );
}
