import { useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { getApiToken } from "../../lib/apiToken";
import { useTipSWR } from "../../lib/swr";
import { confirmAction, showError } from "../../lib/swal";
import {
  createEventTask,
  deleteEventTask,
  fetchEventTasks,
  updateEventTask,
  type EventTask,
  type EventTaskInput,
  type EventTaskPriority,
  type EventTaskStatus,
} from "../../api/eventTasks";
import { fetchUsersDirectory } from "../../api/workflow";
import TaskAssigneePicker, { PersonAvatar, userDisplayName } from "./TaskAssigneePicker";
import { useTranslation } from "../../i18n/useTranslation";
import type { Utilisateur } from "../auth/types";
import "./EventKanban.css";

const COLUMNS: { status: EventTaskStatus; label: string }[] = [
  { status: "backlog", label: "Backlog" },
  { status: "todo", label: "À faire" },
  { status: "doing", label: "En cours" },
  { status: "done", label: "Terminé" },
];

interface Props {
  eventId: string;
  onTasksChange?: (tasks: EventTask[]) => void;
  /** Après toute modification : rafraîchit la progression (liste + détail). */
  onChanged?: () => void;
  /** Raccourci de la tâche « inscriptions » : bascule vers l'onglet Informations. */
  onOpenRegistration?: () => void;
}

interface Draft {
  title: string;
  due_date: string;
  assignee_name: string;
  assignee_user_id: number | null;
  priority: EventTaskPriority;
}

const emptyDraft: Draft = { title: "", due_date: "", assignee_name: "", assignee_user_id: null, priority: "normal" };

const PRIORITIES: { value: EventTaskPriority; key: string }[] = [
  { value: "low", key: "kanban.priorityLow" },
  { value: "normal", key: "kanban.priorityNormal" },
  { value: "high", key: "kanban.priorityHigh" },
  { value: "urgent", key: "kanban.priorityUrgent" },
];

function isLate(task: EventTask): boolean {
  if (!task.due_date || task.status === "done") return false;
  return task.due_date < new Date().toISOString().slice(0, 10);
}

export default function EventKanban({ eventId, onTasksChange, onChanged, onOpenRegistration }: Props) {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const { data, mutate, isLoading } = useTipSWR<EventTask[]>(["event-tasks", eventId], (token) =>
    fetchEventTasks(token, eventId).then((tasks) => {
      onTasksChange?.(tasks);
      return tasks;
    }),
  );
  const { data: directory } = useTipSWR<Utilisateur[]>(["users-directory-tasks"], (token) => fetchUsersDirectory(token));
  const users = useMemo(
    () => (directory ?? []).filter((u) => u.est_actif !== false).sort((a, b) => userDisplayName(a).localeCompare(userDisplayName(b))),
    [directory],
  );
  const userById = useMemo(() => new Map((directory ?? []).map((u) => [u.id, u])), [directory]);
  const tasks = data ?? [];
  const [fAssignee, setFAssignee] = useState("");
  const [fPriority, setFPriority] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<EventTaskStatus | null>(null);
  const [adding, setAdding] = useState<EventTaskStatus | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);

  const run = async (action: (token: string | null) => Promise<unknown>) => {
    setBusy(true);
    try {
      await action(await getApiToken(getToken));
      const fresh = await mutate();
      if (fresh) onTasksChange?.(fresh);
      onChanged?.();
    } catch (e) {
      await showError(e instanceof Error ? e.message : "Une erreur est survenue");
    } finally {
      setBusy(false);
    }
  };

  const byColumn = (status: EventTaskStatus) =>
    tasks.filter((t) => t.status === status).sort((a, b) => a.position - b.position);

  /** Clé de responsable : id utilisateur, sinon ancien texte libre. */
  const assigneeKey = (t: EventTask) =>
    t.assignee_user_id != null ? `u:${t.assignee_user_id}` : t.assignee_name ? `n:${t.assignee_name}` : "none";
  const assigneeOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const task of tasks) {
      const k = assigneeKey(task);
      if (k === "none") continue;
      const u = task.assignee_user_id != null ? userById.get(task.assignee_user_id) : undefined;
      m.set(k, u ? userDisplayName(u) : task.assignee_name || k);
    }
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [tasks, userById]);
  const filtering = Boolean(fAssignee || fPriority);
  const visible = (status: EventTaskStatus) =>
    byColumn(status).filter(
      (t) => (!fAssignee || assigneeKey(t) === fAssignee) && (!fPriority || (t.priority ?? "normal") === fPriority),
    );

  const onDrop = async (status: EventTaskStatus, beforeId?: string) => {
    const id = dragId;
    setDragId(null);
    setOverCol(null);
    if (!id) return;
    const col = byColumn(status).filter((t) => t.id !== id);
    const idx = beforeId ? col.findIndex((t) => t.id === beforeId) : col.length;
    const position = idx < 0 ? col.length : idx;
    const current = tasks.find((t) => t.id === id);
    if (!current) return;
    // Mise à jour optimiste
    void mutate(
      tasks.map((t) => (t.id === id ? { ...t, status, position: position - 0.5 } : t)),
      { revalidate: false },
    );
    await run((token) => updateEventTask(token, eventId, id, { status, position }));
  };

  const openAdd = (status: EventTaskStatus) => {
    setAdding(status);
    setEditing(null);
    setDraft(emptyDraft);
  };

  const openEdit = (task: EventTask) => {
    setEditing(task.id);
    setAdding(null);
    setDraft({
      title: task.title,
      due_date: task.due_date ?? "",
      assignee_name: task.assignee_name ?? "",
      assignee_user_id: task.assignee_user_id ?? null,
      priority: task.priority ?? "normal",
    });
  };

  const close = () => {
    setAdding(null);
    setEditing(null);
    setDraft(emptyDraft);
  };

  const submitAdd = async (status: EventTaskStatus) => {
    if (!draft.title.trim()) return;
    const body = {
      title: draft.title.trim(),
      status,
      due_date: draft.due_date || null,
      assignee_name: draft.assignee_name.trim() || null,
      assignee_user_id: draft.assignee_user_id,
      priority: draft.priority,
    };
    close();
    await run((token) => createEventTask(token, eventId, body));
  };

  const submitEdit = async (id: string) => {
    if (!draft.title.trim()) return;
    const body: EventTaskInput = {
      title: draft.title.trim(),
      due_date: draft.due_date || null,
      assignee_name: draft.assignee_name.trim() || null,
      assignee_user_id: draft.assignee_user_id,
      priority: draft.priority,
    };
    close();
    await run((token) => updateEventTask(token, eventId, id, body));
  };

  const remove = async (task: EventTask) => {
    const ok = await confirmAction({ title: "Supprimer cette tâche ?", text: task.title, confirmText: "Supprimer" });
    if (ok) await run((token) => deleteEventTask(token, eventId, task.id));
  };

  const form = (onSubmit: () => void, submitLabel: string) => (
    <form
      className="tip-kanban-form mb-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <input
        autoFocus
        className="form-control form-control-sm"
        placeholder="Titre de la tâche"
        maxLength={255}
        disabled={Boolean(editing && tasks.find((x) => x.id === editing)?.is_system)}
        value={draft.title}
        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
      />
      <input
        type="date"
        className="form-control form-control-sm"
        aria-label="Échéance"
        value={draft.due_date}
        onChange={(e) => setDraft({ ...draft, due_date: e.target.value })}
      />
      <TaskAssigneePicker
        users={users}
        value={draft.assignee_user_id}
        legacyName={draft.assignee_user_id == null ? draft.assignee_name : null}
        placeholder={t("kanban.assigneePlaceholder")}
        searchPlaceholder={t("kanban.assigneeSearch")}
        noneLabel={t("kanban.assigneeNone")}
        emptyLabel={t("kanban.assigneeEmpty")}
        onChange={(u) =>
          setDraft({ ...draft, assignee_user_id: u ? u.id : null, assignee_name: u ? userDisplayName(u) : "" })
        }
      />
      <select
        className="form-control form-control-sm"
        aria-label={t("kanban.priority")}
        value={draft.priority}
        onChange={(e) => setDraft({ ...draft, priority: e.target.value as EventTaskPriority })}
      >
        {PRIORITIES.map((p) => (
          <option key={p.value} value={p.value}>
            {t("kanban.priority")} : {t(p.key)}
          </option>
        ))}
      </select>
      <div className="d-flex" style={{ gap: ".4rem" }}>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !draft.title.trim()}>
          {submitLabel}
        </button>
        <button type="button" className="btn btn-sm btn-default" onClick={close}>
          Annuler
        </button>
      </div>
    </form>
  );

  if (isLoading && !data) return <p className="text-muted">Chargement…</p>;

  return (
    <>
      <div className="tip-kanban-filters">
        <select className="form-control form-control-sm" aria-label={t("kanban.filterAssignee")} value={fAssignee} onChange={(e) => setFAssignee(e.target.value)}>
          <option value="">{t("kanban.filterAssignee")}</option>
          <option value="none">{t("kanban.filterUnassigned")}</option>
          {assigneeOptions.map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
        <select className="form-control form-control-sm" aria-label={t("kanban.filterPriority")} value={fPriority} onChange={(e) => setFPriority(e.target.value)}>
          <option value="">{t("kanban.filterPriority")}</option>
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {t(p.key)}
            </option>
          ))}
        </select>
        {filtering && (
          <button type="button" className="btn btn-sm btn-default" onClick={() => { setFAssignee(""); setFPriority(""); }}>
            <i className="fas fa-times mr-1" />
            {t("kanban.filterReset")}
          </button>
        )}
      </div>
      <div className="tip-kanban">
        {COLUMNS.map((col) => {
          const items = visible(col.status);
          return (
            <div
              key={col.status}
              data-status={col.status}
              className={`tip-kanban-col ${overCol === col.status ? "is-over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOverCol(col.status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                void onDrop(col.status);
              }}
            >
              <div className="tip-kanban-head">
                <span>{col.label}</span>
                <span className="tip-kanban-count">{items.length}</span>
              </div>
              {items.map((task) =>
                editing === task.id ? (
                  <div key={task.id}>{form(() => void submitEdit(task.id), "Enregistrer")}</div>
                ) : (
                  <div
                    key={task.id}
                    data-priority={task.priority ?? "normal"}
                    className={`tip-kanban-card ${dragId === task.id ? "is-dragging" : ""} ${task.status === "done" ? "is-done" : ""}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", task.id);
                      setDragId(task.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverCol(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void onDrop(col.status, task.id);
                    }}
                  >
                    <div className="tip-kanban-title">{task.title}</div>
                    <span className={`tip-prio tip-prio-${task.priority ?? "normal"}`}>
                      {t(PRIORITIES.find((p) => p.value === (task.priority ?? "normal"))!.key)}
                    </span>
                    {task.is_system && (
                      <span
                        className="badge badge-info tip-kanban-system"
                        title={task.auto_complete ? "Tâche de base, cochée automatiquement selon l'état réel" : "Tâche de base (non supprimable)"}
                      >
                        Système{task.auto_complete ? " · auto" : ""}
                      </span>
                    )}
                    {(task.due_date || task.assignee_name) && (
                      <div className="tip-kanban-meta">
                        {task.due_date && (
                          <span className={isLate(task) ? "is-late" : ""}>
                            <i className="far fa-calendar-alt mr-1" />
                            {new Date(`${task.due_date}T00:00:00`).toLocaleDateString("fr-FR")}
                          </span>
                        )}
                        {task.assignee_name && (
                          <span className="tip-kanban-assignee">
                            <PersonAvatar
                              name={task.assignee_name}
                              url={task.assignee_user_id != null ? userById.get(task.assignee_user_id)?.avatar_url : null}
                              size={20}
                            />
                            {task.assignee_name}
                          </span>
                        )}
                      </div>
                    )}
                    {task.system_key === "registration_link_open" && onOpenRegistration && (
                      <button type="button" className="btn btn-xs btn-outline-primary mt-1" onClick={onOpenRegistration}>
                        <i className="fas fa-link mr-1" />
                        {t("registration.taskShortcut")}
                      </button>
                    )}
                    <div className="tip-kanban-actions">
                      <button type="button" title="Modifier" aria-label="Modifier" onClick={() => openEdit(task)}>
                        <i className="fas fa-pen" />
                      </button>
                      {!task.is_system && (
                        <button type="button" title="Supprimer" aria-label="Supprimer" onClick={() => void remove(task)}>
                          <i className="fas fa-trash" />
                        </button>
                      )}
                    </div>
                  </div>
                ),
              )}
              {adding === col.status ? (
                form(() => void submitAdd(col.status), "Ajouter")
              ) : (
                <button type="button" className="tip-kanban-add" onClick={() => openAdd(col.status)}>
                  <i className="fas fa-plus mr-1" /> Ajouter une tâche
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
