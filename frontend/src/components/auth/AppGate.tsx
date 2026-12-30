import { useEffect, useState } from "react";
import { SWRConfig } from "swr";
import App from "../../App";
import { TipAuthProvider } from "../../context/TipAuthContext";
import { tipSwrDefaults } from "../../lib/swr";
import TipSplashLoader from "../brand/TipSplashLoader";

/** Durée minimale d'affichage du loader de démarrage (ms). */
const SPLASH_MIN_MS = 1400;

/** Après une déconnexion : pas de loader d'entrée (le drapeau est posé par signOut, lu une seule fois au chargement du module). */
const SKIP_SPLASH = (() => {
  try {
    const skip = sessionStorage.getItem("tip.loggedOut") === "1";
    if (skip) sessionStorage.removeItem("tip.loggedOut");
    return skip;
  } catch {
    return false;
  }
})();

export default function AppGate() {
  const [ready, setReady] = useState(SKIP_SPLASH);
  useEffect(() => {
    if (SKIP_SPLASH) return;
    const id = window.setTimeout(() => setReady(true), SPLASH_MIN_MS);
    return () => window.clearTimeout(id);
  }, []);

  if (!ready) return <TipSplashLoader />;

  return (
    <SWRConfig value={tipSwrDefaults}>
      <TipAuthProvider>
        <App />
      </TipAuthProvider>
    </SWRConfig>
  );
}
