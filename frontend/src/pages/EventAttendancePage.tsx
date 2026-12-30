import BackLink from "../components/common/BackLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import Card from "../components/adminlte/Card";
import SmallBox from "../components/adminlte/SmallBox";
import PageMeta from "../components/common/PageMeta";
import { useAuth } from "../context/AuthContext";
import { getApiToken } from "../lib/apiToken";
import { useTipSWR } from "../lib/swr";
import { ApiError } from "../api/client";
import { fetchEvent } from "../api/events";
import { checkIn, eventDays, fetchAttendance, markAttendance } from "../api/registration";
import { useRoleLabel } from "../features/participants/RoleSelect";
import { useTranslation } from "../i18n/useTranslation";
import { showError, showToast } from "../lib/swal";
import { decodeQrFromImage } from "../lib/qrImage";
import { getPublicBaseUrl, setPublicBaseUrl } from "../lib/publicUrl";

type ScanPerson = { name: string; role: string; institution?: string; code: string; at: Date; day: string };
type Feedback = { kind: "success" | "warning" | "danger"; title: string; text: string; sub?: string; person?: ScanPerson } | null;
type ScanEntry = { at: Date; code: string; kind: "success" | "warning" | "danger"; label: string };

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function getDetectorCtor(): BarcodeDetectorCtor | null {
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return ctor ?? null;
}

/** Les lecteurs peuvent renvoyer une URL ou du texte avec espaces : on garde le code du badge. */
function extractCode(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    const q = url.searchParams.get("code") ?? url.searchParams.get("badge");
    if (q) return q.trim();
    const last = url.pathname.split("/").filter(Boolean).pop();
    if (last) return decodeURIComponent(last).trim();
  } catch {
    /* pas une URL */
  }
  return text;
}

let audioCtx: AudioContext | null = null;
function beep(kind: "success" | "warning" | "danger", enabled: boolean) {
  try {
    navigator.vibrate?.(kind === "success" ? 80 : kind === "warning" ? [60, 40, 60] : [200]);
    if (!enabled) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx ??= new Ctx();
    const tones: Record<typeof kind, number[]> = { success: [880, 1175], warning: [660, 660], danger: [220] };
    let when = audioCtx.currentTime;
    for (const freq of tones[kind]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = kind === "danger" ? "sawtooth" : "sine";
      osc.frequency.value = freq;
      gain.gain.value = 0.15;
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(when);
      osc.stop(when + (kind === "danger" ? 0.35 : 0.12));
      when += kind === "danger" ? 0.35 : 0.14;
    }
  } catch {
    /* audio indisponible */
  }
}

