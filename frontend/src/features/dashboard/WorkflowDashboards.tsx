import { Link } from "react-router";
import SmallBox from "../../components/adminlte/SmallBox";
import DashboardAdmin from "./DashboardAdmin";
import RecentGenerationsPanel from "./RecentGenerationsPanel";
import RecentWorkflowHistoryPanel from "./RecentWorkflowHistoryPanel";
import { fetchWorkflowStats } from "../../api/workflow";
import { workflowStatusLabel } from "../auth/types";
import { useTranslation } from "../../i18n/useTranslation";
import { useTipSWR } from "../../lib/swr";

function useWorkflowStats(role: "support" | "controle" | "validateur" | "admin") {
  const { data } = useTipSWR(
    ["workflow-stats", role] as const,
    (token) => fetchWorkflowStats(token, role),
  );
  return data ?? null;
}

export function DashboardSupportAdmin() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("support");

  return (
    <DashboardAdmin>
      <div className="row">
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfToSubmit")} value={stats?.generated ?? "—"} icon="fas fa-paper-plane" color="info" to="/documents/generation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfSubmitted")} value={stats?.submitted ?? "—"} icon="fas fa-tasks" color="primary" to="/workflow/controle" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfRejected")} value={(stats?.procedure_rejected ?? 0) + (stats?.validator_rejected ?? 0)} icon="fas fa-exclamation-triangle" color="danger" to="/documents/generation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfInValidation")} value={stats?.under_final_validation ?? "—"} icon="fas fa-hourglass-half" color="warning" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfOverdue")} value={stats?.overdue ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/documents/generation" /></div>
      </div>
      <div>
        <RecentGenerationsPanel scope="mine" limit={6} />
      </div>
      <div className="d-flex flex-wrap mb-3" style={{ gap: ".5rem" }}>
        <Link to="/documents/generation" className="btn btn-success btn-sm">{t("nav.generation")}</Link>
        <Link to="/evenements" className="btn btn-default btn-sm">{t("nav.events")}</Link>
      </div>
    </DashboardAdmin>
  );
}

export function DashboardControleProcedure() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("controle");

  return (
    <DashboardAdmin>
      <div className="row">
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfToReview")} value={stats?.submitted ?? "—"} icon="fas fa-paper-plane" color="info" to="/workflow/controle" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfAssignedToMe")} value={stats?.assigned_to_me ?? "—"} icon="fas fa-hourglass-half" color="purple" to="/workflow/controle" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfInProgress")} value={stats?.under_procedure_review ?? "—"} icon="fas fa-tasks" color="warning" to="/workflow/controle" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfForwarded")} value={stats?.under_final_validation ?? "—"} icon="fas fa-check" color="success" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfRejected")} value={stats?.procedure_rejected ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/controle?scope=history" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfOverdue")} value={stats?.overdue ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/controle" /></div>
      </div>
      <div>
        <RecentWorkflowHistoryPanel role="controle" limit={8} />
      </div>
      <div className="d-flex flex-wrap mb-3" style={{ gap: ".5rem" }}>
        <Link to="/workflow/controle" className="btn btn-success btn-sm">{t("dashboard.openControleQueue")}</Link>
        <Link to="/workflow/controle?scope=history" className="btn btn-default btn-sm">{t("dashboard.viewAllHistory")}</Link>
      </div>
    </DashboardAdmin>
  );
}

export function DashboardControleValidateur() {
  const { t } = useTranslation();
  const controleStats = useWorkflowStats("controle");
  const validateurStats = useWorkflowStats("validateur");

  return (
    <DashboardAdmin>
      <p className="text-muted text-uppercase font-weight-bold small mb-2">
        {t("nav.workflowControle")}
      </p>
      <div className="row">
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfToReview")} value={(controleStats?.submitted ?? 0) + (controleStats?.under_procedure_review ?? 0)} icon="fas fa-paper-plane" color="info" to="/workflow/controle" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfRejected")} value={controleStats?.procedure_rejected ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/controle?scope=history" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfForwarded")} value={controleStats?.under_final_validation ?? "—"} icon="fas fa-check" color="success" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfOverdue")} value={controleStats?.overdue ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/controle" /></div>
      </div>
      <p className="text-muted text-uppercase font-weight-bold small mb-2">
        {t("nav.workflowValidation")}
      </p>
      <div className="row">
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfPending")} value={validateurStats?.under_final_validation ?? "—"} icon="fas fa-hourglass-half" color="warning" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfApproved")} value={validateurStats?.approved ?? "—"} icon="fas fa-check" color="success" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfRejected")} value={validateurStats?.validator_rejected ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfOverdue")} value={validateurStats?.overdue ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/validation" /></div>
      </div>
      <div className="d-flex flex-wrap mb-3" style={{ gap: ".5rem" }}>
        <Link to="/workflow/controle" className="btn btn-success btn-sm">{t("dashboard.openControleQueue")}</Link>
        <Link to="/workflow/validation" className="btn btn-default btn-sm">{t("dashboard.openValidationQueue")}</Link>
      </div>
    </DashboardAdmin>
  );
}

export function DashboardValidateur() {
  const { t } = useTranslation();
  const stats = useWorkflowStats("validateur");

  return (
    <DashboardAdmin>
      <div className="row">
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfPending")} value={stats?.under_final_validation ?? "—"} icon="fas fa-hourglass-half" color="warning" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfApproved")} value={stats?.approved ?? "—"} icon="fas fa-check" color="success" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfRejected")} value={stats?.validator_rejected ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/validation" /></div>
        <div className="col-12 col-sm-6 col-lg"><SmallBox label={t("dashboard.wfOverdue")} value={stats?.overdue ?? "—"} icon="fas fa-exclamation-triangle" color="danger" to="/workflow/validation" /></div>
      </div>
      <Link to="/workflow/validation" className="btn btn-success btn-sm">{t("dashboard.openValidationQueue")}</Link>
      <p className="mt-3 small text-muted">
        {workflowStatusLabel("approved", t)} — {t("nav.workflowValidation")}
      </p>
    </DashboardAdmin>
  );
}
