import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "../../i18n/useTranslation";
import { useClickOutside } from "../adminlte/useClickOutside";

export interface SearchSelectOption {
  value: string;
  label: string;
  /** Texte secondaire affiché sous le libellé (aussi pris en compte par la recherche). */
  hint?: string;
  disabled?: boolean;
}

interface SearchSelectProps {
  options: SearchSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Libellé de l'entrée « aucun filtre » (ex. « Tous les événements ») ; permet de vider la sélection. */
  emptyLabel?: string;
  searchPlaceholder?: string;
  noResultsLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  className?: string;
  ariaLabel?: string;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Liste déroulante avec recherche : à préférer à <select> dès qu'il y a plus d'une dizaine d'options. */
export default function SearchSelect({
  options,
  value,
  onChange,
  placeholder = "Select…",
  emptyLabel,
  searchPlaceholder,
  noResultsLabel,
  disabled = false,
  invalid = false,
  id,
  className = "",
  ariaLabel,
}: SearchSelectProps) {
  const { t } = useTranslation();
  const searchText = searchPlaceholder ?? t("common.searchOption");
  const noMatchText = noResultsLabel ?? t("common.noMatch");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  useClickOutside(rootRef, open, close);

  const items = useMemo(() => {
    const all: SearchSelectOption[] = emptyLabel ? [{ value: "", label: emptyLabel }, ...options] : options;
    const q = normalize(query.trim());
    if (!q) return all;
    return all.filter((o) => o.value !== "" && normalize(`${o.label} ${o.hint ?? ""}`).includes(q));
  }, [options, emptyLabel, query]);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (open) {
      setActive(Math.max(0, items.findIndex((o) => o.value === value)));
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (opt: SearchSelectOption | undefined) => {
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div ref={rootRef} className={`position-relative ${className}`.trim()}>
      <button
        type="button"
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        className={`form-control text-left d-flex align-items-center justify-content-between${invalid ? " is-invalid" : ""}`}
        style={{ height: "calc(2.25rem + 2px)" }}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`text-truncate ${selected ? "" : "text-muted"}`}>
          {selected ? selected.label : value === "" && emptyLabel ? emptyLabel : placeholder}
        </span>
        <i className={`fas fa-chevron-${open ? "up" : "down"} ml-2 text-muted small`} />
      </button>

      {open && (
        <div className="dropdown-menu show shadow p-0 w-100" style={{ zIndex: 1055 }} onKeyDown={onKeyDown}>
          <div className="p-2 border-bottom">
            <input
              ref={inputRef}
              type="search"
              className="form-control form-control-sm"
              placeholder={searchText}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={searchText}
            />
          </div>
          <ul ref={listRef} role="listbox" className="list-unstyled mb-0" style={{ maxHeight: 260, overflowY: "auto" }}>
            {items.length === 0 ? (
              <li className="px-3 py-2 text-muted small">{noMatchText}</li>
            ) : (
              items.map((o, i) => (
                <li
                  key={o.value || "__empty"}
                  role="option"
                  aria-selected={o.value === value}
                  className={`dropdown-item${i === active ? " active" : ""}${o.value === value && i !== active ? " font-weight-bold" : ""}${o.disabled ? " disabled" : ""}`}
                  style={{ cursor: "pointer", whiteSpace: "normal" }}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                >
                  {o.label}
                  {o.hint ? <small className={`d-block ${i === active ? "" : "text-muted"}`}>{o.hint}</small> : null}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