/** `mobile` : version plein écran pour téléphone (caméra d'abord), ouverte via /presence/:id. */
export default function EventAttendancePage({ mobile = false }: { mobile?: boolean }) {
  const { id = "" } = useParams();
  const { t, localeTag } = useTranslation();
  const { getToken } = useAuth();
  const roleLabel = useRoleLabel();

  const { data: event } = useTipSWR(["event", id] as const, (token) => fetchEvent(token, id));
  const days = useMemo(() => eventDays(event?.start_date ?? null, event?.end_date ?? null), [event]);
  const [day, setDay] = useState("");
  useEffect(() => {
    if (day || days.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    setDay(days.includes(today) ? today : days[0]);
  }, [days, day]);

  const { data: attendance, mutate, isLoading } = useTipSWR(
    day ? (["attendance", id, day] as const) : null,
    (token) => fetchAttendance(token, id, day),
  );
  const items = attendance?.items ?? [];
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const visible = needle ? items.filter((r) => `${r.full_name} ${r.institution ?? ""}`.toLowerCase().includes(needle)) : items;
  const presentCount = attendance?.present ?? items.filter((r) => r.present).length;
  const total = attendance?.total ?? items.length;

  const [feedback, setFeedbackState] = useState<Feedback>(null);
  // Les erreurs s'affichent en petite fenêtre (toast) ; seuls les résultats de pointage gardent le grand bandeau.
  const setFeedback = useCallback((f: Feedback) => {
    if (f && f.kind === "danger") {
      void showToast(f.text || f.title, "error");
      setFeedbackState(null);
    } else {
      setFeedbackState(f);
    }
  }, []);
  const [recent, setRecent] = useState<ScanEntry[]>([]);
  const [manualCode, setManualCode] = useState("");
  const [baseUrl, setBaseUrl] = useState(() => getPublicBaseUrl());
  const [scanning, setScanning] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const hasCamera = !!navigator.mediaDevices?.getUserMedia;
  // En HTTP (hors localhost) le navigateur désactive la caméra : on l'explique au lieu de laisser un bouton grisé.
  const insecureContext = !window.isSecureContext;
  useEffect(() => {
    if (insecureContext) void showToast(t("attendance.cameraInsecureTitle"), "warning");
  }, [insecureContext, t]);
  const coarsePointer = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

  const focusReader = useCallback(() => {
    if (!coarsePointer) inputRef.current?.focus();
  }, [coarsePointer]);

  useEffect(() => {
    focusReader();
  }, [focusReader, day]);

  const submitCode = useCallback(
    async (raw: string) => {
      const code = extractCode(raw);
      if (!code || !day) return;
      const now = Date.now();
      if (lastScanRef.current.code === code && now - lastScanRef.current.at < 2500) return;
      lastScanRef.current = { code, at: now };
      const push = (kind: "success" | "warning" | "danger", label: string) =>
        setRecent((prev) => [{ at: new Date(), code, kind, label }, ...prev].slice(0, 15));
      try {
        const token = await getApiToken(getToken);
        const res = await checkIn(token, id, code, day);
        const name = res.participant?.full_name ?? res.full_name ?? code;
        const role = res.participant?.role ? roleLabel(res.participant.role) : "";
        const already = res.already_checked_in || res.already || res.status === "already_checked_in";
        const kind = already ? "warning" : "success";
        setFeedback({
          kind,
          title: already ? t("attendance.scanAlreadyTitle") : t("attendance.scanOkTitle"),
          text: role ? `${name} — ${role}` : name,
          sub: res.participant?.institution ?? undefined,
          person: { name, role, institution: res.participant?.institution ?? undefined, code, at: new Date(), day },
        });
        push(kind, role ? `${name} — ${role}` : name);
        beep(kind, soundOn);
        void mutate();
      } catch (err) {
        const unknown = err instanceof ApiError && err.status === 404;
        const badDay = err instanceof ApiError && err.status === 422;
        setFeedback({
          kind: "danger",
          title: unknown ? t("attendance.scanUnknownTitle") : t("attendance.error"),
          text: unknown ? t("attendance.scanUnknownText") : badDay ? t("attendance.scanDayError") : err instanceof Error ? err.message : "",
          sub: code,
        });
        push("danger", unknown ? t("attendance.scanUnknownTitle") : t("attendance.error"));
        beep("danger", soundOn);
      } finally {
        focusReader();
      }
    },
    [day, focusReader, getToken, id, mutate, roleLabel, soundOn, t],
  );

  const stopScan = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setScanning(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => stopScan, [stopScan]);

  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let timer: number | undefined;
    const canvas = document.createElement("canvas");

    (async () => {
      try {
        setCameraStarting(true);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCameraStarting(false);

        // BarcodeDetector natif si disponible, sinon repli jsQR (pur JS).
        const Ctor = getDetectorCtor();
        let detector: BarcodeDetectorLike | null = null;
        if (Ctor) {
          try {
            detector = new Ctor({ formats: ["qr_code"] });
          } catch {
            detector = null;
          }
        }
        const jsQR = detector ? null : (await import("jsqr")).default;

        const tick = async () => {
          if (cancelled) return;
          try {
            let value: string | undefined;
            if (video.readyState >= 2 && video.videoWidth > 0) {
              if (detector) {
                value = (await detector.detect(video))[0]?.rawValue;
              } else if (jsQR) {
                const scale = Math.min(1, 960 / video.videoWidth);
                canvas.width = Math.round(video.videoWidth * scale);
                canvas.height = Math.round(video.videoHeight * scale);
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  value = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data;
                }
              }
            }
            if (value) await submitCodeRef.current(value);
          } catch {
            /* frame non lisible */
          }
          timer = window.setTimeout(tick, 150);
        };
        void tick();
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        const reason =
          name === "NotFoundError" || name === "DevicesNotFoundError"
            ? t("attendance.cameraNone")
            : name === "NotAllowedError" || name === "SecurityError"
              ? t("attendance.cameraDenied")
              : name === "NotReadableError" || name === "AbortError"
                ? t("attendance.cameraBusy")
                : t("attendance.cameraError");
        setFeedback({ kind: "danger", title: t("attendance.error"), text: reason });
        setScanning(false);
        setCameraStarting(false);
      }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, [scanning, t]);

  useEffect(() => {
    if (mobile && day && hasCamera) setScanning(true);
  }, [mobile, day, hasCamera]);

  const scanImage = useCallback(
    async (file: Blob | null | undefined) => {
      if (!file) return;
      try {
        const value = await decodeQrFromImage(file);
        if (value) await submitCodeRef.current(value);
        else setFeedback({ kind: "danger", title: t("attendance.error"), text: t("attendance.imageNoQr") });
      } catch {
        setFeedback({ kind: "danger", title: t("attendance.error"), text: t("attendance.imageNoQr") });
      }
    },
    [t],
  );

  // Ctrl+V : coller une capture d'écran ou une image du badge.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      if (item) {
        e.preventDefault();
        void scanImage(item.getAsFile());
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [scanImage]);

  const submitCodeRef = useRef(submitCode);
  useEffect(() => {
    submitCodeRef.current = submitCode;
  }, [submitCode]);

  const toggle = async (participantId: string, present: boolean) => {
    try {
      const token = await getApiToken(getToken);
      await markAttendance(token, id, participantId, day, present);
      await mutate();
    } catch (err) {
      await showError(t("attendance.error"), err instanceof Error ? err.message : "");
    }
  };

  const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(localeTag, { weekday: "short", day: "2-digit", month: "short" });

  if (mobile) {
    const kindIcon = (k: string) => (k === "success" ? "fa-check-circle" : k === "warning" ? "fa-exclamation-circle" : "fa-times-circle");
    return (
      <div className="tip-att-m">
        <PageMeta title={t("attendance.pageTitle")} description={t("attendance.pageDesc")} />
        <header className="tip-att-m-head">
          <Link to={`/evenements/${id}/presence`} className="btn btn-sm btn-outline-light">
            <i className="fas fa-times mr-1" />
            {t("attendance.mobileExit")}
          </Link>
          <div className="tip-att-m-title">{event?.title ?? t("attendance.pageTitle")}</div>
          <div className="tip-att-m-count">
            <strong>{presentCount}</strong>
            <span> / {total}</span>
          </div>
        </header>

        <div className="tip-att-m-day">
          <select className="form-control" aria-label={t("attendance.day")} value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>
                {fmtDay(d)}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-outline-light" onClick={() => setSoundOn((v) => !v)} aria-label={t("attendance.sound")}>
            <i className={`fas ${soundOn ? "fa-volume-up" : "fa-volume-mute"}`} />
          </button>
        </div>

        <div className="tip-att-m-cam">
          {scanning ? (
            <>
              <video ref={videoRef} playsInline muted />
              <div className="tip-att-m-frame" aria-hidden />
              {cameraStarting ? <div className="tip-att-m-wait">{t("attendance.cameraStarting")}</div> : null}
            </>
          ) : (
            <button type="button" className="btn btn-tip btn-lg" disabled={!day || !hasCamera} onClick={() => setScanning(true)}>
              <i className="fas fa-camera mr-2" />
              {hasCamera ? t("attendance.cameraRetry") : t("attendance.noScanner")}
            </button>
          )}
        </div>

        <div className="text-center my-2">
          <label className="btn btn-lg btn-outline-light mb-0">
                <i className="fas fa-image mr-1" />
                {t("attendance.scanImage")}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    void scanImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
        </div>

        {feedback ? (
          <div className={`tip-att-m-fb tip-att-m-fb-${feedback.kind}`} role="status">
            <i className={`fas ${kindIcon(feedback.kind)}`} />
            <div>
              <div className="tip-att-m-fb-title">{feedback.title}</div>
              <div className="tip-att-m-fb-text">{feedback.text}</div>
              {feedback.sub ? <div className="small">{feedback.sub}</div> : null}
            </div>
          </div>
        ) : (
          <div className="tip-att-m-fb tip-att-m-fb-idle">{t("attendance.cameraHint")}</div>
        )}

        <details className="tip-att-m-manual">
          <summary>{t("attendance.mobileManual")}</summary>
          <input
            className="form-control form-control-lg mt-2"
            value={manualCode}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t("attendance.readerPlaceholder")}
            onChange={(e) => setManualCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const code = manualCode;
                setManualCode("");
                void submitCode(code);
              }
            }}
          />
        </details>

        <ul className="tip-att-m-recent">
          {recent.slice(0, 6).map((r, i) => (
            <li key={`${r.at.getTime()}-${i}`}>
              <span className={`badge badge-${r.kind}`}>
                <i className={`fas ${r.kind === "success" ? "fa-check" : r.kind === "warning" ? "fa-redo" : "fa-times"}`} />
              </span>
              <span className="text-truncate">{r.label}</span>
              <small>{r.at.toLocaleTimeString(localeTag, { hour: "2-digit", minute: "2-digit" })}</small>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <>
      <PageMeta title={t("attendance.pageTitle")} description={t("attendance.pageDesc")} />
      <AdminBreadcrumb
        pageTitle={t("attendance.pageTitle")}
        crumbs={[
          { label: t("nav.certificates"), to: "/certificats" },
          ...(event ? [{ label: event.title, to: `/certificats?event=${id}` }] : []),
        ]}
      />
      <div className="mb-3">
        <BackLink to={`/certificats?event=${id}`} className="btn btn-default">
          <i className="fas fa-arrow-left mr-1" />
          {t("attendance.backToParticipants")}
        </BackLink>
      </div>

      <div className="row">
        <div className="col-12 col-md-4">
          <SmallBox icon="fas fa-user-check" color="success" label={t("attendance.todayCount")} value={presentCount} />
        </div>
        <div className="col-12 col-md-4">
          <SmallBox icon="fas fa-users" color="info" label={t("attendance.total")} value={total} />
        </div>
        <div className="col-12 col-md-4">
          <SmallBox
            icon="fas fa-percentage"
            color="orange"
            label={t("attendance.rate")}
            value={total > 0 ? `${Math.round((presentCount / total) * 100)} %` : "—"}
          />
        </div>
      </div>

      <div data-tour="att-qr">
      <Card title={t("attendance.mobileOpen")}>
        <div className="d-flex flex-wrap align-items-center" style={{ gap: 16 }}>
          <div style={{ background: "#fff", padding: 8, lineHeight: 0 }}>
            <QRCodeSVG value={`${baseUrl}/presence/${id}`} size={112} marginSize={0} />
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <p className="text-muted small mb-2">{t("attendance.mobileHint")}</p>
            <label className="small text-muted mb-1" htmlFor="att-base-url">
              {t("attendance.mobileUrlLabel")}
            </label>
            <div className="input-group input-group-sm mb-2">
              <input
                id="att-base-url"
                className="form-control"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setPublicBaseUrl(e.target.value);
                }}
              />
              <div className="input-group-append">
                <button
                  type="button"
                  className="btn btn-default"
                  onClick={() => {
                    setPublicBaseUrl("");
                    setBaseUrl(getPublicBaseUrl());
                  }}
                >
                  {t("attendance.mobileUrlReset")}
                </button>
              </div>
            </div>
            <Link to={`/presence/${id}`} className="btn btn-sm btn-default">
              <i className="fas fa-mobile-alt mr-1" />
              {t("attendance.mobileOpen")}
            </Link>
          </div>
        </div>
      </Card>
      </div>

      <div data-tour="att-scan">
      <Card title={t("attendance.scanTitle")}>
        <p className="text-muted small">{t("attendance.scanHowTo")}</p>
        <div className="form-row align-items-end">
          <div className="form-group col-12 col-md-4">
            <label htmlFor="att-day">{t("attendance.day")}</label>
            <select id="att-day" className="form-control form-control-lg" value={day} onChange={(e) => setDay(e.target.value)}>
              {days.map((d) => (
                <option key={d} value={d}>
                  {fmtDay(d)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group col-12 col-md-8 d-flex flex-wrap align-items-center" style={{ gap: 12 }}>
            {hasCamera ? (
              <button
                type="button"
                className={`btn btn-lg ${scanning ? "btn-danger" : "btn-tip"}`}
                onClick={() => (scanning ? stopScan() : setScanning(true))}
                disabled={!day}
              >
                <i className={`fas ${scanning ? "fa-stop" : "fa-camera"} mr-1`} />
                {scanning ? t("attendance.stopScan") : t("attendance.cameraStart")}
              </button>
            ) : (
              <small className={insecureContext ? "text-danger" : "text-muted"}>
                {insecureContext ? t("attendance.cameraInsecureTitle") : t("attendance.noScanner")}
              </small>
            )}
<label className="btn btn-lg btn-outline-secondary mb-0">
              <i className="fas fa-image mr-1" />
                {t("attendance.scanImage")}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    void scanImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            <div className="custom-control custom-switch">
              <input type="checkbox" className="custom-control-input" id="att-sound" checked={soundOn} onChange={(e) => setSoundOn(e.target.checked)} />
              <label className="custom-control-label" htmlFor="att-sound">
                <i className="fas fa-volume-up mr-1" />
                {t("attendance.sound")}
              </label>
            </div>
          </div>
        </div>

        {scanning ? (
          <div className="mb-3 position-relative" style={{ maxWidth: 480 }}>
            <video ref={videoRef} playsInline muted style={{ width: "100%", background: "#000", borderRadius: 8 }} className="d-block" />
            <div
              aria-hidden
              style={{ position: "absolute", inset: "15% 15%", border: "3px solid rgba(149,193,37,.9)", borderRadius: 12, pointerEvents: "none" }}
            />
            <small className="text-muted d-block mt-1">{cameraStarting ? t("attendance.cameraStarting") : t("attendance.cameraHint")}</small>
          </div>
        ) : null}

        <div className="form-group mb-2" style={{ maxWidth: 480 }}>
          <label htmlFor="att-manual">{t("attendance.readerField")}</label>
          <input
            id="att-manual"
            ref={inputRef}
            className="form-control form-control-lg"
            value={manualCode}
            autoFocus={!coarsePointer}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t("attendance.readerPlaceholder")}
            onChange={(e) => setManualCode(e.target.value)}
            onBlur={() => {
              // Un lecteur USB/Bluetooth « tape » dans le champ : on le garde actif.
              window.setTimeout(() => {
                const a = document.activeElement;
                if (!a || a === document.body) focusReader();
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const code = manualCode;
                setManualCode("");
                void submitCode(code);
              }
            }}
          />
        </div>

        {feedback?.person ? (
          <div className={`tip-scan-card mt-3${feedback.kind === "warning" ? " is-warning" : ""}`} role="status">
            <span className="tip-avatar-initials tip-avatar-lg" style={{ background: feedback.kind === "warning" ? "#f39c12" : "#28a745" }}>
              {feedback.person.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="tip-scan-status" style={{ color: feedback.kind === "warning" ? "#d68910" : "#1e8e3e" }}>
                <i className={`fas ${feedback.kind === "warning" ? "fa-exclamation-circle" : "fa-check-circle"} mr-1`} />
                {feedback.kind === "warning" ? t("attendance.cardAlready") : t("attendance.cardPresent")}
              </div>
              <div className="tip-scan-name text-truncate">{feedback.person.name}</div>
              <div className="tip-scan-meta">
                {feedback.person.role ? (
                  <span>
                    <i className="fas fa-user-tag mr-1" />
                    {feedback.person.role}
                  </span>
                ) : null}
                {feedback.person.institution ? (
                  <span>
                    <i className="fas fa-hospital mr-1" />
                    {feedback.person.institution}
                  </span>
                ) : null}
                <span>
                  <i className="fas fa-id-badge mr-1" />
                  <code>{feedback.person.code}</code>
                </span>
                <span>
                  <i className="far fa-calendar mr-1" />
                  {fmtDay(feedback.person.day)}
                </span>
                <span>
                  <i className="far fa-clock mr-1" />
                  {feedback.person.at.toLocaleTimeString(localeTag)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Card>
      </div>

      <div data-tour="att-recent">
      <Card title={t("attendance.recentScans")}>
        {recent.length === 0 ? (
          <p className="text-muted mb-0">{t("attendance.noScansYet")}</p>
        ) : (
          <ul className="list-unstyled mb-0">
            {recent.map((r, i) => (
              <li key={`${r.at.getTime()}-${i}`} className="d-flex align-items-center py-1 border-bottom" style={{ gap: 8 }}>
                <span className={`badge badge-${r.kind}`}>
                  <i className={`fas ${r.kind === "success" ? "fa-check" : r.kind === "warning" ? "fa-redo" : "fa-times"}`} />
                </span>
                <span className="text-muted small">{r.at.toLocaleTimeString(localeTag)}</span>
                <span className="font-weight-bold">{r.label}</span>
                <code className="ml-auto small">{r.code}</code>
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>

      <div data-tour="att-list">
      <Card title={t("attendance.listTitle")} noPadding={items.length > 0}>
        {isLoading && items.length === 0 ? (
          <div className="py-3 text-muted">
            <i className="fas fa-spinner fa-spin mr-2" />
            {t("common.loading")}
          </div>
        ) : items.length === 0 ? (
          <p className="text-muted mb-0">{t("attendance.empty")}</p>
        ) : (
          <div className="table-responsive">
            <div className="p-3 border-bottom">
              <input
                type="search"
                className="form-control"
                style={{ maxWidth: 360 }}
                placeholder={t("attendance.searchName")}
                aria-label={t("attendance.searchName")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <table className="table table-hover mb-0">
              <thead>
                <tr>
                  <th>{t("participants.colName")}</th>
                  <th>{t("registration.role")}</th>
                  <th>{t("registration.institution")}</th>
                  <th>{t("attendance.status")}</th>
                  <th>{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.participant_id}>
                    <td className="font-weight-bold">{r.full_name}</td>
                    <td>{roleLabel(r.role)}</td>
                    <td className="text-muted">{r.institution ?? "—"}</td>
                    <td>
                      <span className={`badge badge-${r.present ? "success" : "secondary"}`}>
                        {r.present ? t("attendance.present") : t("attendance.absent")}
                      </span>
                    </td>
                    <td>
                      <div className="btn-group btn-group-sm">
                        <button type="button" className="btn btn-outline-success" disabled={r.present} onClick={() => void toggle(r.participant_id, true)}>
                          <i className="fas fa-check" />
                        </button>
                        <button type="button" className="btn btn-outline-danger" disabled={!r.present} onClick={() => void toggle(r.participant_id, false)}>
                          <i className="fas fa-times" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </div>
    </>
  );
}
