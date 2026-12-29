import PageMeta from "../../components/common/PageMeta";
import ForgotPasswordForm from "../../components/auth/ForgotPasswordForm";
import AuthLayout from "./AuthPageLayout";

export default function ForgotPassword() {
  return (
    <>
      <PageMeta title="Mot de passe oublié | Processing Support Platform" description="Réinitialisez votre mot de passe." />
      <AuthLayout>
        <ForgotPasswordForm />
      </AuthLayout>
    </>
  );
}
