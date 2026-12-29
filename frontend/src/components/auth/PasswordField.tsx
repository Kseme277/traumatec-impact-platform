import { useState } from "react";

interface PasswordFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete?: string;
  id?: string;
}

/** Champ mot de passe AdminLTE (input-group avec cadenas et bouton afficher/masquer). */
export default function PasswordField({ value, onChange, placeholder, autoComplete, id }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="input-group mb-3">
      <input
        id={id}
        type={visible ? "text" : "password"}
        className="form-control"
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="input-group-append">
        <button
          type="button"
          className="input-group-text"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Masquer" : "Afficher"}
          tabIndex={-1}
        >
          <span className={`fas ${visible ? "fa-eye-slash" : "fa-lock"}`} />
        </button>
      </div>
    </div>
  );
}
