import { Link } from "react-router";
import { ClipboardList } from "lucide-react";
import DataTablePagination from "../../components/common/DataTablePagination";
import GuidedEmptyState from "../../components/common/GuidedEmptyState";
import TableIconButton from "../../components/common/TableIconButton";
import TableLoader from "../../components/common/TableLoader";
import Badge from "../../components/ui/badge/Badge";
import type { WorkflowQueueItem } from "../../api/workflow";
import { workflowStatusLabel } from "../auth/types";
import { workflowStatusBadgeColor } from "../documents/workflowStatusVisual";
import WorkflowPhaseDeadline from "./WorkflowPhaseDeadline";
import type { usePagination } from "../../hooks/usePagination";

interface WorkflowQueueListProps {
  items: WorkflowQueueItem[];
  loading: boolean;
  emptyTitle: string;
  emptyMessage: string;
  emptyAction?: React.ReactNode;
  basePath: string;
  activeId?: string;
  pagination: ReturnType<typeof usePagination<WorkflowQueueItem>>;
  t: (key: string) => string;
}

export default function WorkflowQueueList({
  items,
  loading,
  emptyTitle,
  emptyMessage,
  emptyAction,
  basePath,
  activeId,
  pagination,
  t,
}: WorkflowQueueListProps) {
  if (loading) {
    return <TableLoader message={t("common.loading")} />;
  }

  if (items.length === 0) {
    return (
      <GuidedEmptyState icon={ClipboardList} title={emptyTitle} message={emptyMessage}>
        {emptyAction}
      </GuidedEmptyState>
    );
  }

  return (
    <>
      <div className="table-responsive">
        <table className="table table-hover table-sm table-bordered mb-0" style={{ minWidth: 860 }}>
          <thead style={{ background: "#6f8fa0", color: "#fff" }}>
            <tr>
              <th style={{ width: 110 }}>{t("workflow.queueTable.project")}</th>
              <th>{t("workflow.queueTable.event")}</th>
              <th style={{ width: 120 }}>{t("workflow.eventDate")}</th>
              <th style={{ width: 130 }}>{t("common.status")}</th>
              <th style={{ width: 160 }}>{t("workflow.deadline")}</th>
              <th className="text-right" style={{ width: 72 }}>
                {t("common.actions")}
              </th>
            </tr>
          </thead>
          <tbody>
            {pagination.paginatedItems.map((item) => {
              const isActive = activeId === item.id;
              return (
                <tr key={item.id} className={isActive ? "table-info" : ""}>
                  <td className="align-middle text-monospace">
                    <span className="d-block text-truncate" title={item.project_number ?? undefined}>
                      {item.project_number ?? "—"}
                    </span>
                  </td>
                  <td className="align-middle">
                    <Link
                      to={`${basePath}/${item.id}`}
                      className="d-block text-truncate font-weight-bold"
                      style={{ maxWidth: 420 }}
                      title={item.event_title ?? undefined}
                    >
                      {item.event_title ?? item.project_number ?? "—"}
                    </Link>
                  </td>
                  <td className="align-middle text-muted text-nowrap">
                    {item.event_start_date ? new Date(`${item.event_start_date}T00:00:00`).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                  </td>
                  <td className="align-middle">
                    <Badge color={workflowStatusBadgeColor(item.workflow_status)} size="sm">
                      {workflowStatusLabel(item.workflow_status, t)}
                    </Badge>
                  </td>
                  <td className="align-middle text-muted">
                    <WorkflowPhaseDeadline phaseDueAt={item.phase_due_at} isOverdue={item.is_overdue} />
                  </td>
                  <td className="align-middle text-right">
                    <TableIconButton href={`${basePath}/${item.id}`} label={t("workflow.queueTable.open")}>
                      <i className="fas fa-eye" />
                    </TableIconButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DataTablePagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        rangeStart={pagination.rangeStart}
        rangeEnd={pagination.rangeEnd}
        onPageChange={pagination.setPage}
      />
    </>
  );
}
