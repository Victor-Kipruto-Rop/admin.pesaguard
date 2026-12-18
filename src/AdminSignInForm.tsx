import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, LoaderCircle, Mail, RefreshCw, ShieldCheck } from "lucide-react";
import {
  AdminAccountSetupRequired, AdminApiError, AdminEmailChallenge, completeAdminPasswordReset,
  requestAdminPasswordReset, resendAdminEmailChallenge, signInAdmin, verifyAdminEmailChallenge,
} from "./api";
import { AdminAuthFrame, AdminAuthHeading } from "./auth/AdminAuthFrame";
import { useToastOutcome } from "./ToastNotifications";
import { AdminEmailCode } from "./auth/AdminEmailCode";

type View = "sign-in" | "email-challenge" | "forgot-password" | "reset-password" | "password-updated" | "account-setup";
type ScreenState = "checking" | "signed-out" | "forbidden" | "error";

const tenantAccountUrl = import.meta.env.DEV
  ? "http://127.0.0.1:3200/sign-in" : "https://app.pesaguard.co.ke/sign-in";

const path = () => window.location.pathname.replace(/\/+$/, "") || "/";
export const isAdminRecoveryLocation = () => ["/forgot-password", "/reset-password"].includes(path());

function initialView(): View {
  return path() === "/reset-password" ? "reset-password" : path() === "/forgot-password" ? "forgot-password" : "sign-in";
}

export function AdminSignInScreen({ state, errorMessage, onRetry }: {
  state: ScreenState;
  errorMessage: string;
  onRetry: () => void;
}) {
  useToastOutcome({ error: state === "forbidden" ? errorMessage : undefined });
  return <AdminAuthFrame>
    {state === "checking" ? (
      <AdminAuthHeading icon={<LoaderCircle className="admin-developer-auth__spinner" size={23} />} title="Checking your session">
        PesaGuard is verifying your administrator access.
      </AdminAuthHeading>
    ) : state === "forbidden" ? (
      <>
        <AdminAuthHeading icon={<ShieldCheck size={23} />} title="Administrator access required">
          {errorMessage.includes("multi-factor")
            ? "Complete MFA or ask another Super Admin to help enable it."
            : "This identity does not have the backend-enforced super-admin role and global permission."}
        </AdminAuthHeading>
        <button className="admin-developer-auth__button" type="button" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" /> Check administrator access
        </button>
      </>
    ) : (
      <AdminSignInForm onSignedIn={onRetry} sessionError={state === "error" ? errorMessage : ""} />
    )}
  </AdminAuthFrame>;
}

