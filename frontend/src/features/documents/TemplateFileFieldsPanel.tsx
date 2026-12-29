import Badge from "../../components/ui/badge/Badge";
import { useTranslation } from "../../i18n/useTranslation";
import type { PackageTemplate } from "./types";

interface ReplacementField {
  sample?: string;
  context_key?: string;
  strategy?: string;
  section_kind?: string;
}

function readReplacementFields(template: PackageTemplate | null): ReplacementField[] {
  if (!template?.placeholders) return [];
  const raw = template.placeholders.replacement_fields;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is ReplacementField => typeof item === "object" && item !== null);
}

interface TemplateFileFieldsPanelProps {
  template: PackageTemplate | null;
}

export default function TemplateFileFieldsPanel({ template }: TemplateFileFieldsPanelProps) {
  const { t } = useTranslation();
  const fields = readReplacementFields(template);
  const classifier = template?.placeholders?.field_analysis_classifier;
  const sectionCount = template?.placeholders?.section_count;

  if (!template) return null;

  return (
    <div className="border rounded p-3 mt-3 mb-0" style={{ background: "var(--tip-surface-2)" }}>
      <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
        <strong>{t("documents.fileFieldsTitle")}</strong>
        {typeof classifier === "string" && (
          <Badge color="light" size="sm">
            {String(classifier)}
          </Badge>
        )}
        {typeof sectionCount === "number" && (
          <Badge color="info" size="sm">
            {sectionCount} {t("documents.fileFieldsSections")}
          </Badge>
        )}
      </div>
      <p className="small text-muted mt-1 mb-0">{t("documents.fileFieldsDesc")}</p>

      {fields.length === 0 ? (
        <p className="small text-muted mt-2 mb-0">{t("documents.fileFieldsEmpty")}</p>
      ) : (
        <div className="table-responsive mt-3" style={{ maxHeight: 192, overflow: "auto" }}>
          <table className="table table-sm table-hover mb-0 small">
            <thead className="tip-thead">
              <tr>
                <th>{t("documents.fileFieldsSample")}</th>
                <th>{t("documents.fileFieldsKey")}</th>
                <th>{t("documents.fileFieldsStrategy")}</th>
              </tr>
            </thead>
            <tbody>
              {fields.slice(0, 24).map((field, index) => (
                <tr key={`${field.sample}-${index}`}>
                  <td className="text-truncate" style={{ maxWidth: 180 }}>
                    {field.sample ?? "—"}
                  </td>
                  <td className="font-weight-bold text-primary">{field.context_key ?? "—"}</td>
                  <td className="text-muted">
                    {field.strategy === "keep" ? t("documents.fileFieldsKeep") : t("documents.fileFieldsReplace")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
