import { useState } from "react";
import { ArrowDownLeft, RefreshCw, Search, X } from "lucide-react";
import { formatMoney, formatStatus, formatTimestamp } from "./format";
import { parseTransaction, parseTransactions } from "./transactionContract";
import { useAdminResource } from "./useAdminResource";
import "./operations-workspace.css";

const views = {
  transactions: { title: "All transactions", channel: "", failures: false },
  "transactions-c2b": { title: "C2B transactions", channel: "C2B", failures: false },
  "transactions-b2c": { title: "B2C transactions", channel: "B2C", failures: false },
  "transactions-b2b": { title: "B2B transactions", channel: "B2B", failures: false },
  "transactions-stk": { title: "STK Push records", channel: "STK_PUSH", failures: false },
  "transactions-failed": { title: "Failed transactions", channel: "", failures: true },
  "transactions-reversals": { title: "Reversal records", channel: "REVERSAL", failures: false },
};
export type TransactionView = keyof typeof views;
export default function TransactionManagement({ view, token, refreshKey, onNavigate }: { view: TransactionView; token: string; refreshKey: number; onNavigate: (page: TransactionView) => void }) {
  const config = views[view];
  const [search, setSearch] = useState("");
  const [tenant, setTenant] = useState("");
  const [status, setStatus] = useState("");
  const [filters, setFilters] = useState({ search: "", tenant: "", status: "" });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const params = new URLSearchParams({ search: filters.search, tenant_id: filters.tenant, status: filters.status,
    channel: config.channel, failures: String(config.failures), offset: String(offset), limit: "25" });
  const register = useAdminResource(`/api/v1/admin/transactions?${params}`, token, refreshKey, parseTransactions);
  const detail = useAdminResource(selected ? `/api/v1/admin/transactions/${encodeURIComponent(selected)}` : null, token, refreshKey, parseTransaction);
  const row = detail.data;
  return <div className="operations-workspace">
    <header className="operations-heading"><div><h1>{config.title}</h1><p>Trace transaction processing across businesses, from intake to reconciliation.</p></div><button className="button button--secondary" disabled={register.loading} onClick={() => { register.retry(); detail.retry(); }}><RefreshCw size={16} aria-hidden="true" />Refresh</button></header>
    <nav className="workspace-view-tabs" aria-label="Transaction views">{(Object.keys(views) as TransactionView[]).map(key => <button type="button" key={key} aria-current={key === view ? "page" : undefined} onClick={() => onNavigate(key)}>{key === "transactions" ? "All activity" : key === "transactions-failed" ? "Failed" : key === "transactions-reversals" ? "Reversals" : views[key].channel.replace("_", " ")}</button>)}</nav>
    <form className="operations-controls" onSubmit={event => { event.preventDefault(); setFilters({ search: search.trim(), tenant: tenant.trim(), status }); setOffset(0); setSelected(null); }}>
      <label>Transaction reference<input type="search" value={search} maxLength={120} onChange={event => setSearch(event.target.value)} placeholder="Receipt or provider reference" /></label>
      <label>Tenant ID<input value={tenant} maxLength={128} onChange={event => setTenant(event.target.value)} placeholder="All tenants" /></label>
      {!config.failures && <label>Processing status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{["RECEIVED", "VALIDATED", "PROCESSING", "RECONCILING", "RECONCILED", "FAILED", "REJECTED"].map(value => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label>}
      <button className="button button--secondary"><Search size={16} aria-hidden="true" />Apply filters</button>
    </form>
    {register.error && <section className="state-card state-card--error" role="alert"><div><h2>Transactions unavailable</h2><p>{register.error}</p><button className="button button--secondary" onClick={register.retry}>Try again</button></div></section>}
    {register.loading && <p role="status">Loading transactions…</p>}
    {register.data && <section className="operations-panel"><header><h2>Transaction register</h2><span>{register.data.total.toLocaleString("en-KE")} records</span></header>
      {!register.data.items.length ? <div className="operations-empty"><ArrowDownLeft aria-hidden="true" /><p>No recorded transactions match these filters.</p></div> : <div className="table-wrap"><table className="data-table"><caption className="visually-hidden">{config.title}</caption><thead><tr>{["Reference", "Tenant", "Channel", "Amount", "Status", "Received", "Details"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{register.data.items.map(item => <tr key={item.id}>
        <td><strong>{item.reference}</strong><small className="mpesa-secondary">{item.source}</small></td><td>{item.tenant_id}</td><td>{item.channel === "UNCLASSIFIED" ? "Not identified" : item.channel}</td><td className="transaction-amount">{formatMoney(item.amount, item.currency)}</td><td>{formatStatus(item.status)}</td><td>{formatTimestamp(item.ingested_at)}</td><td><button className="button button--secondary" aria-label={`Inspect ${item.reference}`} aria-expanded={selected === item.id} onClick={() => setSelected(item.id)}>Inspect</button></td>
      </tr>)}</tbody></table></div>}
      <div className="operations-pagination"><span>{register.data.total ? `${offset + 1}–${offset + register.data.items.length} of ${register.data.total}` : "0 records"}</span><div><button className="button button--secondary" disabled={offset === 0} onClick={() => { setOffset(Math.max(0, offset - 25)); setSelected(null); }}>Previous</button><button className="button button--secondary" disabled={offset + 25 >= register.data.total} onClick={() => { setOffset(offset + 25); setSelected(null); }}>Next</button></div></div>
    </section>}
    {selected && <section className="operations-panel"><header><h2>Transaction evidence</h2><button className="icon-button" aria-label="Close transaction details" onClick={() => setSelected(null)}><X size={18} aria-hidden="true" /></button></header>
      {detail.loading && <p role="status">Loading transaction history…</p>}
      {detail.error && <div role="alert"><p>{detail.error}</p><button className="button button--secondary" onClick={detail.retry}>Retry details</button></div>}
      {row && <><div className="transaction-detail-summary"><div><h3>{row.reference}</h3><p>{row.organization_id} · {row.tenant_id}</p></div><strong>{formatMoney(row.amount, row.currency)}</strong></div>
        <dl className="mpesa-facts"><div><dt>Provider reference</dt><dd>{row.provider_reference}</dd></div><div><dt>Processing</dt><dd>{formatStatus(row.status)}</dd></div><div><dt>Lifecycle</dt><dd>{formatStatus(row.lifecycle_stage)}</dd></div><div><dt>Received</dt><dd>{formatTimestamp(row.ingested_at)}</dd></div></dl>
        <h3>Lifecycle history</h3>{row.events.length ? <ol className="transaction-timeline">{row.events.map(event => <li key={event.id}><strong>{formatStatus(event.event_type)}</strong><span>{event.from_state ? `${formatStatus(event.from_state)} → ` : ""}{formatStatus(event.to_state)}</span><time dateTime={event.created_at ?? undefined}>{formatTimestamp(event.created_at)}</time></li>)}</ol> : <p>No lifecycle events have been recorded.</p>}
        {row.events.length === row.history_limit && <p>Showing the latest {row.history_limit} events.</p>}
      </>}
    </section>}
    <aside className="operations-note"><h2>Reading the register</h2><p>Amounts retain their recorded currency and decimal precision. Processing success does not prove settlement. Channel views use explicit source evidence; ambiguous records remain in All transactions. STK, B2C, B2B and reversal views show historical records only.</p></aside>
  </div>;
}
