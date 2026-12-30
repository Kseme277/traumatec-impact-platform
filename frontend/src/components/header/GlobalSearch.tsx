import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { fetchAuditEvents } from "../../api/audit";
import { fetchEvents } from "../../api/events";
import { fetchAllUsers } from "../../api/users";
import { filterSearchEntries, SEARCH_ENTRIES, type SearchEntry } from "../../config/searchIndex";
import { useCommandAssistant } from "../../context/CommandAssistantContext";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import { useTipSWR } from "../../lib/swr";
import "../adminlte/tipExtras.css";
import { useClickOutside } from "../adminlte/useClickOutside";

interface SearchResult extends SearchEntry {
  kind: "page" | "event" | "user" | "audit";
}

function isMacPlatform() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { isAdmin, hasRole } = useTipAuth();
  const { openWithMessage } = useCommandAssistant();
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const pageResults = useMemo(
    () =>
      filterSearchEntries(query, SEARCH_ENTRIES, { adminOnly: isAdmin, hasRole }).map((entry) => ({
        ...entry,
        kind: "page" as const,
      })),
    [query, isAdmin, hasRole],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen || trimmed.length < 2) {
      setDebouncedQuery("");
      return;
    }
    const timeout = window.setTimeout(() => setDebouncedQuery(trimmed), 250);
    return () => window.clearTimeout(timeout);
  }, [isOpen, query]);

  const searchKey =
    isOpen && debouncedQuery.length >= 2
      ? (["global-search", debouncedQuery, isAdmin] as const)
      : null;

  const { data: dynamicResults = [], isLoading: isSearching } = useTipSWR(
    searchKey,
    async (token) => {
      const needle = debouncedQuery.toLowerCase();
      const next: SearchResult[] = [];

      // Les pages événements ne sont accessibles qu'à l'admin et au support.
      const canSearchEvents = hasRole("administrateur") || hasRole("support_administratif");
      const eventsResponse = canSearchEvents
        ? await fetchEvents(token, { q: debouncedQuery, page: 1, page_size: 10 })
        : { items: [] };
      for (const event of eventsResponse.items.slice(0, 5)) {
        next.push({
          id: `event-${event.id}`,
          title: event.title,
          subtitle: `${event.project_number} · ${event.city ?? ""} ${event.country ?? ""}`.trim(),
          path: `/evenements/${event.id}`,
          category: t("search.categoryEvent"),
          keywords: [],
          kind: "event",
        });
      }

      if (isAdmin && token) {
        const users = await fetchAllUsers(token);
        for (const user of users) {
          const haystack = `${user.prenom} ${user.nom} ${user.email} ${user.role}`.toLowerCase();
          if (!haystack.includes(needle)) continue;
          next.push({
            id: `user-${user.id}`,
            title: `${user.prenom} ${user.nom}`,
            subtitle: `${user.email} · ${user.role}`,
            path: `/admin/utilisateurs/${user.id}`,
            category: t("search.categoryUser"),
            keywords: [],
            kind: "user",
          });
          if (next.filter((r) => r.kind === "user").length >= 5) break;
        }

        const logsResponse = await fetchAuditEvents(token, { q: debouncedQuery, page_size: 5 });
        for (const log of logsResponse.items) {
          next.push({
            id: `audit-${log.id}`,
            title: log.action,
            subtitle:
              [log.actor_name, log.entity_type, log.entity_id].filter(Boolean).join(" · ") ||
              log.created_at,
            path: "/admin/audit",
            category: t("search.categoryAudit"),
            keywords: [],
            kind: "audit",
          });
        }
      }

      return next;
    },
  );

  const results = useMemo(() => [...pageResults, ...dynamicResults], [pageResults, dynamicResults]);

  const openPalette = useCallback(() => {
    setIsOpen(true);
    setSelectedIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const closePalette = useCallback(() => {
    setIsOpen(false);
    setQuery("");
    setDebouncedQuery("");
    setSelectedIndex(0);
  }, []);

  const goTo = useCallback(
    (result: SearchResult) => {
      closePalette();
      navigate(result.path);
    },
    [closePalette, navigate],
  );

  const askAssistant = useCallback(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    closePalette();
    openWithMessage(trimmed);
  }, [closePalette, openWithMessage, query]);

  const trimmedQuery = query.trim();
  useClickOutside(formRef, isOpen, closePalette);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (isOpen) {
          closePalette();
        } else {
          openPalette();
        }
        return;
      }

      if (!isOpen) return;

      if (event.key === "Escape") {
        event.preventDefault();
        closePalette();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((index) => Math.max(index - 1, 0));
      } else if (event.key === "Enter" && results[selectedIndex]) {
        event.preventDefault();
        goTo(results[selectedIndex]);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closePalette, goTo, isOpen, openPalette, results, selectedIndex]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, results.length]);

  const shortcutLabel = isMacPlatform() ? "⌘K" : "Ctrl+K";
  const showSearching = Boolean(searchKey) && isSearching && dynamicResults.length === 0;

  return (
    <form
      ref={formRef}
      className="form-inline ml-3 position-relative d-none d-lg-flex"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (results[selectedIndex]) goTo(results[selectedIndex]);
      }}
    >
      <div className="input-group input-group-sm" style={{ width: isOpen ? 520 : 270, maxWidth: "50vw", transition: "width .25s ease" }}>
        <input
          ref={inputRef}
          className="form-control form-control-navbar tip-nav-input border-0 rounded-0"
          style={{ height: 46 }}
          type="search"
          autoComplete="off"
          value={query}
          placeholder={t("search.placeholder")}
          aria-label={t("search.dialogLabel")}
          title={shortcutLabel}
          onFocus={() => {
            setIsOpen(true);
            setSelectedIndex(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
        />
        <div className="input-group-append">
          <button className="btn btn-navbar tip-nav-input border-0 rounded-0" type="submit" aria-label={t("search.placeholder")} style={{ height: 46 }}>
            <i className="fas fa-search" />
          </button>
        </div>
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label={t("search.dialogLabel")}
          className="dropdown-menu show shadow"
          style={{ top: "100%", left: 0, width: 520, maxWidth: "90vw", maxHeight: 420, overflowY: "auto" }}
        >
          {trimmedQuery.length >= 2 && (
            <button type="button" className="dropdown-item text-info border-bottom" onClick={askAssistant}>
              <i className="fas fa-magic mr-2" />
              <strong>{t("assistant.askFromSearch").replace("{query}", trimmedQuery)}</strong>
              <small className="d-block text-muted">{t("assistant.subtitle")}</small>
            </button>
          )}

          {results.length === 0 ? (
            <span className="dropdown-item-text text-center text-muted py-3">
              {showSearching ? t("search.loading") : t("search.noResults")}
            </span>
          ) : (
            results.map((result, index) => (
              <button
                key={result.id}
                type="button"
                className={`dropdown-item ${index === selectedIndex ? "active" : ""}`}
                onClick={() => goTo(result)}
              >
                <span className="badge badge-secondary mr-2">{result.category}</span>
                <strong>{result.title}</strong>
                {result.subtitle && <small className={`d-block text-truncate ${index === selectedIndex ? "" : "text-muted"}`}>{result.subtitle}</small>}
              </button>
            ))
          )}
          <div className="dropdown-divider" />
          <span className="dropdown-item-text small text-muted d-flex justify-content-between">
            <span>{t("search.hints")}</span>
            <span>{shortcutLabel}</span>
          </span>
        </div>
      )}
    </form>
  );
}
