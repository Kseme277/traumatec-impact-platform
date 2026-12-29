import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { apiFetch } from "../../api/client";
import PageMeta from "../../components/common/PageMeta";
import PublicLayout from "../../layout/PublicLayout";
import { useTranslation } from "../../i18n/useTranslation";

interface Verification {
  valid: boolean;
  revoked: boolean;
  full_name?: string | null;
  role?: string | null;
  event_title?: string | null;
  city?: string | null;
  country?: string | null;
  start_date?: string | null;
  end_date?: string | null;
}
interface SearchItem {
  full_name: string;
  event_title: string;
  date?: string | null;
  masked_code: string;
  status: "valid" | "revoked";
}
interface PublicStats {
  certificates: number;
  events: number;
  countries: number;
}

const CODE_RE = /^[A-Za-z0-9]{8,16}$/;

/** Extrait un code d'un QR : URL /verify/<code> ou code brut. */
function codeFromQr(raw: string): string | null {
  const v = raw.trim();
  const m = v.match(/\/verify\/([A-Za-z0-9]{8,16})(?:[/?#]|$)/);
  if (m) return m[1].toUpperCase();
  return CODE_RE.test(v) ? v.toUpperCase() : null;
}

const fmtDate = (d: string | null | undefined, locale: string) =>
  d ? new Date(d).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB") : "";

function IllusSearch() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect x="10" y="8" width="34" height="46" rx="4" fill="#8fb3c4" opacity=".35" stroke="#487a91" strokeWidth="2" />
      <path d="M17 20h20M17 28h20M17 36h12" stroke="#2f5566" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="42" cy="42" r="10" fill="#fff" stroke="#2f5566" strokeWidth="3" />
      <path d="M49 49l8 8" stroke="#2f5566" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
function IllusQr() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g fill="none" stroke="#2f5566" strokeWidth="3">
        <rect x="8" y="8" width="18" height="18" rx="2" />
        <rect x="38" y="8" width="18" height="18" rx="2" />
        <rect x="8" y="38" width="18" height="18" rx="2" />
      </g>
      <g fill="#487a91">
        <rect x="14" y="14" width="6" height="6" />
        <rect x="44" y="14" width="6" height="6" />
        <rect x="14" y="44" width="6" height="6" />
        <rect x="38" y="38" width="7" height="7" />
        <rect x="49" y="38" width="7" height="7" />
        <rect x="38" y="49" width="7" height="7" />
        <rect x="49" y="49" width="7" height="7" fill="#8fb3c4" />
      </g>
    </svg>
  );
}
function IllusPerson() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="26" cy="22" r="10" fill="#8fb3c4" stroke="#487a91" strokeWidth="2" />
      <path d="M8 54c2-12 10-18 18-18s16 6 18 18z" fill="#8fb3c4" opacity=".6" stroke="#487a91" strokeWidth="2" />
      <circle cx="46" cy="42" r="8" fill="#fff" stroke="#2f5566" strokeWidth="3" />
      <path d="M52 48l6 6" stroke="#2f5566" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
function IllusCertificate() {
  return (
    <svg viewBox="0 0 360 280" role="img" aria-label="Certificat">
      <rect x="20" y="30" width="320" height="220" rx="14" fill="#fff" stroke="#487a91" strokeWidth="3" />
      <rect x="36" y="46" width="288" height="188" rx="8" fill="none" stroke="#8fb3c4" strokeWidth="2" strokeDasharray="6 5" />
      <rect x="110" y="70" width="140" height="12" rx="6" fill="#2f5566" />
      <rect x="80" y="100" width="200" height="8" rx="4" fill="#8fb3c4" />
      <rect x="95" y="120" width="170" height="8" rx="4" fill="#8fb3c4" />
      <g fill="#2f5566">
        <rect x="56" y="160" width="14" height="14" /><rect x="74" y="160" width="7" height="7" /><rect x="84" y="170" width="14" height="14" />
        <rect x="56" y="180" width="7" height="7" /><rect x="70" y="176" width="7" height="7" />
      </g>
      <rect x="52" y="156" width="50" height="50" fill="none" stroke="#2f5566" strokeWidth="3" rx="3" />
      <circle cx="270" cy="190" r="30" fill="#487a91" />
      <path d="M255 190l11 11 20-22" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Portail public de vérification de certificats (aucune connexion requise). */
export default function VerifyCertificate() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const { t, locale } = useTranslation();
  const [typed, setTyped] = useState(code);
  const [result, setResult] = useState<Verification | null>(null);
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [hits, setHits] = useState<SearchItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [hint, setHint] = useState("");
  const [picked, setPicked] = useState<SearchItem | null>(null);
  const [fullCode, setFullCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    apiFetch<PublicStats>("/v1/certificates/public-stats", null).then(setStats).catch(() => undefined);
  }, []);

  useEffect(() => {
    setTyped(code);
    if (!code) {
      setResult(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setResult(null);
    setFailed(false);
    setHits(null);
    apiFetch<Verification>(`/v1/certificates/verify/${encodeURIComponent(code)}`, null)
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        document.getElementById("verify")?.scrollIntoView({ behavior: "smooth", block: "start" });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [code]);

  const stopScan = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);
  useEffect(() => stopScan, [stopScan]);

  const startScan = async () => {
    setScanMsg("");
    const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setScanMsg(t("verifyPortal.scanUnsupported"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      const detector = new Detector({ formats: ["qr_code"] });
      const loop = async () => {
        const video = videoRef.current;
        if (!streamRef.current) return;
        if (video && video.readyState >= 2) {
          try {
            const found = await detector.detect(video);
            const c = found.map((f) => codeFromQr(f.rawValue)).find(Boolean);
            if (c) {
              stopScan();
              navigate(`/verify/${c}`);
              return;
            }
          } catch {
            /* image non prête */
          }
        }
        window.setTimeout(loop, 300);
      };
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
        void loop();
      }, 50);
    } catch {
      setScanMsg(t("verifyPortal.scanDenied"));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = typed.trim();
    setHint("");
    setPicked(null);
    if (CODE_RE.test(q)) {
      navigate(`/verify/${q.toUpperCase()}`);
      return;
    }
    if (q.length < 3) {
      setHint(t("verifyPortal.tooShort"));
      return;
    }
    setSearching(true);
    try {
      const data = await apiFetch<{ results: SearchItem[] }>(`/v1/certificates/search?q=${encodeURIComponent(q)}`, null);
      setHits(data.results);
      if (code) navigate("/verify");
    } catch (err) {
      setHint(String((err as Error)?.message).includes("429") ? t("verifyPortal.tooMany") : t("verifyPortal.unavailable"));
    } finally {
      setSearching(false);
    }
  };

  const roleLabel = result?.role === "enseignant" ? t("verifyPortal.teacher") : t("verifyPortal.participant");
  const where = [result?.city, result?.country].filter(Boolean).join(", ");
  const dates = [fmtDate(result?.start_date, locale), fmtDate(result?.end_date, locale)]
    .filter(Boolean)
    .filter((d, i, a) => a.indexOf(d) === i)
    .join(" – ");
  const focusSearch = () => document.getElementById("verify")?.scrollIntoView({ behavior: "smooth" });
  const n = (v?: number) => (v === undefined ? "—" : v.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB"));

  return (
    <>
      <PageMeta title={`${t("publicLayout.verifyTitle")} | Processing Support Platform`} description={t("publicLayout.verifyMeta")} />
      <PublicLayout portal>
        <section className="tip-portal-hero" id="verify">
          <div className="tip-portal-wrap">
            <h1 className="tip-portal-title">
              {t("verifyPortal.titleA")} <span>{t("verifyPortal.titleB")}</span>
            </h1>
            <p className="tip-portal-sub">{t("verifyPortal.subtitle")}</p>
            <form className="tip-portal-search" onSubmit={submit} role="search">
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={t("verifyPortal.placeholder")}
                aria-label={t("verifyPortal.placeholder")}
                maxLength={100}
              />
              <button type="submit" disabled={searching}>
                <i className="fas fa-search mr-2" />
                {searching ? t("verifyPortal.searching") : t("verifyPortal.search")}
              </button>
            </form>
            <button type="button" className="tip-portal-scanbtn" onClick={scanning ? stopScan : startScan}>
              <i className="fas fa-qrcode mr-2" />
              {scanning ? t("verifyPortal.scanStop") : t("verifyPortal.scan")}
            </button>
            {scanning ? (
              <div className="tip-portal-scanbox">
                <video ref={videoRef} muted playsInline />
                <p className="small text-muted mt-2 mb-0">{t("verifyPortal.scanning")}</p>
              </div>
            ) : null}
            {scanMsg ? <p className="small text-muted mt-2 mb-0">{scanMsg}</p> : null}
            {hint ? <p className="small text-danger mt-3 mb-0">{hint}</p> : null}

            {code ? (
              !result && !failed ? (
                <div className="text-center py-4">
                  <span className="spinner-border text-secondary" />
                </div>
              ) : failed ? (
                <div className="tip-portal-result ko" role="status">{t("verifyPortal.unavailable")}</div>
              ) : result?.valid ? (
                <div className="tip-portal-result ok" role="status">
                  <h2 className="h5 text-success mb-0" style={{ textAlign: "left" }}>
                    <i className="fas fa-check-circle mr-2" />
                    {t("verifyPortal.valid")}
                  </h2>
                  <dl>
                    <dt>{t("verifyPortal.holder")}</dt><dd>{result.full_name}</dd>
                    <dt>{t("verifyPortal.role")}</dt><dd>{roleLabel}</dd>
                    <dt>{t("verifyPortal.event")}</dt><dd>{result.event_title}</dd>
                    <dt>{t("verifyPortal.place")}</dt><dd>{where || "—"}</dd>
                    <dt>{t("verifyPortal.dates")}</dt><dd>{dates || "—"}</dd>
                    <dt>{t("verifyPortal.code")}</dt><dd className="text-monospace">{code.toUpperCase()}</dd>
                  </dl>
                </div>
              ) : (
                <div className="tip-portal-result ko" role="status">
                  <h2 className="h5 text-danger mb-1" style={{ textAlign: "left" }}>
                    <i className="fas fa-times-circle mr-2" />
                    {result?.revoked ? t("verifyPortal.revoked") : t("verifyPortal.notFound")}
                  </h2>
                  <p className="text-muted mb-0">{result?.revoked ? t("verifyPortal.revokedText") : t("verifyPortal.notFoundText")}</p>
                  <p className="text-muted small mb-0 mt-2 text-monospace">{code.toUpperCase()}</p>
                </div>
              )
            ) : null}

            {hits ? (
              <div className="tip-portal-result" aria-live="polite">
                <strong>{t("verifyPortal.results")}</strong>
                {hits.length === 0 ? (
                  <p className="text-muted mb-0 mt-2">{t("verifyPortal.noResults")}</p>
                ) : (
                  <ul className="tip-portal-list">
                    {hits.map((h) => (
                      <li key={h.masked_code + h.full_name}>
                        <button type="button" onClick={() => { setPicked(h); setFullCode(""); }}>
                          <strong>{h.full_name}</strong>
                          {h.status === "revoked" ? <span className="badge badge-danger ml-2">{t("verifyPortal.revoked")}</span> : null}
                          <br />
                          <span className="text-muted small">
                            {h.event_title}{h.date ? ` · ${fmtDate(h.date, locale)}` : ""} · <span className="text-monospace">{h.masked_code}</span>
                          </span>
                        </button>
                        {picked === h ? (
                          <form
                            className="mt-2 d-flex"
                            style={{ gap: ".5rem" }}
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (CODE_RE.test(fullCode.trim())) navigate(`/verify/${fullCode.trim().toUpperCase()}`);
                            }}
                          >
                            <input
                              className="form-control form-control-sm text-monospace"
                              autoFocus
                              value={fullCode}
                              maxLength={16}
                              placeholder={t("verifyPortal.enterCodeHint")}
                              aria-label={t("verifyPortal.enterCode")}
                              onChange={(e) => setFullCode(e.target.value)}
                            />
                            <button type="submit" className="btn btn-sm btn-tip">{t("verifyPortal.show")}</button>
                          </form>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            <div className="tip-portal-stats">
              <div className="tip-portal-stat"><strong>{n(stats?.certificates)}</strong><span>{t("verifyPortal.statCerts")}</span></div>
              <div className="tip-portal-stat"><strong>{n(stats?.events)}</strong><span>{t("verifyPortal.statEvents")}</span></div>
              <div className="tip-portal-stat"><strong>{n(stats?.countries)}</strong><span>{t("verifyPortal.statCountries")}</span></div>
            </div>
          </div>
        </section>

        <section className="tip-portal-section">
          <div className="tip-portal-wrap">
            <h2>{t("verifyPortal.help")}</h2>
            <div className="tip-portal-cards">
              <div className="tip-portal-card" onClick={focusSearch}>
                <IllusSearch /><h3>{t("verifyPortal.c1t")}</h3><p>{t("verifyPortal.c1d")}</p>
              </div>
              <div className="tip-portal-card" onClick={() => { focusSearch(); void startScan(); }}>
                <IllusQr /><h3>{t("verifyPortal.c2t")}</h3><p>{t("verifyPortal.c2d")}</p>
              </div>
              <div className="tip-portal-card" onClick={focusSearch}>
                <IllusPerson /><h3>{t("verifyPortal.c3t")}</h3><p>{t("verifyPortal.c3d")}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="tip-portal-section alt" id="how">
          <div className="tip-portal-wrap tip-portal-two">
            <IllusCertificate />
            <div>
              <h2 style={{ textAlign: "left", marginBottom: ".75rem" }}>{t("verifyPortal.howTitle")}</h2>
              <p className="text-muted mb-0">{t("verifyPortal.howText")}</p>
              <ul className="tip-portal-checks">
                {(["k1", "k2", "k3"] as const).map((k) => (
                  <li key={k}><i className="fas fa-check-circle" />{t(`verifyPortal.${k}`)}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="tip-portal-section tip-portal-contact" id="contact">
          <div className="tip-portal-wrap">
            <h2>{t("verifyPortal.contactTitle")}</h2>
            <p>{t("verifyPortal.contactText")}</p>
          </div>
        </section>
      </PublicLayout>
    </>
  );
}
