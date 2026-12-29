import PageMeta from "../../components/common/PageMeta";
import SmallBox from "../../components/adminlte/SmallBox";
import { useTipAuth } from "../../context/TipAuthContext";
import { useTranslation } from "../../i18n/useTranslation";
import EventsDashboardCalendar from "../events/EventsDashboardCalendar";
import { useEvents } from "../events/useEvents";
import RecentGenerationsPanel from "./RecentGenerationsPanel";

export default function DashboardPreparateur() {
  const { t } = useTranslation();
  const { tipUser } = useTipAuth();
  const { stats, isStatsLoading } = useEvents({ withStats: true });

  return (
    <>
      <PageMeta title={t("dashboard.preparateurMeta")} description={t("dashboard.metaDesc")} />
      <h1 className="h4 mb-4">
        {t("dashboard.greeting")}, {tipUser?.prenom}
      </h1>

      <div className="row">
        <div className="col-12 col-sm-6 col-lg-3">
          <SmallBox
            label={t("nav.events")}
            value={isStatsLoading ? "—" : (stats?.total ?? 0)}
            icon="fas fa-calendar-alt"
            color="primary"
            to="/evenements"
          />
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <SmallBox
            label={t("events.open")}
            value={isStatsLoading ? "—" : (stats?.open_count ?? stats?.active ?? 0)}
            icon="fas fa-briefcase"
            color="success"
            to="/evenements?status=Open"
          />
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <SmallBox
            label={t("events.finished")}
            value={isStatsLoading ? "—" : (stats?.closed_count ?? 0) + (stats?.cancelled_count ?? 0)}
            icon="fas fa-check-circle"
            color="secondary"
            to="/evenements?status=Closed"
          />
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <SmallBox
            label={t("nav.generation")}
            value={t("dashboard.openLink")}
            icon="fas fa-file-archive"
            color="warning"
            to="/documents/generation"
          />
        </div>
      </div>

      <div className="mb-4">
        <EventsDashboardCalendar
          calendar={stats?.calendar ?? []}
          calendarYear={stats?.calendar_year}
          isLoading={isStatsLoading}
        />
      </div>

      <RecentGenerationsPanel scope="mine" limit={6} />
    </>
  );
}
