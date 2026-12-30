import DocumentationPage from "./pages/DocumentationPage";
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from "react-router";
import { lazy, Suspense } from "react";
const NotFound = lazy(() => import("./pages/OtherPage/NotFound"));
const UserProfiles = lazy(() => import("./pages/UserProfiles"));
import AppLayout from "./layout/AppLayout";
import { ScrollToTop } from "./components/common/ScrollToTop";
const Home = lazy(() => import("./pages/Dashboard/Home"));
const EvenementsPage = lazy(() => import("./pages/EvenementsPage"));
const EvenementDetailPage = lazy(() => import("./pages/EvenementDetailPage"));
const IntegrationsPage = lazy(() => import("./pages/admin/IntegrationsPage"));
const IntegrationDetailPage = lazy(() => import("./pages/admin/IntegrationDetailPage"));
const ApiKeysPage = lazy(() => import("./pages/admin/ApiKeysPage"));
const EvenementCreatePage = lazy(() => import("./pages/EvenementCreatePage"));
const EvenementEditPage = lazy(() => import("./pages/EvenementEditPage"));
const CertificatesPage = lazy(() => import("./pages/CertificatesPage"));
const EventParticipantsPage = lazy(() => import("./pages/EventParticipantsPage"));
function LegacyParticipantRedirect() {
  const { participantId = "" } = useParams();
  return <Navigate to={`/participants/${participantId}`} replace />;
}
const ParticipantsListPage = lazy(() => import("./pages/ParticipantsListPage"));
const ParticipantsStatsPage = lazy(() => import("./pages/ParticipantsStatsPage"));
const ParticipantAddPage = lazy(() => import("./pages/ParticipantAddPage"));
const ParticipantDetailPage = lazy(() => import("./pages/ParticipantDetailPage"));
import ProtectedRoute from "./features/auth/ProtectedRoute";
import SignIn from "./pages/AuthPages/SignIn";
const AcceptInvitation = lazy(() => import("./pages/AuthPages/AcceptInvitation"));
const UtilisateursListPage = lazy(() => import("./pages/admin/UtilisateursListPage"));
const UtilisateurCreatePage = lazy(() => import("./pages/admin/UtilisateurCreatePage"));
const UtilisateurDetailPage = lazy(() => import("./pages/admin/UtilisateurDetailPage"));
const AuditPage = lazy(() => import("./pages/admin/AuditPage"));
const DocumentsTemplatesPage = lazy(() => import("./pages/DocumentsTemplatesPage"));
const DocumentsGenerationPage = lazy(() => import("./pages/DocumentsGenerationPage"));
const DocumentsGenerationDetailPage = lazy(() => import("./pages/DocumentsGenerationDetailPage"));
const DocumentEditorPage = lazy(() => import("./pages/DocumentEditorPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const WorkflowControlePage = lazy(() => import("./pages/WorkflowControlePage"));
const WorkflowControleDetailPage = lazy(() => import("./pages/WorkflowControleDetailPage"));
const WorkflowValidationPage = lazy(() => import("./pages/WorkflowValidationPage"));
const WorkflowValidationDetailPage = lazy(() => import("./pages/WorkflowValidationDetailPage"));
const WorkflowDeliveryComposePage = lazy(() => import("./pages/WorkflowDeliveryComposePage"));
const UtilisateursRoutePage = lazy(() => import("./pages/UtilisateursRoutePage"));
const PackageCatalogAdminPage = lazy(() => import("./pages/admin/PackageCatalogAdminPage"));
const PackageCategoryCreatePage = lazy(() => import("./pages/admin/PackageCategoryCreatePage"));
const PackageTypeFormPage = lazy(() => import("./pages/admin/PackageTypeFormPage"));
const VerifyCertificate = lazy(() => import("./pages/AuthPages/VerifyCertificate"));
const ForgotPassword = lazy(() => import("./pages/AuthPages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/AuthPages/ResetPassword"));
const PublicRegistrationPage = lazy(() => import("./pages/PublicRegistrationPage"));
const PublicBadgePage = lazy(() => import("./pages/PublicBadgePage"));
const EventAttendancePage = lazy(() => import("./pages/EventAttendancePage"));
const EventBadgesPage = lazy(() => import("./pages/EventBadgesPage"));
const PredictionsPage = lazy(() => import("./pages/PredictionsPage"));

function RouteFallback() {
  return (
    <div className="d-flex align-items-center justify-content-center" style={{ minHeight: "40vh" }} role="status" aria-live="polite">
      <div className="spinner-border text-info" />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route index path="/" element={<SignIn />} />
        <Route path="/verify" element={<VerifyCertificate />} />
        <Route path="/verify/:code" element={<VerifyCertificate />} />
        <Route path="/inscription/:eventId" element={<PublicRegistrationPage />} />
        <Route path="/mon-badge/:code" element={<PublicBadgePage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/accept-invitation" element={<AcceptInvitation />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Home />} />
            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "support_administratif"]} />}>
              <Route path="/evenements" element={<EvenementsPage />} />
              <Route path="/evenements/:id" element={<EvenementDetailPage />} />
              <Route path="/evenements/:id/modifier" element={<EvenementEditPage />} />
              <Route path="/certificats" element={<CertificatesPage />} />
              <Route path="/certificats/participants/:participantId" element={<LegacyParticipantRedirect />} />
              <Route path="/participants" element={<ParticipantsListPage />} />
              <Route path="/participants/statistiques" element={<ParticipantsStatsPage />} />
              <Route path="/participants/nouveau" element={<ParticipantAddPage />} />
              <Route path="/participants/:participantId" element={<ParticipantDetailPage />} />
              <Route path="/evenements/:id/participants" element={<EventParticipantsPage />} />
              <Route path="/evenements/:id/presence" element={<EventAttendancePage />} />
              <Route path="/presence/:id" element={<EventAttendancePage mobile />} />
              <Route path="/evenements/:id/badges" element={<EventBadgesPage />} />
              <Route path="/documents/generation" element={<DocumentsGenerationPage />} />
              <Route path="/documents/generation/:eventId" element={<DocumentsGenerationDetailPage />} />
            </Route>

            <Route element={<ProtectedRoute requireAdmin />}>
              <Route path="/documents/templates" element={<DocumentsTemplatesPage />} />
              <Route path="/predictions" element={<PredictionsPage />} />
            </Route>

            <Route path="/documents/edition/:kind/:id" element={<DocumentEditorPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/documentation" element={<DocumentationPage />} />
            <Route path="/documentation/:moduleId" element={<DocumentationPage />} />
            <Route path="/utilisateurs" element={<UtilisateursRoutePage />} />

            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "controle_procedure"]} />}>
              <Route path="/workflow/controle" element={<WorkflowControlePage scope="pending" />} />
              <Route path="/workflow/controle/historique" element={<WorkflowControlePage scope="history" />} />
              <Route path="/workflow/controle/:jobId" element={<WorkflowControleDetailPage />} />
            </Route>
            <Route element={<ProtectedRoute requireAnyRole={["administrateur", "validateur"]} />}>
              <Route path="/workflow/validation" element={<WorkflowValidationPage scope="pending" />} />
              <Route path="/workflow/validation/livraison" element={<WorkflowValidationPage scope="delivery" />} />
              <Route path="/workflow/validation/historique" element={<WorkflowValidationPage scope="history" />} />
              <Route path="/workflow/validation/:jobId" element={<WorkflowValidationDetailPage />} />
              <Route path="/workflow/validation/:jobId/envoyer" element={<WorkflowDeliveryComposePage />} />
            </Route>
            <Route path="/profil" element={<UserProfiles />} />

            <Route element={<ProtectedRoute requireAdmin />}>
              <Route path="/evenements/nouveau" element={<EvenementCreatePage />} />
              <Route path="/admin/utilisateurs" element={<UtilisateursListPage />} />
              <Route path="/admin/utilisateurs/nouveau" element={<UtilisateurCreatePage />} />
              <Route path="/admin/utilisateurs/:id" element={<UtilisateurDetailPage />} />
              <Route path="/admin/referentiels/types-paquets" element={<PackageCatalogAdminPage />} />
              <Route path="/admin/referentiels/types-paquets/categories/nouveau" element={<PackageCategoryCreatePage />} />
              <Route path="/admin/referentiels/types-paquets/types/nouveau" element={<PackageTypeFormPage />} />
              <Route path="/admin/referentiels/types-paquets/types/:code/modifier" element={<PackageTypeFormPage />} />
              <Route path="/admin/audit" element={<AuditPage />} />
              <Route path="/admin/integrations" element={<IntegrationsPage />} />
              <Route path="/admin/integrations/:id" element={<IntegrationDetailPage />} />
              <Route path="/admin/api-keys" element={<ApiKeysPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </Router>
  );
}