function PasswordUpdated({ onContinue }: { onContinue: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="admin-developer-auth__success" aria-labelledby="admin-auth-title"
    onCancel={(event) => { event.preventDefault(); onContinue(); }}>
    <AdminAuthHeading icon={<Check size={25} />} title="Password updated">
      Your previous sessions have been revoked. Sign in with your new password and authenticator code.
    </AdminAuthHeading>
    <button className="admin-developer-auth__button" type="button" onClick={onContinue} autoFocus>Return to sign in</button>
  </dialog>;
}

function PasswordVisibilityButton({ inputId, label, visible, disabled, onToggle }: {
  inputId: string;
  label: string;
  visible: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const Icon = visible ? EyeOff : Eye;
  return <button type="button" disabled={disabled} onClick={onToggle}
    aria-controls={inputId} aria-label={`${visible ? "Hide" : "Show"} ${label}`}>
    <Icon size={17} aria-hidden="true" />
  </button>;
}

export default function AdminSignInForm({ onSignedIn, sessionError = "" }: {
  onSignedIn: () => void;
  sessionError?: string;
}) {
  const [view, setView] = useState<View>(initialView);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [challenge, setChallenge] = useState<AdminEmailChallenge | null>(null);
  const [setup, setSetup] = useState<AdminAccountSetupRequired | null>(null);
  const [codeVersion, setCodeVersion] = useState(0);
  const [now, setNow] = useState(Date.now());
  const pending = useRef(false);
  const resetToken = new URLSearchParams(window.location.search).get("token") ?? "";
  const cooldown = challenge ? Math.max(0, Math.ceil((Date.parse(challenge.resendAvailableAt) - now) / 1000)) : 0;

  useEffect(() => {
    if (view !== "email-challenge") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [view]);

  function changeView(next: View) {
    if (pending.current) return;
    if (next === "sign-in" && isAdminRecoveryLocation()) window.history.replaceState({}, "", "/");
    setView(next);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmation("");
    setCode("");
    setShowPassword(false);
    setShowConfirmation(false);
    setSetup(null);
    if (next !== "email-challenge") setChallenge(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (view === "reset-password" && password !== confirmation) { setError("Passwords do not match."); return; }
    if (view === "email-challenge" && (!challenge || !/^\d{6}$/.test(code))) {
      setError("Enter the six-digit code sent to your email.");
      return;
    }
    setShowPassword(false);
    setShowConfirmation(false);
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (view === "forgot-password") {
        await requestAdminPasswordReset(email);
        setNotice("If this account can receive a reset link, check its inbox. Follow the link to set a new password.");
      } else if (view === "reset-password") {
        if (!resetToken) return;
        await completeAdminPasswordReset(resetToken, password);
        window.history.replaceState({}, "", "/");
        setPassword("");
        setConfirmation("");
        setView("password-updated");
      } else if (view === "email-challenge" && challenge) {
        await verifyAdminEmailChallenge(challenge, code);
        setCode("");
        setChallenge(null);
        onSignedIn();
      } else if (view === "sign-in") {
        await signInAdmin(email, password, code);
        setPassword("");
        setCode("");
        onSignedIn();
      }
    } catch (failure) {
      if (failure instanceof AdminEmailChallenge) {
        setChallenge(failure);
        setView("email-challenge");
        setPassword("");
        setCode("");
        setNow(Date.now());
      } else if (failure instanceof AdminAccountSetupRequired) {
        setSetup(failure);
        setPassword("");
        setCode("");
        setView("account-setup");
      } else {
        setError(failure instanceof AdminApiError ? failure.message : "The request could not be completed. Try again.");
        if (view === "sign-in") setCode("");
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    if (!challenge || pending.current || cooldown > 0) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await resendAdminEmailChallenge(challenge);
      setChallenge(next);
      setCode("");
      setCodeVersion((version) => version + 1);
      setNow(Date.now());
      setNotice("A new code was requested.");
    } catch (failure) {
      setError(failure instanceof AdminApiError ? failure.message : "The code could not be resent.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  useToastOutcome({
    error: error || (view === "sign-in" && sessionError ? "Could not check your session. Try again." : ""),
    info: notice,
  });

  if (view === "password-updated") return <PasswordUpdated onContinue={() => changeView("sign-in")} />;

  if (view === "account-setup" && setup) return <>
    <AdminAuthHeading icon={<ShieldCheck size={23} />} title={setup.title}>{setup.message}</AdminAuthHeading>
    <a className="admin-developer-auth__button" href={tenantAccountUrl}>Continue to the PesaGuard account portal</a>
    <button className="admin-developer-auth__link" type="button" onClick={() => changeView("sign-in")}>
      <ArrowLeft size={15} aria-hidden="true" /> Back to sign in
    </button>
  </>;

  const signIn = view === "sign-in";
  const forgot = view === "forgot-password";
  const reset = view === "reset-password";
  const emailChallenge = view === "email-challenge";
  const invalidResetLink = reset && !resetToken;

  return <>
    <AdminAuthHeading icon={forgot || emailChallenge ? <Mail size={23} /> : <KeyRound size={23} />}
      title={forgot ? "Reset your password" : reset ? "Change password" : emailChallenge ? "OTP verification" : "Welcome back"}>
      {forgot ? "Enter your account email to request a password reset link."
        : reset ? "Choose a new password for your PesaGuard account."
        : emailChallenge ? `Enter the six-digit code sent to ${challenge?.maskedEmail ?? "your email"}.`
        : "Sign in with your existing PesaGuard administrator account."}
    </AdminAuthHeading>

    {!signIn && <button className="admin-developer-auth__link" type="button" disabled={busy} onClick={() => changeView("sign-in")}>
      <ArrowLeft size={15} aria-hidden="true" /> Back to sign in
    </button>}

    {invalidResetLink ? <>
      <p className="admin-developer-auth__notice is-error" role="alert">This reset link is incomplete.</p>
      <button className="admin-developer-auth__button" type="button" onClick={() => changeView("forgot-password")}>Request a new reset link</button>
    </> : <form className="admin-developer-auth__form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      {(signIn || forgot) && <div className="admin-developer-auth__field">
        <label htmlFor="admin-auth-email">Email address</label>
        <input id="admin-auth-email" type="email" autoComplete={signIn ? "username" : "email"} placeholder="name@example.com"
          required value={email} onChange={(event) => { setEmail(event.target.value); setError(""); setNotice(""); }} disabled={busy} />
      </div>}
      {(signIn || reset) && <div className="admin-developer-auth__field">
        <label htmlFor="admin-auth-password">{reset ? "New password" : "Password"}</label>
        <div className="admin-developer-auth__input-action">
          <input id="admin-auth-password" type={showPassword ? "text" : "password"} autoComplete={reset ? "new-password" : "current-password"}
            placeholder={reset ? "At least 12 characters" : "Enter your password"} minLength={reset ? 12 : 1} required
            value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} disabled={busy} />
          <PasswordVisibilityButton inputId="admin-auth-password" label={reset ? "new password" : "password"}
            visible={showPassword} disabled={busy} onToggle={() => setShowPassword((value) => !value)} />
        </div>
      </div>}
      {reset && <div className="admin-developer-auth__field">
        <label htmlFor="admin-auth-confirm-password">Confirm new password</label>
        <div className="admin-developer-auth__input-action">
          <input id="admin-auth-confirm-password" type={showConfirmation ? "text" : "password"} autoComplete="new-password"
            placeholder="Re-enter your password" minLength={12} required value={confirmation}
            onChange={(event) => { setConfirmation(event.target.value); setError(""); }} disabled={busy} />
          <PasswordVisibilityButton inputId="admin-auth-confirm-password" label="password confirmation"
            visible={showConfirmation} disabled={busy} onToggle={() => setShowConfirmation((value) => !value)} />
        </div>
      </div>}
      {signIn && <div className="admin-developer-auth__field">
        <label htmlFor="admin-auth-totp">Authenticator code</label>
        <input id="admin-auth-totp" inputMode="numeric" autoComplete="one-time-code" placeholder="Six-digit code"
          pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => { setCode(event.target.value.replace(/\D/g, "")); setError(""); }}
          aria-describedby="admin-mfa-help" disabled={busy} />
        <p id="admin-mfa-help">Use the current code from your enrolled authenticator.</p>
      </div>}
      {emailChallenge && <AdminEmailCode key={codeVersion} onChange={(next) => { setCode(next); setError(""); }} disabled={busy} invalid={!!error} />}
      <button className="admin-developer-auth__button" type="submit" disabled={busy || (forgot && !!notice)}>
        {busy && <LoaderCircle className="admin-developer-auth__spinner" size={16} aria-hidden="true" />}
        {busy ? "Please wait…" : forgot ? "Send recovery instructions" : reset ? "Update password" : emailChallenge ? "Verify and sign in" : "Sign in to administration"}
      </button>
      {signIn && <button type="button" className="admin-developer-auth__link" disabled={busy} onClick={() => changeView("forgot-password")}>Forgot your password?</button>}
      {emailChallenge && <button type="button" className="admin-developer-auth__link" disabled={busy || cooldown > 0} onClick={() => void resend()}>
        {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
      </button>}
    </form>}
    {signIn && <div className="admin-developer-auth__connected">
      <button type="button" className="admin-developer-auth__link" disabled={busy} onClick={onSignedIn}>I already signed in · check session</button>
    </div>}
  </>;
}
