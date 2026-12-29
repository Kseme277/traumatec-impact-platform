import { Link } from "react-router";
import SmallBox from "../../components/adminlte/SmallBox";
import DashboardAdmin from "./DashboardAdmin";
import RecentGenerationsPanel from "./RecentGenerationsPanel";
import RecentWorkflowHistoryPanel from "./RecentWorkflowHistoryPanel";
import WorkflowStatusChart from "./WorkflowStatusChart";
import { fetchWorkflowStats, type WorkflowStats } from "../../api/workflow";
import type { WorkflowStatus } from "../documents/types";
import { useTranslation } from "../../i18n/useTranslation";
import { useTipSWR } from "../../lib/swr";

type WfRole = "support" | "controle" | "validateur" | "admin";

function useWorkflowStats(role: WfRole): WorkflowStats | null {
  const { data } = useTipSWR(["workflow-stats", role] as const, (token) => fetchWorkflowStats(token, role));
  return data ?? null;
}

const col = "col-12 col-sm-6 col-lg-3";
const v = (n: number | undefined) => n ?? "—";
const sum = (...n: (number | undefined)[]) => n.reduce<number>((a, b) => a + (b ?? 0), 0);

/** Statuts affichés dans le graphique selon le rôle. */
const SUPPORT_STATUSES: WorkflowStatus[] = ["generated", "submitted", "under_procedure_review", "under_final_validation", "procedure_rejected", "validator_rejected", "approved"];
const CONTROLE_STATUSES: WorkflowStatus[] = ["submitted", "under_procedure_review", "procedure_rejected", "under_final_validation", "approved"];
const VALIDATEUR_STATUSES: WorkflowStatus[] = ["under_final_validation", "validator_rejected", "approved"];

export function DashboardSupportAdmin() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("support");
  return (
    <DashboardAdmin
      kpis={
        <div className="row">
          <div className={col}><SmallBox label={t("dashboard.wfToSubmit")} value={v(stats?.generated)} icon="fas fa-paper-plane" color="info" to="/documents/generation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfSubmitted")} value={v(stats?.submitted)} icon="fas fa-tasks" color="primary" to="/workflow/controle" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfRejected")} value={sum(stats?.procedure_rejected, stats?.validator_rejected)} icon="fas fa-times-circle" color="danger" to="/documents/generation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfOverdue")} value={v(stats?.overdue)} icon="fas fa-exclamation-triangle" color="warning" to="/documents/generation" /></div>
        </div>
      }
      aside={<WorkflowStatusChart stats={stats} statuses={SUPPORT_STATUSES} />}
      panel={<RecentGenerationsPanel scope="mine" limit={6} />}
      actions={<Link to="/documents/generation" className="btn btn-success btn-sm">{t("nav.generation")}</Link>}
    />
  );
}

export function DashboardControleProcedure() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("controle");
  return (
    <DashboardAdmin
      kpis={
        <div className="row">
          <div className={col}><SmallBox label={t("dashboard.wfToReview")} value={v(stats?.submitted)} icon="fas fa-inbox" color="info" to="/workflow/controle" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfAssignedToMe")} value={v(stats?.assigned_to_me)} icon="fas fa-user-check" color="purple" to="/workflow/controle" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfRejected")} value={v(stats?.procedure_rejected)} icon="fas fa-times-circle" color="danger" to="/workflow/controle?scope=history" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfOverdue")} value={v(stats?.overdue)} icon="fas fa-exclamation-triangle" color="warning" to="/workflow/controle" /></div>
        </div>
      }
      aside={<WorkflowStatusChart stats={stats} statuses={CONTROLE_STATUSES} />}
      panel={<RecentWorkflowHistoryPanel role="controle" limit={6} />}
      actions={<Link to="/workflow/controle" className="btn btn-success btn-sm">{t("dashboard.openControleQueue")}</Link>}
    />
  );
}

export function DashboardControleValidateur() {
  const { t } = useTranslation();
  const controle = useWorkflowStats("controle");
  const validateur = useWorkflowStats("validateur");
  return (
    <DashboardAdmin
      kpis={
        <div className="row">
          <div className={col}><SmallBox label={t("dashboard.wfToReview")} value={sum(controle?.submitted, controle?.under_procedure_review)} icon="fas fa-inbox" color="info" to="/workflow/controle" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfPending")} value={v(validateur?.under_final_validation)} icon="fas fa-hourglass-half" color="warning" to="/workflow/validation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfApproved")} value={v(validateur?.approved)} icon="fas fa-check-circle" color="success" to="/workflow/validation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfOverdue")} value={sum(controle?.overdue, validateur?.overdue)} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/controle" /></div>
        </div>
      }
      aside={<WorkflowStatusChart stats={controle} statuses={CONTROLE_STATUSES} />}
      panel={<RecentWorkflowHistoryPanel role="controle" limit={6} />}
      actions={
        <>
          <Link to="/workflow/controle" className="btn btn-success btn-sm">{t("dashboard.openControleQueue")}</Link>
          <Link to="/workflow/validation" className="btn btn-default btn-sm">{t("dashboard.openValidationQueue")}</Link>
        </>
      }
    />
  );
}

export function DashboardValidateur() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("validateur");
  return (
    <DashboardAdmin
      kpis={
        <div className="row">
          <div className={col}><SmallBox label={t("dashboard.wfPending")} value={v(stats?.under_final_validation)} icon="fas fa-hourglass-half" color="warning" to="/workflow/validation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfApproved")} value={v(stats?.approved)} icon="fas fa-check-circle" color="success" to="/workflow/validation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfRejected")} value={v(stats?.validator_rejected)} icon="fas fa-times-circle" color="danger" to="/workflow/validation" /></div>
          <div className={col}><SmallBox label={t("dashboard.wfOverdue")} value={v(stats?.overdue)} icon="fas fa-exclamation-triangle" color="orange" to="/workflow/validation" /></div>
        </div>
      }
      aside={<WorkflowStatusChart stats={stats} statuses={VALIDATEUR_STATUSES} />}
      panel={<RecentWorkflowHistoryPanel role="validateur" limit={6} />}
      actions={<Link to="/workflow/validation" className="btn btn-success btn-sm">{t("dashboard.openValidationQueue")}</Link>}
    />
  );
}
