import { useAuth } from "../../context/AuthContext";
import ChatTypingDots from "./ChatTypingDots";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { assistantChat, type AssistantData } from "../../api/assistant";
import { SEARCH_ENTRIES } from "../../config/searchIndex";
import { useCommandAssistant } from "../../context/CommandAssistantContext";
import { useTutorial } from "../../context/TutorialContext";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import { buildAssistantHelpText, getAssistantExampleCommands } from "../../lib/assistantExamples";
import AssistantMessageBody from "./AssistantMessageBody";
import { getApiToken } from "../../lib/apiToken";
import { parseCommand, resolveNavigatePath } from "../../lib/commandParser";
import {
  listUpcomingEvents,
  runAnalyzeBudgetCommand,
  runAuditExportCommand,
  runCloseEventCommand,
  runCreateUserCommand,
  runGeneratePackageCommand,
  runResendInvitationCommand,
  runStorageGcCommand,
  runToggleUserCommand,
  searchEventsForCommand,
  searchUsersForCommand,
} from "../../lib/commandActions";
import type { Evenement } from "../../features/events/types";
import type { Utilisateur } from "../../features/auth/types";

type MessageRole = "user" | "assistant";

interface AssistantMessage {
  id: string;
  role: MessageRole;
  text: string;
  data?: AssistantData | null;
  tone?: "default" | "success" | "error" | "pending";
  typing?: boolean;
}

type PendingIntentType =
  | "generate_package"
  | "analyze_budget"
  | "block_user"
  | "unblock_user"
  | "close_event"
  | "resend_invitation";

interface PendingChoice<T> {
  kind: "event" | "user";
  items: T[];
  intentType: PendingIntentType;
}

function nextId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isMacPlatform() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

