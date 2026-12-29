import React from "react";

/** Écran de connexion AdminLTE : carte centrée avec logo. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-page" style={{ background: "var(--tip-content-bg, #ecf0f5)" }}>
      <div className="login-box" style={{ width: 400, maxWidth: "92vw" }}>
        <div className="card card-outline" style={{ borderTopColor: "var(--tip-card-accent, #487a91)" }}>
          <div className="card-header text-center">
            <span className="tip-logo-circle">
              <img src="/images/logo/tip-logo.svg" alt="TIP" />
            </span>
          </div>
          <div className="card-body">{children}</div>
        </div>
      </div>
    </div>
  );
}
