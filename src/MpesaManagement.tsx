import { useToastOutcome, useToast } from "./ToastNotifications";
import { useEffect, useRef, useState } from "react";
import { Cable, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { AdminApiError, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import { parseMpesaPage, type MpesaConnection, type MpesaPage } from "./mpesaContract";
import "./operations-workspace.css";

export type MpesaView = "mpesa-connections" | "mpesa-credentials" | "mpesa-health" | "mpesa-callbacks";
const titles: Record<MpesaView, string> = {
  "mpesa-connections": "Daraja connections", "mpesa-credentials": "API credentials",
  "mpesa-health": "Integration health", "mpesa-callbacks": "Callback configuration",
};
function failureMessage(error: unknown): string {
  if (error instanceof AdminApiError && error.status === 401) return "Your session has expired. Sign in again.";
  if (error instanceof AdminApiError && error.status === 403) return "A verified Super Admin session is required.";
  if (error instanceof AdminApiError && error.status === 409) return "The integration state changed or C2B verification is incomplete. Refresh before trying again.";
  return "The request could not be completed. Check the API connection and try again.";
}
function C2bControl({ connection, token, onSaved }: { connection: MpesaConnection; token: string; onSaved: () => void }) {
  const service = connection.services.find(item => item.code === "C2B");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  useToastOutcome({ error: feedback });
  const { notifySuccess } = useToast();
  const pending = useRef(false);
  const intent = useRef({ signature: "", key: "" });
  if (!service) return <p>C2B has not been configured for this connection.</p>;
  const enabled = !service.enabled;
  const canEnable = service.configuration_status === "CONFIGURED" && service.authorization_status === "VERIFIED" && service.verification_status === "VERIFIED";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || !confirmed || reason.trim().length < 10) return;
    pending.current = true; setBusy(true); setFeedback("");
    const signature = JSON.stringify({ id: connection.id, enabled, reason: reason.trim() });
    if (intent.current.signature !== signature) intent.current = { signature, key: crypto.randomUUID() };
    try {
      const result = await adminMutation<{ integration_id: string; enabled: boolean }>(`/api/v1/admin/mpesa/integrations/${encodeURIComponent(connection.id)}/c2b`, token,
        { enabled, reason: reason.trim() }, { idempotencyKey: intent.current.key });
      if (result.integration_id !== connection.id || result.enabled !== enabled) throw new Error("Invalid action response");
      notifySuccess("C2B configuration updated.");
      onSaved();
    } catch (error) { setFeedback(failureMessage(error)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <form className="operations-action" onSubmit={submit}>
    <h3>{enabled ? "Enable" : "Disable"} C2B service</h3>
    <p>{enabled ? "Enable the verified C2B service for this business." : "Disable the C2B service for this business. Historical transaction records remain available."}</p>
    {enabled && !canEnable ? <p>Configuration and provider authorization must be verified before enabling this service.</p> : <>
      <label>Reason<textarea value={reason} onChange={event => { setReason(event.target.value); setFeedback(""); }} minLength={10} maxLength={500} required disabled={busy} /></label>
      <label className="operations-confirmation"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />I confirm this change for {connection.organization_name} ({connection.environment}).</label>
      <button className={`button ${enabled ? "button--primary" : "button--danger"}`} type="submit" disabled={busy || !confirmed || reason.trim().length < 10}>{busy ? "Saving…" : `${enabled ? "Enable" : "Disable"} C2B`}</button>
    </>}
  </form>;
}
export default function MpesaManagement({ view, token, refreshKey }: { view: MpesaView; token: string; refreshKey: number }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [environment, setEnvironment] = useState("");
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<MpesaPage | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setData(null);
    const params = new URLSearchParams({ search: query, environment, limit: "25", offset: String(offset) });
    void adminRequest<unknown>(`/api/v1/admin/mpesa/integrations?${params}`, token, controller.signal)
      .then(raw => { if (!controller.signal.aborted) setData(parseMpesaPage(raw)); })
      .catch(failure => { if (!controller.signal.aborted) setError(failureMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, environment, offset, refresh, refreshKey, token]);
  const connection = data?.items.find(item => item.id === selected);
  return <div className="operations-workspace">
    <header className="operations-heading"><div><h1>{titles[view]}</h1><p>M-Pesa connections across businesses, with separate sandbox and production records.</p></div>
      <button className="button button--secondary" disabled={loading} onClick={() => { setSaved(false); setRefresh(n => n + 1); }}><RefreshCw size={16} aria-hidden="true" />Refresh</button></header>
    <form className="operations-controls" onSubmit={event => { event.preventDefault(); setQuery(search.trim()); setOffset(0); setSelected(null); setSaved(false); }}>
      <label>Find a connection<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Business, tenant or connection ID" maxLength={128} /></label>
      <label>Environment<select value={environment} onChange={event => { setEnvironment(event.target.value); setOffset(0); setSelected(null); setSaved(false); }}><option value="">All environments</option><option value="sandbox">Sandbox</option><option value="production">Production</option></select></label>
      <button className="button button--secondary" type="submit"><Search size={16} aria-hidden="true" />Search</button>
    </form>
    {saved && !error && <p className="operations-note" role="status">C2B service state saved and audited.</p>}
    {error && <section className="state-card state-card--error" role="alert"><div><h2>Connections unavailable</h2><p>{error}</p><button className="button button--secondary" onClick={() => setRefresh(n => n + 1)}>Try again</button></div></section>}
    {loading && <p role="status">Loading M-Pesa connections…</p>}
    {data && <section className="operations-panel"><header><h2><Cable size={18} aria-hidden="true" /> Connection register</h2><span>{data.total} connections</span></header>
      {data.items.length === 0 ? <p className="operations-empty">No M-Pesa connections match these filters.</p> : <div className="table-wrap"><table className="data-table"><caption className="visually-hidden">M-Pesa connection register</caption><thead><tr><th scope="col">Business</th><th scope="col">Environment</th><th scope="col">Account</th><th scope="col">{view === "mpesa-credentials" ? "Credentials" : view === "mpesa-callbacks" ? "Callbacks" : "Connection"}</th><th scope="col">Details</th></tr></thead><tbody>
        {data.items.map(item => <tr key={item.id}><td><strong>{item.organization_name}</strong><small className="mpesa-secondary">{item.tenant_id}</small></td><td>{formatStatus(item.environment)}</td><td>{formatStatus(item.account_type)}<small className="mpesa-secondary">{item.shortcode_masked}</small></td><td>{view === "mpesa-credentials" ? `Version ${item.credential_version}` : view === "mpesa-callbacks" ? `${item.callbacks.length} endpoints` : formatStatus(item.connection_status)}</td><td><button className="button button--secondary" aria-expanded={selected === item.id} aria-label={`${selected === item.id ? "Close" : "Inspect"} ${item.organization_name}`} onClick={() => { setSelected(selected === item.id ? null : item.id); setSaved(false); }}>{selected === item.id ? "Close" : "Inspect"}</button></td></tr>)}
      </tbody></table></div>}
      <div className="operations-pagination"><span>{data.total ? `${offset + 1}–${offset + data.items.length} of ${data.total}` : "0 connections"}</span><button className="button button--secondary" disabled={offset === 0} onClick={() => { setOffset(Math.max(0, offset - 25)); setSelected(null); }}>Previous</button><button className="button button--secondary" disabled={offset + data.items.length >= data.total} onClick={() => { setOffset(offset + 25); setSelected(null); }}>Next</button></div>
    </section>}
    {connection && <section className="operations-panel"><header><div><h2>{connection.organization_name}</h2><p>{formatStatus(connection.environment)} · {connection.shortcode_masked}</p></div><ShieldCheck size={22} aria-hidden="true" /></header>
      {view === "mpesa-credentials" ? <><dl className="mpesa-facts">{Object.entries(connection.credentials).map(([key, present]) => <div key={key}><dt>{formatStatus(key)}</dt><dd>{present ? "Stored encrypted" : "Not configured"}</dd></div>)}</dl><p>Credential version {connection.credential_version}. Secrets are never returned to the admin browser. Credential replacement is managed through the business’s integration configuration.</p></>
        : view === "mpesa-callbacks" ? <><p>Registered endpoint states and latest receipt times. Callback addresses are hidden because they may contain authentication material.</p>{connection.callbacks.length ? <dl className="mpesa-facts">{connection.callbacks.map(callback => <div key={callback.id}><dt>{callback.service_code} · {formatStatus(callback.callback_type)}</dt><dd>{formatStatus(callback.status)}<small className="mpesa-secondary">Last received: {formatTimestamp(callback.last_received_at)}</small></dd></div>)}</dl> : <p>No callback endpoints are configured.</p>}</>
        : <><dl className="mpesa-facts"><div><dt>Connection</dt><dd>{formatStatus(connection.connection_status)}</dd></div><div><dt>Last connection check</dt><dd>{formatTimestamp(connection.connection_checked_at)}</dd></div><div><dt>Provider health</dt><dd>{formatStatus(connection.health_status)}</dd></div></dl>
          {connection.services.map(service => <div className="mpesa-service" key={service.code}><h3>{formatStatus(service.code)}</h3><dl className="mpesa-facts"><div><dt>Configuration</dt><dd>{formatStatus(service.configuration_status)}</dd></div><div><dt>Authorization</dt><dd>{formatStatus(service.authorization_status)}</dd></div><div><dt>Verification</dt><dd>{formatStatus(service.verification_status)}</dd></div><div><dt>Operation</dt><dd>{formatStatus(service.operational_status)}</dd></div><div><dt>Last verification</dt><dd>{formatTimestamp(service.last_verified_at)}</dd></div><div><dt>Last callback</dt><dd>{formatTimestamp(service.last_callback_at)}</dd></div></dl></div>)}
          {view === "mpesa-connections" && <C2bControl key={`${connection.id}-${connection.services.find(s => s.code === "C2B")?.enabled}`} connection={connection} token={token} onSaved={() => { setSaved(true); setRefresh(n => n + 1); }} />}</>}
    </section>}
    <aside className="operations-note"><h2>Connection evidence</h2><p>Health and verification reflect the most recent recorded checks. A registered callback does not prove payment settlement. PesaGuard records and reconciles C2B transactions; this console does not initiate payments.</p></aside>
  </div>;
}