export default function CommandAssistant() {
  const { isOpen, close, open, consumeSeedMessage } = useCommandAssistant();
  const { startTutorial } = useTutorial();
  const { getToken } = useAuth();
  const { isAdmin, hasRole } = useTipAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<PendingChoice<Evenement | Utilisateur> | null>(null);
  const seedSubmitRef = useRef<string | null>(null);

  const appendMessage = useCallback((message: Omit<AssistantMessage, "id">) => {
    setMessages((prev) => [...prev, { ...message, id: nextId() }]);
  }, []);

  const updateLastAssistant = useCallback((text: string, tone: AssistantMessage["tone"] = "default", data?: AssistantData | null) => {
    setMessages((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i >= 0; i -= 1) {
        if (copy[i].role === "assistant" && copy[i].tone === "pending") {
          copy[i] = { ...copy[i], text, tone, typing: false, data };
          return copy;
        }
      }
      copy.push({ id: nextId(), role: "assistant", text, tone });
      return copy;
    });
  }, []);

  const showHelp = useCallback(() => {
    appendMessage({
      role: "assistant",
      text: buildAssistantHelpText(t, { isAdmin }),
    });
  }, [appendMessage, isAdmin, t]);

  useEffect(() => {
    if (!isOpen) {
      setMessages([]);
      seedSubmitRef.current = null;
      return;
    }
    setInput("");
    setPendingChoice(null);
    const seed = consumeSeedMessage();
    setMessages([{ id: nextId(), role: "assistant", text: t("assistant.welcome") }]);
    if (seed) {
      seedSubmitRef.current = seed;
    }
  }, [consumeSeedMessage, isOpen, t]);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isRunning, pendingChoice]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        if (isOpen) close();
        else open();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [close, isOpen, open]);

  const executeGenerate = useCallback(
    async (event: Evenement) => {
      appendMessage({ role: "assistant", text: t("assistant.generating"), tone: "pending" });
      const result = await runGeneratePackageCommand(getToken, event, (progress) => {
        updateLastAssistant(progress, "pending");
      });
      updateLastAssistant(result.message, result.success ? "success" : "error");
      if (result.detail) {
        appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
      }
      if (result.success) {
        navigate(`/documents/generation?event=${event.id}`);
      }
    },
    [appendMessage, getToken, navigate, t, updateLastAssistant],
  );

  const executeToggleUser = useCallback(
    async (user: Utilisateur, intentType: "block_user" | "unblock_user") => {
      appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
      const result = await runToggleUserCommand(getToken, user, { type: intentType, userQuery: "" });
      updateLastAssistant(result.message, result.success ? "success" : "error");
      if (result.detail) {
        appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
      }
    },
    [appendMessage, getToken, t, updateLastAssistant],
  );

  const executeCloseEvent = useCallback(
    async (event: Evenement) => {
      appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
      const result = await runCloseEventCommand(getToken, event);
      updateLastAssistant(result.message, result.success ? "success" : "error");
      if (result.detail) {
        appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
      }
    },
    [appendMessage, getToken, t, updateLastAssistant],
  );

  const executeAnalyzeBudget = useCallback(
    async (event: Evenement) => {
      appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
      const result = await runAnalyzeBudgetCommand(getToken, event);
      updateLastAssistant(result.message, result.success ? "success" : "error");
      if (result.detail) {
        appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
      }
    },
    [appendMessage, getToken, t, updateLastAssistant],
  );

  const executeResendInvitation = useCallback(
    async (user: Utilisateur) => {
      appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
      const result = await runResendInvitationCommand(getToken, user);
      updateLastAssistant(result.message, result.success ? "success" : "error");
      if (result.detail) {
        appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
      }
    },
    [appendMessage, getToken, t, updateLastAssistant],
  );

  const pickEvent = useCallback(
    async (events: Evenement[], intentType: "generate_package" | "close_event" | "analyze_budget", query: string) => {
      if (events.length === 0) {
        appendMessage({
          role: "assistant",
          text: t("assistant.noEvent").replace("{query}", query),
          tone: "error",
        });
        return;
      }
      if (events.length === 1) {
        if (intentType === "generate_package") await executeGenerate(events[0]);
        else if (intentType === "analyze_budget") await executeAnalyzeBudget(events[0]);
        else await executeCloseEvent(events[0]);
        return;
      }
      setPendingChoice({ kind: "event", items: events, intentType });
      appendMessage({ role: "assistant", text: t("assistant.pickEvent") });
    },
    [appendMessage, executeAnalyzeBudget, executeCloseEvent, executeGenerate, t],
  );

  const pickUser = useCallback(
    async (users: Utilisateur[], intentType: PendingIntentType, query: string) => {
      if (users.length === 0) {
        appendMessage({
          role: "assistant",
          text: t("assistant.noUser").replace("{query}", query),
          tone: "error",
        });
        return;
      }
      if (users.length === 1) {
        if (intentType === "block_user" || intentType === "unblock_user") {
          await executeToggleUser(users[0], intentType);
        } else if (intentType === "resend_invitation") {
          await executeResendInvitation(users[0]);
        }
        return;
      }
      setPendingChoice({ kind: "user", items: users, intentType });
      appendMessage({ role: "assistant", text: t("assistant.pickUser") });
    },
    [appendMessage, executeResendInvitation, executeToggleUser, t],
  );

  const askAi = useCallback(
    async (text: string, priorMessages: AssistantMessage[]) => {
      appendMessage({ role: "assistant", text: "", tone: "pending", typing: true });
      try {
        const token = await getApiToken(getToken);
        const history = priorMessages
          .filter((message) => message.tone !== "pending")
          .map((message) => ({ role: message.role, content: message.text }));
        const response = await assistantChat(token, text, history);
        updateLastAssistant(response.reply, "default", response.data);
      } catch {
        updateLastAssistant(t("assistant.aiError"), "error");
      }
    },
    [appendMessage, getToken, t, updateLastAssistant],
  );

  const handleSubmit = useCallback(
    async (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || isRunning) return;

      setInput("");
      setPendingChoice(null);
      appendMessage({ role: "user", text });

      const intent = parseCommand(text);

      if (intent.type === "help") {
        showHelp();
        return;
      }

      if (intent.type === "start_tutorial") {
        close();
        window.setTimeout(() => startTutorial(), 200);
        return;
      }

      if (intent.type === "unknown") {
        setIsRunning(true);
        try {
          await askAi(text, messages);
        } finally {
          setIsRunning(false);
        }
        return;
      }

      setIsRunning(true);
      try {
        if (intent.type === "list_events") {
          appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
          const result = await listUpcomingEvents(getToken);
          updateLastAssistant(result.message, result.success ? "success" : "error");
          if (result.detail) {
            appendMessage({ role: "assistant", text: result.detail, tone: "success" });
          }
          return;
        }

        if (intent.type === "navigate") {
          const target = resolveNavigatePath(
            intent.label,
            SEARCH_ENTRIES.filter((e) => isAdmin || !e.roles?.length || e.roles.some((r) => hasRole(r))),
            isAdmin,
          );
          if (!target) {
            appendMessage({
              role: "assistant",
              text: t("assistant.noPage").replace("{query}", intent.label),
              tone: "error",
            });
            return;
          }
          appendMessage({
            role: "assistant",
            text: t("assistant.navigating").replace("{page}", target.label),
            tone: "success",
          });
          close();
          navigate(target.path);
          return;
        }

        if (intent.type === "generate_package") {
          const events = await searchEventsForCommand(getToken, intent.eventQuery);
          await pickEvent(events, "generate_package", intent.eventQuery);
          return;
        }

        if (intent.type === "close_event") {
          const events = await searchEventsForCommand(getToken, intent.eventQuery);
          await pickEvent(events, "close_event", intent.eventQuery);
          return;
        }

        if (intent.type === "analyze_budget") {
          const events = await searchEventsForCommand(getToken, intent.eventQuery);
          await pickEvent(events, "analyze_budget", intent.eventQuery);
          return;
        }

        if (intent.type === "create_user") {
          if (!isAdmin) {
            appendMessage({ role: "assistant", text: t("assistant.adminOnly"), tone: "error" });
            return;
          }
          appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
          const result = await runCreateUserCommand(getToken, {
            prenom: intent.prenom,
            nom: intent.nom,
            email: intent.email,
            role: intent.role,
          });
          updateLastAssistant(result.message, result.success ? "success" : "error");
          if (result.detail) {
            appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
          }
          return;
        }

        if (intent.type === "run_storage_gc" || intent.type === "run_audit_export") {
          if (!isAdmin) {
            appendMessage({ role: "assistant", text: t("assistant.adminOnly"), tone: "error" });
            return;
          }
          appendMessage({ role: "assistant", text: t("assistant.processing"), tone: "pending" });
          const result =
            intent.type === "run_storage_gc"
              ? await runStorageGcCommand(getToken, intent.purgeAll)
              : await runAuditExportCommand(getToken);
          updateLastAssistant(result.message, result.success ? "success" : "error");
          if (result.detail) {
            appendMessage({ role: "assistant", text: result.detail, tone: result.success ? "success" : "error" });
          }
          return;
        }

        if (intent.type === "block_user" || intent.type === "unblock_user" || intent.type === "resend_invitation") {
          if (!isAdmin) {
            appendMessage({ role: "assistant", text: t("assistant.adminOnly"), tone: "error" });
            return;
          }
          const users = await searchUsersForCommand(getToken, intent.userQuery);
          await pickUser(users, intent.type, intent.userQuery);
        }
      } finally {
        setIsRunning(false);
      }
    },
    [
      appendMessage,
      askAi,
      close,
      getToken,
      input,
      isAdmin,
      hasRole,
      isRunning,
      messages,
      navigate,
      pickEvent,
      pickUser,
      showHelp,
      startTutorial,
      t,
      updateLastAssistant,
    ],
  );

  useEffect(() => {
    if (!isOpen || isRunning || !seedSubmitRef.current) return;
    const seed = seedSubmitRef.current;
    seedSubmitRef.current = null;
    void handleSubmit(seed);
  }, [handleSubmit, isOpen, isRunning]);

  const handlePick = async (item: Evenement | Utilisateur) => {
    if (!pendingChoice || isRunning) return;
    setIsRunning(true);
    setPendingChoice(null);
    try {
      if (pendingChoice.kind === "event") {
        const event = item as Evenement;
        if (pendingChoice.intentType === "generate_package") await executeGenerate(event);
        else if (pendingChoice.intentType === "analyze_budget") await executeAnalyzeBudget(event);
        else if (pendingChoice.intentType === "close_event") await executeCloseEvent(event);
      } else {
        const user = item as Utilisateur;
        if (pendingChoice.intentType === "resend_invitation") {
          await executeResendInvitation(user);
        } else {
          await executeToggleUser(user, pendingChoice.intentType as "block_user" | "unblock_user");
        }
      }
    } finally {
      setIsRunning(false);
    }
  };

  const shortcutLabel = isMacPlatform() ? "⌘⇧A" : "Ctrl+Shift+A";
  const suggestions = useMemo(
    () => getAssistantExampleCommands(t, { isAdmin }),
    [isAdmin, t],
  );

  if (!isOpen) return null;

  return (
    <>
    <div className="tip-assistant-backdrop" onClick={close} aria-hidden="true" />
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("assistant.dialogLabel")}
      className="card card-primary card-outline tip-assistant-panel"
    >
      <div className="card-header d-flex align-items-center">
        <i className="fas fa-magic mr-2 text-info" />
        <div className="flex-grow-1" style={{ minWidth: 0 }}>
          <h3 className="card-title float-none mb-0 h6 font-weight-bold">{t("assistant.title")}</h3>
          <small className="text-muted d-block text-truncate">{t("assistant.subtitle")}</small>
        </div>
        <button type="button" className="close ml-2" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={close}>
          <span aria-hidden="true">&times;</span>
        </button>
      </div>

      <div ref={scrollRef} className="card-body">
        {messages.map((message) => {
          const bubbleClass =
            message.role === "user"
              ? "bg-info text-white"
              : message.tone === "error"
                ? "alert-danger"
                : message.tone === "success"
                  ? "alert-success"
                  : "bg-light";
          return (
            <div key={message.id} className={`d-flex mb-2 ${message.role === "user" ? "justify-content-end" : "justify-content-start"}`}>
              {message.role === "assistant" && <i className="fas fa-magic text-info mr-2 mt-2" />}
              <div className={`rounded px-3 py-2 ${bubbleClass}`} style={{ maxWidth: "85%" }}>
                {message.tone === "pending" && message.typing ? (
                  <ChatTypingDots />
                ) : (
                  <>
                    {message.tone === "pending" && <i className="fas fa-spinner fa-spin mr-2" />}
                    {message.role === "assistant" && message.tone !== "pending" ? (
                      <AssistantMessageBody text={message.text} data={message.data} />
                    ) : (
                      <span style={{ whiteSpace: "pre-wrap" }}>{message.text}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {pendingChoice && (
          <div className="list-group mt-2">
            <span className="list-group-item small font-weight-bold text-muted">{t("assistant.chooseOne")}</span>
            {pendingChoice.items.map((item) => (
              <button
                key={pendingChoice.kind === "event" ? (item as Evenement).id : (item as Utilisateur).id}
                type="button"
                onClick={() => void handlePick(item)}
                className="list-group-item list-group-item-action"
              >
                <strong className="d-block">
                  {pendingChoice.kind === "event"
                    ? (item as Evenement).title
                    : `${(item as Utilisateur).prenom} ${(item as Utilisateur).nom}`}
                </strong>
                <small className="text-muted">
                  {pendingChoice.kind === "event"
                    ? `${(item as Evenement).project_number} · ${(item as Evenement).city ?? ""}`
                    : (item as Utilisateur).email}
                </small>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card-footer">
        <p className="small font-weight-bold text-muted mb-1">{t("assistant.examplesLabel")}</p>
        <div className="mb-2" style={{ maxHeight: 84, overflowY: "auto" }}>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void handleSubmit(suggestion)}
              disabled={isRunning}
              className="btn btn-xs btn-outline-secondary mr-1 mb-1"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <div className="input-group">
          <textarea
            ref={inputRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={t("assistant.placeholder")}
            disabled={isRunning}
            className="form-control"
            style={{ resize: "none" }}
          />
          <div className="input-group-append">
            <button type="button" className="btn btn-tip" onClick={() => void handleSubmit()} disabled={isRunning || !input.trim()}>
              <i className={isRunning ? "fas fa-spinner fa-spin" : "fas fa-paper-plane"} />
            </button>
          </div>
        </div>
        <div className="d-flex justify-content-between small text-muted mt-1">
          <span>{t("assistant.hint")}</span>
          <span>{shortcutLabel}</span>
        </div>
      </div>
    </div>
    </>
  );
}
