import Button from "../ui/button/Button";
import { useTranslation } from "../../i18n/useTranslation";

interface DataTablePaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  rangeStart: number;
  rangeEnd: number;
  onPageChange: (page: number) => void;
}

export default function DataTablePagination({
  page,
  totalPages,
  totalItems,
  rangeStart,
  rangeEnd,
  onPageChange,
}: DataTablePaginationProps) {
  const { t } = useTranslation();

  if (totalItems === 0) {
    return null;
  }

  return (
    <div className="mt-3 d-flex flex-column flex-sm-row align-items-sm-center justify-content-sm-between border-top pt-3">
      <p className="text-muted mb-2 mb-sm-0">
        {t("pagination.showing")}{" "}
        <span className="font-weight-bold">
          {rangeStart}–{rangeEnd}
        </span>{" "}
        {t("pagination.of")}{" "}
        <span className="font-weight-bold">{totalItems}</span>{" "}
        {totalItems > 1 ? t("pagination.entriesPlural") : t("pagination.entries")}
      </p>
      <div className="d-flex align-items-center">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {t("common.previous")}
        </Button>
        <span className="mx-3 text-center text-muted">
          {page} / {totalPages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          {t("common.next")}
        </Button>
      </div>
    </div>
  );
}
