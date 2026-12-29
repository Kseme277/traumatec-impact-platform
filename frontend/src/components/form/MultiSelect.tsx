import type React from "react";
import { useState, useEffect, useRef } from "react";

interface Option {
  value: string;
  text: string;
}

interface MultiSelectProps {
  label: string;
  options: Option[];
  defaultSelected?: string[];
  value?: string[];
  onChange?: (selected: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

const MultiSelect: React.FC<MultiSelectProps> = ({
  label,
  options,
  defaultSelected = [],
  value,
  onChange,
  disabled = false,
  placeholder = "Select options",
}) => {
  const isControlled = value !== undefined;
  const [internalSelected, setInternalSelected] =
    useState<string[]>(defaultSelected);
  const selectedOptions = isControlled ? value : internalSelected;
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  const updateSelection = (newSelected: string[]) => {
    if (!isControlled) setInternalSelected(newSelected);
    onChange?.(newSelected);
  };

  const toggleDropdown = () => {
    if (!disabled) {
      setIsOpen((prev) => !prev);
      setFocusedIndex(-1);
    }
  };

  const handleSelect = (optionValue: string) => {
    const newSelected = selectedOptions.includes(optionValue)
      ? selectedOptions.filter((v) => v !== optionValue)
      : [...selectedOptions, optionValue];
    updateSelection(newSelected);
  };

  const removeOption = (optionValue: string) => {
    updateSelection(selectedOptions.filter((v) => v !== optionValue));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    e.preventDefault();
    switch (e.key) {
      case "Enter":
        if (!isOpen) {
          setIsOpen(true);
        } else if (focusedIndex >= 0) {
          handleSelect(options[focusedIndex].value);
        }
        break;
      case "Escape":
        setIsOpen(false);
        break;
      case "ArrowDown":
        if (!isOpen) {
          setIsOpen(true);
        } else {
          setFocusedIndex((prev) => (prev < options.length - 1 ? prev + 1 : 0));
        }
        break;
      case "ArrowUp":
        if (isOpen) {
          setFocusedIndex((prev) => (prev > 0 ? prev - 1 : options.length - 1));
        }
        break;
    }
  };

  return (
    <div className="w-100" ref={dropdownRef}>
      <label className="font-weight-bold" id={`${label}-label`}>
        {label}
      </label>

      <div className="position-relative">
        <div
          onClick={toggleDropdown}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-labelledby={`${label}-label`}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
        >
          <div
            className="form-control d-flex h-auto align-items-center"
            style={{
              minHeight: "calc(2.25rem + 2px)",
              cursor: disabled ? "not-allowed" : "pointer",
              backgroundColor: disabled ? "#e9ecef" : undefined,
            }}
          >
            <div className="d-flex flex-wrap flex-grow-1" style={{ gap: "0.25rem" }}>
              {selectedOptions.length > 0 ? (
                selectedOptions.map((value) => {
                  const text = options.find((opt) => opt.value === value)?.text || value;
                  return (
                    <span key={value} className="badge badge-secondary d-inline-flex align-items-center" style={{ fontSize: "0.85rem", fontWeight: 400 }}>
                      {text}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!disabled) removeOption(value);
                        }}
                        disabled={disabled}
                        className="close ml-2"
                        style={{ fontSize: "1rem", lineHeight: 1, color: "inherit" }}
                        aria-label={`Remove ${text}`}
                      >
                        &times;
                      </button>
                    </span>
                  );
                })
              ) : (
                <span className="text-muted" style={{ pointerEvents: "none" }}>
                  {placeholder}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleDropdown();
              }}
              disabled={disabled}
              className="btn btn-link btn-sm p-0 text-muted"
              tabIndex={-1}
            >
              <i className={`fas fa-chevron-${isOpen ? "up" : "down"}`} />
            </button>
          </div>
        </div>

        {isOpen && (
          <div
            className="dropdown-menu show w-100 shadow-sm"
            style={{ maxHeight: 260, overflowY: "auto", top: "100%", zIndex: 1000 }}
            onClick={(e) => e.stopPropagation()}
            role="listbox"
            aria-label={label}
          >
            {options.map((option, index) => {
              const isSelected = selectedOptions.includes(option.value);
              const isFocused = index === focusedIndex;
              return (
                <div
                  key={option.value}
                  className={`dropdown-item cursor-pointer ${isSelected ? "active" : ""} ${isFocused && !isSelected ? "bg-light" : ""}`}
                  style={{ whiteSpace: "normal" }}
                  onClick={() => handleSelect(option.value)}
                  role="option"
                  aria-selected={isSelected}
                >
                  {isSelected && <i className="fas fa-check mr-2" />}
                  {option.text}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default MultiSelect;
