import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import AdminBreadcrumb from "../components/common/AdminBreadcrumb";
import PageMeta from "../components/common/PageMeta";
import { DOC_MODULES, ROLE_LABELS, type DocBlock, type DocSection } from "../config/docsContent";
import { OVERVIEW_TOUR_ID, TOURS, type LocalizedText } from "../config/tutorialSteps";
import { useTipAuth } from "../context/TipAuthContext";
import { useTutorial } from "../context/TutorialContext";
import { useTranslation } from "../i18n/useTranslation";

const UI = {
  title: { fr: "Documentation", en: "Documentation" },
  subtitle: { fr: "Guide complet de la plateforme, module par module, avec des visites guidées interactives.", en: "Complete guide to the platform, module by module, with interactive guided tours." },
  search: { fr: "Rechercher dans la documentation…", en: "Search the documentation…" },
  tourAll: { fr: "Visite guidée de la plateforme", en: "Platform guided tour" },
  tour: { fr: "Visite guidée", en: "Guided tour" },
  open: { fr: "Ouvrir le module", en: "Open the module" },
  modules: { fr: "Modules", en: "Modules" },
  onThisPage: { fr: "Sur cette page", en: "On this page" },
  noResult: { fr: "Aucun résultat pour cette recherche.", en: "No result for this search." },
  tours: { fr: "Visites guidées interactives", en: "Interactive guided tours" },
  toursHint: { fr: "Un parcours pas à pas qui met en lumière les vrais boutons de l'application.", en: "A step-by-step walkthrough that highlights the real buttons of the application." },
  steps: { fr: "étapes", en: "steps" },
  start: { fr: "Lancer", en: "Start" },
  forRoles: { fr: "Concerne", en: "For" },
  everyone: { fr: "Tous les rôles", en: "All roles" },
  sections: { fr: "sections", en: "sections" },
  home: { fr: "Accueil de la documentation", en: "Documentation home" },
} satisfies Record<string, LocalizedText>;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function blockText(b: DocBlock, lang: "fr" | "en"): string {
  switch (b.type) {
    case "p":
    case "tip":
    case "warn":
    case "info":
      return b.text[lang];
    case "steps":
    case "list":
      return b.items.map((i) => i[lang]).join(" ");
    case "table":
      return [...b.head, ...b.rows.flat()].map((c) => c[lang]).join(" ");
  }
}

function sectionText(s: DocSection, lang: "fr" | "en"): string {
  return `${s.title[lang]} ${s.blocks.map((b) => blockText(b, lang)).join(" ")}`;
}

