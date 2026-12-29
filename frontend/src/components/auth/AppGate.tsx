import { useEffect, useState } from "react";
import { SWRConfig } from "swr";
import App from "../../App";
import { TipAuthProvider } from "../../context/TipAuthContext";
import { tipSwrDefaults } from "../../lib/swr";
import TipSplashLoader from "../brand/TipSplashLoader";

/** Durée minimale d'affichage du loader de démarrage (ms). */
const SPLASH_MIN_MS = 1400;

export default function AppGate() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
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
