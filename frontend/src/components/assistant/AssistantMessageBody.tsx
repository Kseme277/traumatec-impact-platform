import { useState, type ReactNode } from "react";
import type { AssistantData } from "../../api/assistant";
import { useTranslation } from "../../i18n/useTranslation";
import { downloadCsv, printAsPdf } from "../../lib/assistantExport";

const PREVIEW_ROWS = 10;

function AssistantDataTable({ data }: { data: AssistantData }) {
  const { t, localeTag } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? data.rows : data.rows.slice(0, PREVIEW_ROWS);
  const labels = {
    filters: t("assistant.exportFilters"),
    noFilters: t("assistant.exportNoFilters"),
    generatedOn: t("assistant.exportGeneratedOn"),
    footer: t("assistant.exportFooter"),
    popupBlocked: t("assistant.exportPopupBlocked"),
  };
  return (
    <div className="mt-2">
      <div className="table-responsive" style={{ maxHeight: expanded ? 320 : undefined }}>
        <table className="table table-sm table-striped table-bordered mb-1" style={{ fontSize: 12 }}>
          <thead style={{ background: "#487a91", color: "#fff" }}>
            <tr>
              {data.columns.map((c) => (
                <th key={c.key} className="text-nowrap">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {data.columns.map((c) => (
                  <td key={c.key}>{row[c.key] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="d-flex align-items-center justify-content-between small text-muted mb-2">
        <span>
          {t("assistant.dataRows")
            .replace("{shown}", String(rows.length))
            .replace("{total}", String(data.total))}
        </span>
        {data.rows.length > PREVIEW_ROWS && (
          <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setExpanded((v) => !v)}>
            {expanded ? t("assistant.dataShowLess") : t("assistant.dataShowAll").replace("{count}", String(data.rows.length))}
          </button>
        )}
      </div>
      {data.truncated && (
        <div className="small text-warning mb-2">{t("assistant.dataTruncated").replace("{max}", String(data.rows.length))}</div>
      )}
      <div className="d-flex" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn btn-sm text-white"
          style={{ background: "#487a91" }}
          onClick={() => printAsPdf(data, labels, localeTag)}
        >
          <i className="fas fa-file-pdf mr-1" />
          {t("assistant.exportPdf")}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() => downloadCsv(data)}
        >
          <i className="fas fa-file-csv mr-1" />
          {t("assistant.exportCsv")}
        </button>
      </div>
    </div>
  );
}

const BULLET_RE = /^\s*(?:•|[-*])\s+(.+)$/;
const NUMBERED_RE = /^\s*(\d+)\.\s+(.+)$/;

function flushList(
  items: string[],
  ordered: boolean,
  key: string,
  blocks: ReactNode[],
): void {
  if (!items.length) return;
  if (ordered) {
    blocks.push(
      <ol key={key} className="my-2 pl-4">
        {items.map((item, index) => (
          <li key={`${key}-${index}`}>{item}</li>
        ))}
      </ol>,
    );
  } else {
    blocks.push(
      <ul key={key} className="my-2 pl-4">
        {items.map((item, index) => (
          <li key={`${key}-${index}`}>{item}</li>
        ))}
      </ul>,
    );
  }
  items.length = 0;
}

export default function AssistantMessageBody({ text, data }: { text: string; data?: AssistantData | null }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  const bulletItems: string[] = [];
  const numberedItems: string[] = [];
  let blockIndex = 0;

  const flushBullets = () => {
    flushList(bulletItems, false, `ul-${blockIndex++}`, blocks);
  };
  const flushNumbered = () => {
    flushList(numberedItems, true, `ol-${blockIndex++}`, blocks);
  };

  for (const line of lines) {
    const bullet = line.match(BULLET_RE);
    if (bullet) {
      flushNumbered();
      bulletItems.push(bullet[1]);
      continue;
    }

    const numbered = line.match(NUMBERED_RE);
    if (numbered) {
      flushBullets();
      numberedItems.push(numbered[2]);
      continue;
    }

    flushBullets();
    flushNumbered();

    if (!line.trim()) {
      if (blocks.length > 0) {
        blocks.push(<div key={`sp-${blockIndex++}`} style={{ height: 8 }} />);
      }
      continue;
    }

    blocks.push(
      <p key={`p-${blockIndex++}`} className="my-1 mb-1">
        {line}
      </p>,
    );
  }

  flushBullets();
  flushNumbered();

  const table = data && data.columns.length > 0 && data.rows.length > 0 ? <AssistantDataTable data={data} /> : null;

  if (!blocks.length && !table) {
    return <span>{text}</span>;
  }

  return (
    <div>
      {blocks}
      {table}
    </div>
  );
}
