import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router";
import { lazy, Suspense, useEffect } from "react";
const NotFound = lazy(() => import("./pages/OtherPage/NotFound"));
const UserProfiles = lazy(() => import("./pages/UserProfiles"));
const Videos = lazy(() => import("./pages/UiElements/Videos"));
const Images = lazy(() => import("./pages/UiElements/Images"));
const Alerts = lazy(() => import("./pages/UiElements/Alerts"));
const Badges = lazy(() => import("./pages/UiElements/Badges"));
const Avatars = lazy(() => import("./pages/UiElements/Avatars"));
const Buttons = lazy(() => import("./pages/UiElements/Buttons"));
const LineChart = lazy(() => import("./pages/Charts/LineChart"));
const BarChart = lazy(() => import("./pages/Charts/BarChart"));
const Calendar = lazy(() => import("./pages/Calendar"));
const BasicTables = lazy(() => import("./pages/Tables/BasicTables"));
const FormElements = lazy(() => import("./pages/Forms/FormElements"));
const Blank = lazy(() => import("./pages/Blank"));
import AppLayout from "./layout/AppLayout";
import { ScrollToTop } from "./components/common/ScrollToTop";
const Home = lazy(() => import("./pages/Dashboard/Home"));
const EvenementsPage = lazy(() => import("./pages/EvenementsPage"));
const EvenementDetailPage = lazy(() => import("./pages/EvenementDetailPage"));
const EvenementCreatePage = lazy(() => import("./pages/EvenementCreatePage"));
const EvenementEditPage = lazy(() => import("./pages/EvenementEditPage"));
const CertificatesPage = lazy(() => import("./pages/CertificatesPage"));
const EventParticipantsPage = lazy(() => import("./pages/EventParticipantsPage"));
const ParticipantDetailPage = lazy(() => import("./pages/ParticipantDetailPage"));
import ProtectedRoute from "./features/auth/ProtectedRoute";
import SignIn from "./pages/AuthPages/SignIn";
const ResetPassword = lazy(() => import("./pages/AuthPages/ResetPassword"));
const AcceptInvitation = lazy(() => import("./pages/AuthPages/AcceptInvitation"));
const SsoCallback = lazy(() => import("./pages/AuthPages/SsoCallback"));
const UtilisateursListPage = lazy(() => import("./pages/admin/UtilisateursListPage"));
const UtilisateurCreatePage = lazy(() => import("./pages/admin/UtilisateurCreatePage"));
const UtilisateurDetailPage = lazy(() => import("./pages/admin/UtilisateurDetailPage"));
const AuditPage = lazy(() => import("./pages/admin/AuditPage"));
const ParametresStockagePage = lazy(() => import("./pages/admin/ParametresStockagePage"));
const ParametresGuideHubPage = lazy(() => import("./pages/admin/ParametresGuideHubPage"));
const ProfilMotDePassePage = lazy(() => import("./pages/ProfilMotDePassePage"));
const DocumentsTemplatesPage = lazy(() => import("./pages/DocumentsTemplatesPage"));
const DocumentsGenerationPage = lazy(() => import("./pages/DocumentsGenerationPage"));
const DocumentsGenerationDetailPage = lazy(() => import("./pages/DocumentsGenerationDetailPage"));
const GuidesAdminHandoffGate = lazy(() => import("./pages/GuidesAdminHandoffGate"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const WorkflowControlePage = lazy(() => import("./pages/WorkflowControlePage"));
const WorkflowControleDetailPage = lazy(() => import("./pages/WorkflowControleDetailPage"));
const WorkflowValidationPage = lazy(() => import("./pages/WorkflowValidationPage"));
const WorkflowValidationDetailPage = lazy(() => import("./pages/WorkflowValidationDetailPage"));
const UtilisateursRoutePage = lazy(() => import("./pages/UtilisateursRoutePage"));
const ReferentielsAdminPage = lazy(() => import("./pages/admin/ReferentielsAdminPage"));
const PackageCatalogAdminPage = lazy(() => import("./pages/admin/PackageCatalogAdminPage"));
const PredictionsPage = lazy(() => import("./pages/PredictionsPage"));

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
    </div>
  );
}

