import { useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import { getApiToken } from "../../lib/apiToken";
import { useTipSWR } from "../../lib/swr";
import { confirmAction, showError } from "../../lib/swal";
import {
  createEventPresentation,
  deleteEventPresentation,
  downloadProgrammeDocx,
  fetchEventPresentations,
  fetchEventSpeakers,
  reorderEventPresentations,
  updateEventPresentation,
  type EventPresentation,
  type EventPresentationInput,
  type EventSpeaker,
} from "../../api/eventPresentations";
import "./EventProgramme.css";

interface Props {
  eventId: string;
  startDate: string | null;
  endDate: string | null;
}

interface Draft {
  title: string;
  start: string;
  end: string;
  speaker: string; // "" | id enseignant | "__free__"
  speakerFree: string;
  room: string;
}

const FREE = "__free__";
const emptyDraft: Draft = { title: "", start: "", end: "", speaker: "", speakerFree: "", room: "" };
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : "");

function eventDays(start: string | null, end: string | null): string[] {
  const first = start ?? end;
  if (!first) return [];
  const last = end && end >= first ? end : first;
  const days: string[] = [];
  const cursor = new Date(`${first}T00:00:00Z`);
  const stop = new Date(`${last}T00:00:00Z`);
  while (cursor <= stop && days.length < 60) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export default function EventProgramme({ eventId, startDate, endDate }: Props) {
  const { getToken } = useAuth();
  const { t, localeTag } = useTranslation();
  const { data, mutate, isLoading } = useTipSWR<EventPresentation[]>(["event-presentations", eventId], (token) =>
    fetchEventPresentations(token, eventId),
  );
  const { data: speakers } = useTipSWR<EventSpeaker[]>(["event-speakers", eventId], (token) =>
    fetchEventSpeakers(token, eventId),
  );
  const items = data ?? [];
  const teachers = speakers ?? [];

  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);

  const days = useMemo(() => {
    const set = new Set([...eventDays(startDate, endDate), ...items.map((p) => p.day)]);
    return [...set].sort();
  }, [startDate, endDate, items]);

  const byDay = (day: string) => items.filter((p) => p.day === day).sort((a, b) => a.position - b.position);
  const dayLabel = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString(localeTag, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const run = async (action: (token: string | null) => Promise<unknown>) => {
    setBusy(true);
    try {
      await action(await getApiToken(getToken));
      await mutate();
    } catch (e) {
      await showError(e instanceof Error ? e.message : t("programme.error"));
      await mutate();
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setAdding(null);
    setEditing(null);
    setDraft(emptyDraft);
  };

  const speakerFields = (): Pick<EventPresentationInput, "speaker_participant_id" | "speaker_name"> => {
    if (draft.speaker === FREE) return { speaker_participant_id: null, speaker_name: draft.speakerFree.trim() || null };
    if (draft.speaker) return { speaker_participant_id: draft.speaker, speaker_name: null };
    return { speaker_participant_id: null, speaker_name: null };
  };

  const timeFields = () => ({ start_time: draft.start || null, end_time: draft.end || null, room: draft.room.trim() || null });

  const submitAdd = async (day: string) => {
    if (!draft.title.trim()) return;
    const body = { day, title: draft.title.trim(), ...timeFields(), ...speakerFields() };
    close();
    await run((token) => createEventPresentation(token, eventId, body));
  };

  const submitEdit = async (id: string) => {
    if (!draft.title.trim()) return;
    const body = { title: draft.title.trim(), ...timeFields(), ...speakerFields() };
    close();
    await run((token) => updateEventPresentation(token, eventId, id, body));
  };

  const openEdit = (p: EventPresentation) => {
    setAdding(null);
    setEditing(p.id);
    const linked = p.speaker_participant_id && teachers.some((x) => x.id === p.speaker_participant_id);
    setDraft({
      title: p.title,
      start: hhmm(p.start_time),
      end: hhmm(p.end_time),
      speaker: linked ? (p.speaker_participant_id as string) : p.speaker_name ? FREE : "",
      speakerFree: linked ? "" : (p.speaker_name ?? ""),
      room: p.room ?? "",
    });
  };

  const remove = async (p: EventPresentation) => {
    const ok = await confirmAction({ title: t("programme.removeConfirm"), text: p.title, confirmText: t("programme.remove") });
    if (ok) await run((token) => deleteEventPresentation(token, eventId, p.id));
  };

  const reorder = async (day: string, ids: string[]) => {
    const pos = new Map(ids.map((id, i) => [id, i]));
    void mutate(
      items.map((p) => (pos.has(p.id) ? { ...p, position: pos.get(p.id) as number } : p)),
      { revalidate: false },
    );
    await run((token) => reorderEventPresentations(token, eventId, day, ids));
  };

  const move = (day: string, id: string, delta: number) => {
    const ids = byDay(day).map((p) => p.id);
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    void reorder(day, ids);
  };

  const onDrop = (day: string, targetId: string | null) => {
    const id = dragId;
    setDragId(null);
    setOverId(null);
    const dragged = items.find((p) => p.id === id);
    if (!id || !dragged || dragged.day !== day || id === targetId) return;
    const ids = byDay(day).map((p) => p.id).filter((x) => x !== id);
    const at = targetId ? ids.indexOf(targetId) : ids.length;
    ids.splice(at < 0 ? ids.length : at, 0, id);
    void reorder(day, ids);
  };

  const form = (onSubmit: () => void) => (
    <form
      className="tip-prog-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="form-row">
        <div className="col-md-12">
          <input
            autoFocus
            className="form-control form-control-sm"
            placeholder={t("programme.titleLabel")}
            aria-label={t("programme.titleLabel")}
            maxLength={255}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </div>
        <div className="col-6 col-md-2">
          <input
            type="time"
            className="form-control form-control-sm"
            aria-label={t("programme.start")}
            title={t("programme.start")}
            value={draft.start}
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
        </div>
        <div className="col-6 col-md-2">
          <input
            type="time"
            className="form-control form-control-sm"
            aria-label={t("programme.end")}
            title={t("programme.end")}
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </div>
        <div className="col-md-4">
          <select
            className="form-control form-control-sm"
            aria-label={t("programme.speaker")}
            value={draft.speaker}
            onChange={(e) => setDraft({ ...draft, speaker: e.target.value })}
          >
            <option value="">{t("programme.noSpeaker")}</option>
            {teachers.length > 0 && (
              <optgroup label={t("programme.teachersGroup")}>
                {teachers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={FREE}>{t("programme.otherSpeaker")}</option>
          </select>
        </div>
        <div className="col-md-4">
          {draft.speaker === FREE ? (
            <input
              className="form-control form-control-sm"
              placeholder={t("programme.speakerFree")}
              maxLength={160}
              value={draft.speakerFree}
              onChange={(e) => setDraft({ ...draft, speakerFree: e.target.value })}
            />
          ) : (
            <input
              className="form-control form-control-sm"
              placeholder={t("programme.room")}
              maxLength={120}
              value={draft.room}
              onChange={(e) => setDraft({ ...draft, room: e.target.value })}
            />
          )}
        </div>
        {draft.speaker === FREE && (
          <div className="col-md-4">
            <input
              className="form-control form-control-sm"
              placeholder={t("programme.room")}
              maxLength={120}
              value={draft.room}
              onChange={(e) => setDraft({ ...draft, room: e.target.value })}
            />
          </div>
        )}
      </div>
      <div className="d-flex" style={{ gap: ".4rem" }}>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !draft.title.trim()}>
          {t("programme.save")}
        </button>
        <button type="button" className="btn btn-sm btn-default" onClick={close}>
          {t("programme.cancel")}
        </button>
      </div>
    </form>
  );

  if (isLoading && !data) return <p className="text-muted">…</p>;

  return (
    <>
      <div className="d-flex justify-content-between align-items-start flex-wrap mb-3" style={{ gap: ".75rem" }}>
        <p className="text-muted mb-0" style={{ maxWidth: 640 }}>
          {t("programme.intro")}
        </p>
        <button
          type="button"
          className="btn btn-default"
          onClick={() =>
            void run(async (token) => {
              await downloadProgrammeDocx(token, eventId);
            })
          }
          disabled={busy}
        >
          <i className="fas fa-file-word mr-1" />
          {t("programme.download")}
        </button>
      </div>
      {teachers.length === 0 && <p className="text-muted small">{t("programme.noTeachers")}</p>}
      {days.length === 0 && <p className="text-muted">{t("programme.noDates")}</p>}
      {days.map((day) => {
        const list = byDay(day);
        return (
          <div className="tip-prog-day" key={day}>
            <div className="tip-prog-day-head">
              <span style={{ textTransform: "capitalize" }}>{dayLabel(day)}</span>
              <span className="tip-prog-count">
                {list.length} {t("programme.count")}
              </span>
            </div>
            {list.length === 0 && adding !== day && <p className="text-muted small mb-2">{t("programme.empty")}</p>}
            {list.map((p, index) =>
              editing === p.id ? (
                <div key={p.id}>{form(() => void submitEdit(p.id))}</div>
              ) : (
                <div
                  key={p.id}
                  className={`tip-prog-item ${dragId === p.id ? "is-dragging" : ""} ${overId === p.id ? "is-over" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", p.id);
                    setDragId(p.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverId(p.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    onDrop(day, p.id);
                  }}
                >
                  <span className="tip-prog-rank">{index + 1}</span>
                  <span className="tip-prog-time">
                    {p.start_time ? `${hhmm(p.start_time)}${p.end_time ? ` – ${hhmm(p.end_time)}` : ""}` : "—"}
                  </span>
                  <div className="tip-prog-main">
                    <div className="tip-prog-title">{p.title}</div>
                    {(p.speaker_name || p.room) && (
                      <div className="tip-prog-meta">
                        {p.speaker_name && (
                          <span>
                            <i className="far fa-user mr-1" />
                            {p.speaker_name}
                          </span>
                        )}
                        {p.room && (
                          <span>
                            <i className="fas fa-door-open mr-1" />
                            {p.room}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="tip-prog-actions">
                    <button type="button" title={t("programme.moveUp")} aria-label={t("programme.moveUp")} disabled={busy || index === 0} onClick={() => move(day, p.id, -1)}>
                      <i className="fas fa-arrow-up" />
                    </button>
                    <button type="button" title={t("programme.moveDown")} aria-label={t("programme.moveDown")} disabled={busy || index === list.length - 1} onClick={() => move(day, p.id, 1)}>
                      <i className="fas fa-arrow-down" />
                    </button>
                    <button type="button" title={t("programme.edit")} aria-label={t("programme.edit")} onClick={() => openEdit(p)}>
                      <i className="fas fa-pen" />
                    </button>
                    <button type="button" title={t("programme.remove")} aria-label={t("programme.remove")} onClick={() => void remove(p)}>
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                </div>
              ),
            )}
            {adding === day ? (
              form(() => void submitAdd(day))
            ) : (
              <button
                type="button"
                className="tip-prog-add"
                onClick={() => {
                  setAdding(day);
                  setEditing(null);
                  setDraft(emptyDraft);
                }}
              >
                + {t("programme.add")}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
