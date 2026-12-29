import { Navigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import PageMeta from "../../components/common/PageMeta";
import AuthLayout from "./AuthPageLayout";
import SignInForm from "../../components/auth/SignInForm";

export default function SignIn() {
  const { isSignedIn } = useAuth();

  if (isSignedIn) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <>
      <PageMeta
        title="Connexion | Processing Support Platform"
        description="Connectez-vous avec Google à Processing Support Platform pour gérer vos événements et dossiers."
      />
      <AuthLayout>
        <SignInForm />
      </AuthLayout>
    </>
  );
}
