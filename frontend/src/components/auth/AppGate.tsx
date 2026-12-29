import { SWRConfig } from "swr";
import App from "../../App";
import { TipAuthProvider } from "../../context/TipAuthContext";
import { tipSwrDefaults } from "../../lib/swr";

export default function AppGate() {
  return (
    <SWRConfig value={tipSwrDefaults}>
      <TipAuthProvider>
        <App />
      </TipAuthProvider>
    </SWRConfig>
  );
}
