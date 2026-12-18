import type { ReactNode } from "react";
import "./developer-auth-glass.css";

export function AdminAuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="admin-developer-auth">
      <header className="admin-developer-auth__topbar">
        <a className="admin-developer-auth__brand" href="/" aria-label="PesaGuard Admin home">
          <img src="/pesaguard-brand-mark.svg" alt="" width="34" height="36" />
          <span>Pesa<strong>Guard</strong></span>
        </a>
        <span>Need help? <a href="mailto:support@pesaguard.co.ke">Contact support</a></span>
      </header>
      <div className="admin-developer-auth__layout">
        <section className="admin-developer-auth__panel" aria-labelledby="admin-auth-title">
          {children}
        </section>
        <footer className="admin-developer-auth__footer">
          <span>Secure platform operations · PesaGuard</span>
          <nav aria-label="Admin authentication quick links">
            <a href="https://www.pesaguard.co.ke/privacy">Policy</a>
            <a href="https://www.pesaguard.co.ke/terms">Terms</a>
          </nav>
        </footer>
      </div>
    </main>
  );
}

export function AdminAuthHeading({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="admin-developer-auth__heading">
      <span className="admin-developer-auth__icon" aria-hidden="true">{icon}</span>
      <span className="admin-developer-auth__eyebrow">PLATFORM CONTROL CENTRE</span>
      <h1 id="admin-auth-title">{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}
