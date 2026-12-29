import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { fetchTemplateVariablesGuide } from "../../api/catalog";
import { getApiToken } from "../../lib/apiToken";
import { useTranslation } from "../../i18n/useTranslation";

export interface TemplateVariableGuideRow {
  key: string;
  placeholders: string[];
  event_field: string;
  example: string;
  label: string;
  description: string;
  primary_placeholder: string;
  category: string;
}

export interface TemplateVariablesGuide {
  locale: string;
  variables: TemplateVariableGuideRow[];
  keep_samples: { sample: string; label: string; description: string }[];
  categories: { id: string; label: string }[];
  mechanisms: { id: string; title: string; description: string }[];
}

export default function TemplateVariablesGuide() {
  const { t, locale } = useTranslation();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [guide, setGuide] = useState<TemplateVariablesGuide | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getApiToken(getToken);
        const data = await fetchTemplateVariablesGuide(token, locale.startsWith("en") ? "en" : "fr");
        if (!cancelled) setGuide(data);
      } catch {
        if (!cancelled) setError(t("documents.variablesGuideLoadError"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, locale, t]);

  const categoryOrder = useMemo(
    () => guide?.categories.map((c) => c.id) ?? [],
    [guide],
  );

  const categoryLabel = (id: string) =>
    guide?.categories.find((c) => c.id === id)?.label ?? id;

  const grouped = useMemo(() => {
    if (!guide) return [];
    const byCat = new Map<string, TemplateVariableGuideRow[]>();
    for (const row of guide.variables) {
      const list = byCat.get(row.category) ?? [];
      list.push(row);
      byCat.set(row.category, list);
    }
    return categoryOrder
      .filter((id) => (byCat.get(id)?.length ?? 0) > 0)
      .map((id) => ({ id, rows: byCat.get(id) ?? [] }));
  }, [guide, categoryOrder]);

  if (error) {
    return <p className="text-danger mb-0">{error}</p>;
  }

  if (!guide) {
    return <p className="text-muted mb-0">{t("common.loading")}</p>;
  }

  return (
    <div>
      <div className="row">
        {guide.mechanisms.map((item) => (
          <div key={item.id} className="col-sm-4 mb-3">
            <div className="callout callout-info h-100 mb-0">
              <h6 className="font-weight-bold">{item.title}</h6>
              <p className="small text-muted mb-0">{item.description}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="mb-4">{t("documents.variablesGuideIntro")}</p>

      {grouped.map(({ id, rows }) => (
        <div key={id} className="mb-4">
          <h5 className="font-weight-bold mb-2">{categoryLabel(id)}</h5>
          <div className="table-responsive">
            <table className="table table-hover table-sm table-bordered mb-0">
              <thead style={{ background: "#6f8fa0", color: "#fff" }}>
                <tr>
                  <th>{t("documents.varColPlaceholder")}</th>
                  <th>{t("documents.varColMeaning")}</th>
                  <th>{t("documents.varColEventField")}</th>
                  <th>{t("documents.varColExample")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="align-top">
                      <code>{row.primary_placeholder}</code>
                      {row.placeholders.length > 1 && (
                        <small className="d-block text-muted mt-1">{row.placeholders.slice(1, 3).join(" · ")}</small>
                      )}
                    </td>
                    <td className="align-top">
                      <span className="font-weight-bold">{row.label}</span>
                      <small className="d-block text-muted">{row.description}</small>
                    </td>
                    <td className="align-top small text-muted">{row.event_field}</td>
                    <td className="align-top small">{row.example}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="mb-3">
        <h5 className="font-weight-bold mb-2">{t("documents.varKeepTitle")}</h5>
        <ul className="pl-4 mb-0">
          {guide.keep_samples.map((item) => (
            <li key={item.sample}>
              <code>{item.sample}</code> — {item.description}
            </li>
          ))}
        </ul>
      </div>

      <p className="small text-muted mb-0">{t("documents.variablesScriptHint")}</p>
    </div>
  );
}
