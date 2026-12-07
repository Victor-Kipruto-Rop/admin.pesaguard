import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { AdminApiError, AdminEmailChallenge, completeAdminPasswordReset, requestAdminPasswordReset, resendAdminEmailChallenge, signInAdmin, verifyAdminEmailChallenge } from "./api";

type View = "sign-in" | "email-challenge" | "forgot-password" | "reset-password" | "password-updated";

export default function AdminSignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [view, setView] = useState<View>(window.location.pathname === "/reset-password" ? "reset-password" : "sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<AdminEmailChallenge | null>(null);
  const [now, setNow] = useState(Date.now());
  const pending = useRef(false);
  const resetToken = new URLSearchParams(window.location.search).get("token") ?? "";
  const cooldown = challenge ? Math.max(0, Math.ceil((Date.parse(challenge.resendAvailableAt) - now) / 1000)) : 0;
  useEffect(() => {
    if (view !== "email-challenge") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [view]);
  const changeView = (next: View) => { setView(next); setError(""); setNotice(""); setPassword(""); setConfirmation(""); setCode(""); if (next !== "email-challenge") setChallenge(null); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending.current) return;
    if (view === "reset-password" && password !== confirmation) { setError("Passwords do not match."); return; }
    pending.current = true; setBusy(true); setError(""); setNotice("");
    try {
      if (view === "forgot-password") {
        await requestAdminPasswordReset(email);
        setNotice("If this account can receive a reset link, check its inbox. Follow the link to set a new password.");
      } else if (view === "reset-password") {
        if (!resetToken) throw new AdminApiError("This reset link is missing its token. Request a new link.", 400);
        await completeAdminPasswordReset(resetToken, password);
        window.history.replaceState({}, "", "/");
        setPassword(""); setConfirmation(""); setView("password-updated");
      } else if (view === "email-challenge") {
        if (!challenge) throw new AdminApiError("Start sign-in again to request a code.", 400);
        await verifyAdminEmailChallenge(challenge, code);
        setPassword(""); setCode(""); onSignedIn();
      } else if (view === "sign-in") {
        await signInAdmin(email, password, code);
        setPassword(""); setCode(""); onSignedIn();
      }
    } catch (failure) {
      if (failure instanceof AdminEmailChallenge) {
        setChallenge(failure); setView("email-challenge"); setCode(""); setNow(Date.now());
      } else setError(failure instanceof AdminApiError ? failure.message : "The request could not be completed. Try again.");
      if (view === "sign-in") setCode("");
    } finally { pending.current = false; setBusy(false); }
  };
  if (view === "password-updated") return <div className="admin-auth-flow" role="status">
    <span className="admin-auth-flow__icon"><ShieldCheck size={23} aria-hidden="true" /></span>
    <h2>Password updated</h2><p>Your previous sessions have been revoked. Sign in with your new password and authenticator code.</p>
    <button className="button button--primary button--wide" type="button" onClick={() => changeView("sign-in")}>Return to sign in</button>
  </div>;
  return <div className="admin-auth-flow">
    {view !== "sign-in" && <button className="admin-auth-flow__back" type="button" onClick={() => changeView("sign-in")}><ArrowLeft size={16} aria-hidden="true" /> Back to sign in</button>}
    <span className="admin-auth-flow__icon">{view === "forgot-password" ? <Mail size={23} aria-hidden="true" /> : <ShieldCheck size={23} aria-hidden="true" />}</span>
    <h2>{view === "forgot-password" ? "Reset your password" : view === "reset-password" ? "Choose a new password" : view === "email-challenge" ? "Verify this sign-in" : "Your administrator account"}</h2>
    <p>{view === "forgot-password" ? "Enter your account email and we’ll send recovery instructions if it is eligible." : view === "reset-password" ? "Use a strong, unique password. You’ll sign in again after the change." : view === "email-challenge" ? `Enter the code sent to ${challenge?.maskedEmail ?? "your email"}.` : "Use your PesaGuard email, password and enrolled authenticator."}</p>
    <form className="admin-sign-in-form" onSubmit={event => void submit(event)} aria-busy={busy}>
      {view !== "reset-password" && view !== "email-challenge" && <label>Email address<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></label>}
      {view !== "forgot-password" && view !== "email-challenge" && <label>{view === "reset-password" ? "New password" : "Password"}<span className="admin-auth-flow__password"><input type={showPassword ? "text" : "password"} autoComplete={view === "reset-password" ? "new-password" : "current-password"} minLength={view === "reset-password" ? 12 : 1} required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>}
      {view === "reset-password" && <label>Confirm new password<input type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} required value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} /></label>}
      {view === "sign-in" && <><label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} aria-describedby="admin-mfa-help" disabled={busy} /></label><p id="admin-mfa-help">Enter the current six-digit code from your enrolled authenticator.</p></>}
      {view === "email-challenge" && <label>Email verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} disabled={busy} /></label>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {(error.includes("Verify your email") || error.includes("Set up your authenticator")) && <a className="admin-auth-flow__link" href={import.meta.env.DEV ? "http://127.0.0.1:3200/sign-in" : "https://app.pesaguard.co.ke/sign-in"}>Continue account setup in PesaGuard</a>}
      {notice && <p className="admin-auth-flow__notice" role="status">{notice}</p>}
      {view === "sign-in" && <button type="button" className="admin-auth-flow__link" onClick={() => changeView("forgot-password")}>Forgot your password?</button>}
      {view === "email-challenge" && <button type="button" className="admin-auth-flow__link" disabled={busy || cooldown > 0} onClick={() => { if (!challenge) return; setBusy(true); void resendAdminEmailChallenge(challenge).then(next => { setChallenge(next); setNow(Date.now()); setNotice("A new code was requested."); setError(""); }).catch(failure => setError(failure instanceof AdminApiError ? failure.message : "The code could not be resent.")).finally(() => setBusy(false)); }}>{cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}</button>}
      <button className="button button--primary button--wide" disabled={busy || view === "forgot-password" && !!notice}><LockKeyhole size={16} aria-hidden="true" />{busy ? "Please wait…" : view === "forgot-password" ? "Send recovery instructions" : view === "reset-password" ? "Update password" : view === "email-challenge" ? "Verify and sign in" : "Sign in to administration"}</button>
    </form>
  </div>;
}
