import PageMeta from "../../components/common/PageMeta";
import ResetPasswordForm from "../../components/auth/ResetPasswordForm";
import AuthLayout from "./AuthPageLayout";

export default function ResetPassword() {
  return (
    <>
      <PageMeta title="Nouveau mot de passe | Processing Support Platform" description="Choisissez un nouveau mot de passe." />
      <AuthLayout>
        <ResetPasswordForm />
      </AuthLayout>
    </>
  );
}