function GuideHubProxyRedirect({ target }: { target: string }) {
  useEffect(() => {
    window.location.replace(target);
  }, [target]);
  return null;
}

export default function App() {
  return (
    <Router>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route index path="/" element={<SignIn />} />
        <Route path="/signin" element={<Navigate to="/" replace />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/accept-invitation" element={<AcceptInvitation />} />
        <Route path="/connexion" element={<Navigate to="/" replace />} />
        <Route path="/signup" element={<Navigate to="/" replace />} />
        <Route path="/sso-callback" element={<SsoCallback />} />

        <Route path="/guides/admin-handoff" element={<GuidesAdminHandoffGate />} />

        {/* GuideHub SPA navigue parfois vers /admin — rediriger vers le proxy nginx /gh/admin */}
        <Route path="/admin" element={<GuideHubProxyRedirect target="/gh/admin" />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Home />} />
            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "support_administratif"]} />}>
              <Route path="/evenements" element={<EvenementsPage />} />
              <Route path="/evenements/nouveau" element={<EvenementCreatePage />} />
              <Route path="/evenements/:id" element={<EvenementDetailPage />} />
              <Route path="/evenements/:id/modifier" element={<EvenementEditPage />} />
              <Route path="/certificats" element={<CertificatesPage />} />
              <Route path="/certificats/participants/:participantId" element={<ParticipantDetailPage />} />
              <Route path="/evenements/:id/participants" element={<EventParticipantsPage />} />
              <Route path="/documents/generation" element={<DocumentsGenerationPage />} />
              <Route path="/documents/generation/:eventId" element={<DocumentsGenerationDetailPage />} />
            </Route>

            <Route element={<ProtectedRoute requireAdmin />}>
              <Route path="/documents/templates" element={<DocumentsTemplatesPage />} />
              <Route path="/predictions" element={<PredictionsPage />} />
            </Route>

            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/utilisateurs" element={<UtilisateursRoutePage />} />

            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "controle_procedure"]} />}>
              <Route path="/workflow/controle" element={<WorkflowControlePage />} />
              <Route path="/workflow/controle/:jobId" element={<WorkflowControleDetailPage />} />
            </Route>
            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "validateur"]} />}>
              <Route path="/workflow/validation" element={<WorkflowValidationPage />} />
              <Route path="/workflow/validation/:jobId" element={<WorkflowValidationDetailPage />} />
            </Route>
            <Route path="/profile" element={<UserProfiles />} />
            <Route path="/profil" element={<UserProfiles />} />
            <Route path="/profil/mot-de-passe" element={<ProfilMotDePassePage />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/blank" element={<Blank />} />
            <Route path="/form-elements" element={<FormElements />} />
            <Route path="/basic-tables" element={<BasicTables />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/avatars" element={<Avatars />} />
            <Route path="/badge" element={<Badges />} />
            <Route path="/buttons" element={<Buttons />} />
            <Route path="/images" element={<Images />} />
            <Route path="/videos" element={<Videos />} />
            <Route path="/line-chart" element={<LineChart />} />
            <Route path="/bar-chart" element={<BarChart />} />

            <Route element={<ProtectedRoute requireAdmin />}>
              <Route path="/admin/utilisateurs" element={<UtilisateursListPage />} />
              <Route path="/admin/utilisateurs/nouveau" element={<UtilisateurCreatePage />} />
              <Route path="/admin/utilisateurs/:id" element={<UtilisateurDetailPage />} />
              <Route path="/admin/referentiels" element={<ReferentielsAdminPage />} />
              <Route path="/admin/referentiels/types-paquets" element={<PackageCatalogAdminPage />} />
              <Route path="/admin/audit" element={<AuditPage />} />
              <Route path="/admin/stockage" element={<ParametresStockagePage />} />
              <Route path="/admin/guidehub" element={<ParametresGuideHubPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </Router>
  );
}
