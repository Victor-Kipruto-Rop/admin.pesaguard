import { useRef, useState, type FormEvent } from "react";
import { AdminApiError, adminMutation } from "./api";
import { formatStatus } from "./format";
import { useToast } from "./ToastNotifications";
import "./operations-workspace.css";

export default function OrganizationActions({ token, organizationId, status, disabled, onChanged }: {
  token: string; organizationId: string; status: string; disabled: boolean; onChanged: () => void;
}) {
  const allowed = status === "active" ? ["suspend", "deactivate", "terminate"]
    : ["suspended", "deactivated"].includes(status) ? ["reactivate", "terminate"] : [];
  const [action, setAction] = useState(allowed[0] ?? "");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const intent = useRef({ signature: "", key: "" });
  const { notifyError, notifySuccess } = useToast();
  const expected = `${action.toUpperCase()} ${organizationId}`;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (disabled || pending.current || !allowed.includes(action) || confirmation !== expected || !reason.trim()) return;
    const payload = { action, reason: reason.trim(), confirmation };
    const signature = JSON.stringify(payload);
    if (intent.current.signature !== signature) intent.current = { signature, key: crypto.randomUUID() };
    pending.current = true; setBusy(true);
    try {
      const result = await adminMutation<{ organization_id: string; status: string; email_notification_status: string }>(
        `/api/v1/auth/onboarding/admin/organizations/${encodeURIComponent(organizationId)}/lifecycle`, token, payload, { idempotencyKey: intent.current.key });
      const expectedStatus: Record<string, string> = { suspend: "suspended", deactivate: "deactivated", terminate: "terminated", reactivate: "active" };
      if (result.organization_id !== organizationId || result.status !== expectedStatus[action]) throw new Error("Invalid lifecycle response");
      notifySuccess(`Organization ${formatStatus(result.status).toLowerCase()}. ${result.email_notification_status === "queued" ? "The owner notification is queued; delivery is not confirmed." : "No owner notification was queued."}`, intent.current.key);
      intent.current = { signature: "", key: "" };
      onChanged();
    } catch (error) {
      notifyError(error instanceof AdminApiError && error.status > 0 && error.status < 500
        ? `The status change was not completed: ${error.message}. Refresh the organization before retrying.`
        : "The status change could not be confirmed. Refresh the organization to check its current state before retrying.", intent.current.key);
    } finally { pending.current = false; setBusy(false); }
  };
  return <section className="operations-panel">
    <header><h2>Organization access</h2><span>Audited lifecycle changes</span></header>
    {disabled ? <p>Sign in with a real administrator session to change organization access.</p>
      : !allowed.length ? <p>No access transition is available for an organization in {formatStatus(status).toLowerCase()} state.</p>
        : <form className="operations-action-form" onSubmit={(event) => void submit(event)}>
          <label>Action<select value={action} disabled={busy} onChange={(event) => { setAction(event.target.value); setConfirmation(""); }}>{allowed.map((value) => <option value={value} key={value}>{formatStatus(value)}</option>)}</select></label>
          <p>{action === "reactivate" ? "Reactivation requires an approved organization and a verified, active owner." : action === "terminate" ? "Termination revokes access and deactivates memberships. It cannot be reversed here. Records and audit evidence are retained." : "This restricts organization access and revokes affected user sessions. Membership records are retained."}</p>
          <label>Reason<textarea value={reason} maxLength={1000} rows={3} required disabled={busy} onChange={(event) => setReason(event.target.value)} /></label>
          <label>Type “{expected}” to confirm<input value={confirmation} autoComplete="off" disabled={busy} onChange={(event) => setConfirmation(event.target.value)} /></label>
          <button className={`button ${action === "reactivate" ? "button--primary" : "button--danger"}`} type="submit" disabled={busy || confirmation !== expected || !reason.trim()}>{busy ? "Updating organization…" : `${formatStatus(action)} organization`}</button>
        </form>}
  </section>;
}
