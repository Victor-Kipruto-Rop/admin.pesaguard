import { useEffect, useState } from "react";
import { adminMutation, adminRequest } from "./api";

type OutcomeRow = {
  notification_id: string;
  notification_type: string | null;
  recipient: string;
  tenant_id: string;
  created_at: string;
  attempt_count: number;
  provider_outcome: string;
  provider_status: string;
  provider_message_id: string | null;
  reconciliation_status: string;
  age_seconds: number;
};

export function NotificationOutcomes({
  token,
  isDevelopmentPreview,
}: {
  token: string;
  isDevelopmentPreview: boolean;
}) {
  const [rows, setRows] = useState<OutcomeRow[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = async () => {
    if (isDevelopmentPreview) return;
    try {
      const payload = await adminRequest<{ items: OutcomeRow[] }>(
        "/api/v1/communications/provider-outcomes/unresolved",
        token,
      );
      setRows(payload.items);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load unresolved outcomes.");
    }
  };

  useEffect(() => {
    void load();
  }, [token, isDevelopmentPreview]);

  const resolve = async (row: OutcomeRow, action: "keep_unresolved" | "close_investigation") => {
    if (isDevelopmentPreview) return;
    setBusyId(row.notification_id);
    try {
      await adminMutation(
        `/api/v1/communications/provider-outcomes/${encodeURIComponent(row.notification_id)}/resolve`,
        token,
        {
          action,
          reason: "Platform operator reviewed the provider and webhook evidence.",
          evidence_reference: `operator-review:${row.notification_id}`,
          provider_message_id: row.provider_message_id,
          idempotency_key: `resolution-${row.notification_id}-${action}`,
          confirm: false,
        },
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Resolution failed.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="panel" aria-labelledby="notification-outcomes-title">
      <div className="panel-heading">
        <div>
          <h1 id="notification-outcomes-title">Notification provider outcomes</h1>
          <p>Review unknown outcomes using provider and signed webhook evidence. No secrets are displayed.</p>
        </div>
        <button type="button" className="secondary-button" onClick={() => void load()}>Refresh</button>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {isDevelopmentPreview && <div className="error-banner">Live resolution requires a real platform administrator session.</div>}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Notification</th>
              <th>Type</th>
              <th>Recipient</th>
              <th>Tenant</th>
              <th>Attempts</th>
              <th>Provider state</th>
              <th>Age</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.notification_id}>
                <td><code>{row.notification_id}</code></td>
                <td>{row.notification_type ?? "unknown"}</td>
                <td>{row.recipient}</td>
                <td><code>{row.tenant_id}</code></td>
                <td>{row.attempt_count}</td>
                <td>{row.provider_outcome}</td>
                <td>{Math.floor(row.age_seconds / 60)}m</td>
                <td>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busyId === row.notification_id}
                    onClick={() => void resolve(row, "keep_unresolved")}
                  >
                    Keep unresolved
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busyId === row.notification_id}
                    onClick={() => void resolve(row, "close_investigation")}
                  >
                    Close
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={8}>No unresolved provider outcomes.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
