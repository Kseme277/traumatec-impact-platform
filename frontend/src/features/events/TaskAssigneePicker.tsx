import { useEffect, useMemo, useRef, useState } from "react";
import type { Utilisateur } from "../auth/types";

export function userDisplayName(u: Pick<Utilisateur, "prenom" | "nom" | "email">): string {
  return `${u.prenom ?? ""} ${u.nom ?? ""}`.trim() || u.email;
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Pastille d'avatar (photo Google si disponible, sinon initiales). */
export function PersonAvatar({ name, url, size = 22 }: { name: string; url?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <span className="tip-avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

interface Props {
  users: Utilisateur[];
  /** Id sélectionné (null = aucun). */
  value: number | null;
  /** Ancien responsable en texte libre (sans id), affiché tel quel. */
  legacyName?: string | null;
  onChange: (user: Utilisateur | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  noneLabel: string;
  emptyLabel: string;
}

/** Liste déroulante avec recherche pour choisir un utilisateur du système. */
export default function TaskAssigneePicker({
  users,
  value,
  legacyName,
  onChange,
  placeholder,
  searchPlaceholder,
  noneLabel,
  emptyLabel,
}: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const selected = users.find((u) => u.id === value) ?? null;
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((u) => `${userDisplayName(u)} ${u.email}`.toLowerCase().includes(needle));
  }, [users, q]);

  const label = selected ? userDisplayName(selected) : legacyName || "";

  return (
    <div className="tip-assignee" ref={ref}>
      <button type="button" className="form-control form-control-sm tip-assignee-btn" onClick={() => setOpen(!open)}>
        {label ? (
          <>
            <PersonAvatar name={label} url={selected?.avatar_url} />
            <span className="tip-assignee-name">{label}</span>
          </>
        ) : (
          <span className="text-muted">{placeholder}</span>
        )}
        <i className="fas fa-chevron-down ml-auto small text-muted" />
      </button>
      {open && (
        <div className="tip-assignee-menu">
          <input
            autoFocus
            className="form-control form-control-sm"
            placeholder={searchPlaceholder}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul>
            <li>
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                <i className="far fa-user-circle mr-1" /> {noneLabel}
              </button>
            </li>
            {filtered.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  className={u.id === value ? "is-selected" : ""}
                  onClick={() => {
                    onChange(u);
                    setOpen(false);
                    setQ("");
                  }}
                >
                  <PersonAvatar name={userDisplayName(u)} url={u.avatar_url} />
                  <span className="tip-assignee-name">{userDisplayName(u)}</span>
                </button>
              </li>
            ))}
            {filtered.length === 0 && <li className="text-muted small px-2 py-1">{emptyLabel}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
