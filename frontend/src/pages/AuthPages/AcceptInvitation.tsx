import PageMeta from "../../components/common/PageMeta";
import AuthLayout from "./AuthPageLayout";
import AcceptInvitationForm from "../../components/auth/AcceptInvitationForm";

export default function AcceptInvitation() {
  return (
    <>
      <PageMeta
        title="Activer mon compte | Processing Support Platform"
        description="Activez votre compte invité Processing Support Platform avec votre compte Google."
      />
      <AuthLayout>
        <AcceptInvitationForm />
      </AuthLayout>
    </>
  );
}