function Block({ block, lang }: { block: DocBlock; lang: "fr" | "en" }) {
  switch (block.type) {
    case "p":
      return <p className="tip-doc-p">{block.text[lang]}</p>;
    case "steps":
      return (
        <ol className="tip-doc-steps">
          {block.items.map((item, i) => (
            <li key={i}>
              <span className="tip-doc-step-n">{i + 1}</span>
              <span>{item[lang]}</span>
            </li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="tip-doc-list">
          {block.items.map((item, i) => (
            <li key={i}>{item[lang]}</li>
          ))}
        </ul>
      );
    case "tip":
    case "warn":
    case "info": {
      const meta = { tip: ["success", "fa-lightbulb"], warn: ["warning", "fa-exclamation-triangle"], info: ["info", "fa-info-circle"] }[block.type];
      return (
        <div className={`callout callout-${meta[0]} tip-doc-callout`}>
          <i className={`fas ${meta[1]} mr-2`} />
          {block.text[lang]}
        </div>
      );
    }
    case "table":
      return (
        <div className="table-responsive">
          <table className="table table-sm table-bordered tip-doc-table">
            <thead>
              <tr>
                {block.head.map((h, i) => (
                  <th key={i}>{h[lang]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell[lang]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export default function DocumentationPage() {
  const { locale } = useTranslation();
  const lang: "fr" | "en" = locale === "en" ? "en" : "fr";
  const { moduleId } = useParams();
  const navigate = useNavigate();
  const { hasRole, isAdmin } = useTipAuth();
  const { startTutorial } = useTutorial();
  const [query, setQuery] = useState("");
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const visibleModules = useMemo(
    () => DOC_MODULES.filter((m) => m.roles.length === 0 || isAdmin || m.roles.some((r) => hasRole(r))),
    [hasRole, isAdmin],
  );

  const needle = norm(query.trim());
  const matches = useMemo(() => {
    if (!needle) return null;
    const out = new Map<string, Set<string>>();
    for (const m of visibleModules) {
      const secs = new Set(m.sections.filter((s) => norm(sectionText(s, lang)).includes(needle)).map((s) => s.id));
      if (secs.size > 0 || norm(`${m.title[lang]} ${m.summary[lang]}`).includes(needle)) out.set(m.id, secs);
    }
    return out;
  }, [needle, visibleModules, lang]);

  const current = visibleModules.find((m) => m.id === moduleId) ?? null;
  const shownSections = current ? (matches?.get(current.id)?.size ? current.sections.filter((s) => matches.get(current.id)?.has(s.id)) : current.sections) : [];

  // Remonte en haut à chaque changement de module, ou va à la section demandée (#section).
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash) {
      window.setTimeout(() => document.getElementById(`doc-${hash}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } else {
      document.querySelector(".content-wrapper")?.scrollTo?.({ top: 0 });
      window.scrollTo({ top: 0 });
    }
  }, [moduleId]);

  // Section visible : met en surbrillance l'entrée correspondante de « Sur cette page ».
  useEffect(() => {
    if (!current) return;
    const els = shownSections.map((s) => document.getElementById(`doc-${s.id}`)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.id.replace("doc-", ""));
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [current, shownSections]);

  const goSection = (id: string) => {
    document.getElementById(`doc-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveSection(id);
  };

  return (
    <>
      <PageMeta title={UI.title[lang]} description={UI.subtitle[lang]} />
      <AdminBreadcrumb pageTitle={current ? current.title[lang] : UI.title[lang]} />

      <div className="tip-doc-head">
        <div>
          <h1 className="tip-doc-h1">{UI.title[lang]}</h1>
          <p className="text-muted mb-0">{UI.subtitle[lang]}</p>
        </div>
        <div className="tip-doc-search">
          <i className="fas fa-search" />
          <input className="form-control" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={UI.search[lang]} aria-label={UI.search[lang]} />
        </div>
        <button type="button" className="btn btn-tip" onClick={() => startTutorial(OVERVIEW_TOUR_ID)}>
          <i className="fas fa-play-circle mr-2" />
          {UI.tourAll[lang]}
        </button>
      </div>

      <div className="row">
        <aside className="col-lg-3 mb-3">
          <div className="tip-doc-nav">
            <Link to="/documentation" className={`tip-doc-nav-item${!current ? " active" : ""}`}>
              <i className="fas fa-home" />
              <span>{UI.home[lang]}</span>
            </Link>
            <div className="tip-doc-nav-title">{UI.modules[lang]}</div>
            {visibleModules.map((m) => {
              const hit = matches?.has(m.id);
              const dim = matches && !hit;
              return (
                <Link key={m.id} to={`/documentation/${m.id}`} className={`tip-doc-nav-item${current?.id === m.id ? " active" : ""}${dim ? " dim" : ""}`}>
                  <i className={m.icon} />
                  <span>{m.title[lang]}</span>
                  {hit ? <span className="badge badge-warning ml-auto">{matches?.get(m.id)?.size || "•"}</span> : null}
                </Link>
              );
            })}
          </div>
        </aside>

        <div className="col-lg-9" ref={contentRef}>
          {!current ? (
            <div className="tip-doc-fade">
              {matches && matches.size === 0 ? <p className="text-muted">{UI.noResult[lang]}</p> : null}
              <div className="row">
                {visibleModules
                  .filter((m) => !matches || matches.has(m.id))
                  .map((m) => (
                    <div className="col-md-6 col-xl-4 mb-3" key={m.id}>
                      <Link to={`/documentation/${m.id}`} className="tip-doc-card">
                        <span className="tip-doc-card-icon">
                          <i className={m.icon} />
                        </span>
                        <strong>{m.title[lang]}</strong>
                        <span className="text-muted small">{m.summary[lang]}</span>
                        <span className="tip-doc-card-foot">
                          {m.sections.length} {UI.sections[lang]}
                          {m.tour ? <i className="fas fa-play-circle ml-2" title={UI.tour[lang]} /> : null}
                        </span>
                      </Link>
                    </div>
                  ))}
              </div>

              <h2 className="tip-doc-h2 mt-4">{UI.tours[lang]}</h2>
              <p className="text-muted">{UI.toursHint[lang]}</p>
              <div className="row">
                {[{ id: OVERVIEW_TOUR_ID, icon: "fas fa-compass", title: { fr: "Découverte de la plateforme", en: "Platform discovery" }, summary: { fr: "Le menu, la recherche, le thème, la langue, l'assistant.", en: "The menu, search, theme, language, assistant." }, n: 0 }, ...TOURS.map((t) => ({ id: t.id, icon: t.icon, title: t.title, summary: t.summary, n: t.steps.length }))].map((t) => (
                  <div className="col-md-6 mb-3" key={t.id}>
                    <div className="tip-doc-tour">
                      <span className="tip-doc-card-icon">
                        <i className={t.icon} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{t.title[lang]}</strong>
                        <div className="text-muted small">{t.summary[lang]}</div>
                        {t.n ? (
                          <div className="small text-muted">
                            {t.n} {UI.steps[lang]}
                          </div>
                        ) : null}
                      </div>
                      <button type="button" className="btn btn-sm btn-tip" onClick={() => startTutorial(t.id)}>
                        <i className="fas fa-play mr-1" />
                        {UI.start[lang]}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="tip-doc-fade" key={current.id}>
              <div className="tip-doc-hero">
                <span className="tip-doc-card-icon lg">
                  <i className={current.icon} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2 className="tip-doc-h2 mb-1">{current.title[lang]}</h2>
                  <p className="mb-2">{current.summary[lang]}</p>
                  <div className="small text-muted">
                    {UI.forRoles[lang]} :{" "}
                    {current.roles.length === 0 ? UI.everyone[lang] : current.roles.map((r) => ROLE_LABELS[r][lang]).join(", ")}
                  </div>
                </div>
                <div className="d-flex flex-column" style={{ gap: ".5rem" }}>
                  {current.tour ? (
                    <button type="button" className="btn btn-tip" onClick={() => startTutorial(current.tour)}>
                      <i className="fas fa-play-circle mr-2" />
                      {UI.tour[lang]}
                    </button>
                  ) : null}
                  {current.route ? (
                    <button type="button" className="btn btn-default" onClick={() => navigate(current.route as string)}>
                      <i className="fas fa-external-link-alt mr-2" />
                      {UI.open[lang]}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="tip-doc-toc">
                <span className="text-muted small mr-2">{UI.onThisPage[lang]}</span>
                {shownSections.map((s) => (
                  <button key={s.id} type="button" className={`tip-doc-chip${activeSection === s.id ? " active" : ""}`} onClick={() => goSection(s.id)}>
                    {s.title[lang]}
                  </button>
                ))}
              </div>

              {shownSections.map((s) => (
                <section key={s.id} id={`doc-${s.id}`} className="tip-doc-section">
                  <h3 className="tip-doc-h3">{s.title[lang]}</h3>
                  {s.blocks.map((b, i) => (
                    <Block key={i} block={b} lang={lang} />
                  ))}
                </section>
              ))}

              {(() => {
                const idx = visibleModules.findIndex((m) => m.id === current.id);
                const prev = visibleModules[idx - 1];
                const next = visibleModules[idx + 1];
                return (
                  <div className="tip-doc-pager">
                    {prev ? (
                      <Link to={`/documentation/${prev.id}`}>
                        <i className="fas fa-arrow-left mr-2" />
                        {prev.title[lang]}
                      </Link>
                    ) : (
                      <span />
                    )}
                    {next ? (
                      <Link to={`/documentation/${next.id}`}>
                        {next.title[lang]}
                        <i className="fas fa-arrow-right ml-2" />
                      </Link>
                    ) : null}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
