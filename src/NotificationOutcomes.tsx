import { useRef, useState } from "react";
import { ClipboardCheck, RefreshCw } from "lucide-react";
import { adminMutation } from "./api";
import { adminFailure, useAdminResource } from "./useAdminResource";
import { parseOutcomes, type OutcomeRow } from "./notificationContract";
import { formatStatus, formatTimestamp } from "./format";

type Review = { row: OutcomeRow; action: "keep_unresolved" | "close_investigation"; key: string };

export function NotificationOutcomes({ token, isDevelopmentPreview, refreshKey }: { token: string; isDevelopmentPreview: boolean; refreshKey: number }) {
  const resource = useAdminResource(isDevelopmentPreview ? null : "/api/v1/communications/provider-outcomes/unresolved", token, refreshKey, parseOutcomes);
  const [review, setReview] = useState<Review | null>(null);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const saving = useRef(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const begin = (row: OutcomeRow, action: Review["action"]) => {
    setReview({ row, action, key: crypto.randomUUID() });
    setReason(""); setEvidence(""); setFeedback(null); setSubmitted(false);
    requestAnimationFrame(() => reasonInput.current?.focus());
  };
  const valid = reason.trim().length >= 10 && /^[A-Za-z0-9._:/-]{3,200}$/.test(evidence.trim());
  const resolve = async () => {
    if (!review || !valid || saving.current || isDevelopmentPreview) return;
    saving.current = true; setBusy(true); setSubmitted(true); setFeedback(null);
    try {
      await adminMutation(`/api/v1/communications/provider-outcomes/${encodeURIComponent(review.row.notification_id)}/resolve`, token, {
        action: review.action, reason: reason.trim(), evidence_reference: evidence.trim(),
        provider_message_id: review.row.provider_message_id, idempotency_key: review.key, confirm: false,
      }, { idempotencyKey: review.key });
      setFeedback({ error: false, message: "Review saved. Provider delivery status has not been changed." });
      setReview(null); resource.retry();
    } catch (error) {
      setFeedback({ error: true, message: adminFailure(error) });
    } finally { saving.current = false; setBusy(false); }
  };
  return <div className="operations-workspace">
    <header className="operations-heading"><div><h1>Notification provider outcomes</h1><p>Investigate uncertain deliveries and record the evidence behind each decision.</p></div>
      <button type="button" className="button button--secondary" disabled={resource.loading || busy || isDevelopmentPreview} onClick={resource.retry}><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
    </header>
    <section className="panel" aria-label="Unresolved notification deliveries" aria-busy={resource.loading}>
      <div className="panel-heading"><div><h2>Delivery review queue</h2><p>Up to 500 oldest unresolved outcomes. Provider acceptance does not establish delivery.</p></div><ClipboardCheck size={20} aria-hidden="true" /></div>
      {feedback && <p className={feedback.error ? "inline-error" : "onboarding-success"} role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      {review && <form className="outcome-review" onSubmit={event => { event.preventDefault(); void resolve(); }}>
        <h3>{review.action === "close_investigation" ? "Close investigation" : "Keep outcome unresolved"}</h3>
        <p>Notification {review.row.notification_id}. This records an investigation decision; it does not confirm delivery.</p>
        <label>Review reason<textarea ref={reasonInput} value={reason} onChange={event => setReason(event.target.value)} minLength={10} maxLength={1000} required disabled={busy || submitted} /></label>
        <label>Evidence reference<input value={evidence} onChange={event => setEvidence(event.target.value)} aria-describedby="evidence-help" maxLength={200} required disabled={busy || submitted} /></label>
        <p id="evidence-help">Use a ticket or provider evidence identifier. Letters, numbers, periods, colons, slashes, underscores and hyphens are accepted. Do not enter secrets.</p>
        {submitted && !busy && <p>Retry sends the same review to avoid recording it twice.</p>}
        <div className="outcome-review__actions"><button className="button button--primary" disabled={!valid || busy}>{busy ? "Saving review…" : "Save review"}</button><button className="button button--secondary" type="button" disabled={busy} onClick={() => setReview(null)}>Cancel</button></div>
      </form>}
      {isDevelopmentPreview ? <p className="empty-inline">Sign in with a platform administrator account to review deliveries.</p>
        : resource.loading ? <p className="empty-inline" role="status">Loading delivery outcomes…</p>
        : resource.error ? <div className="state-card"><p role="alert">{resource.error}</p><button className="button button--secondary" onClick={resource.retry}>Retry</button></div>
        : <div className="table-wrap"><table className="data-table"><thead><tr><th>Notification</th><th>Recipient</th><th>Tenant</th><th>Attempts</th><th>Provider state</th><th>Created (UTC)</th><th>Review</th></tr></thead><tbody>
          {resource.data?.map(row => <tr key={row.notification_id}>
            <td><strong>{formatStatus(row.notification_type ?? "Notification")}</strong><br /><code>{row.notification_id}</code></td><td>{row.recipient}</td><td><code>{row.tenant_id}</code></td><td>{row.attempt_count}</td><td>{formatStatus(row.provider_outcome)}</td><td>{formatTimestamp(row.created_at)}</td>
            <td><div className="outcome-review__actions"><button className="secondary-button" disabled={busy} onClick={() => begin(row, "keep_unresolved")}>Keep unresolved</button><button className="secondary-button" disabled={busy} onClick={() => begin(row, "close_investigation")}>Close investigation</button></div></td>
          </tr>)}
          {resource.data?.length === 0 && <tr><td colSpan={7}>No unresolved provider outcomes.</td></tr>}
        </tbody></table></div>}
    </section>
  </div>;
}
