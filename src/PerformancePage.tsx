import { useEffect, useState } from "react";
import { Activity, Clock3, RefreshCw, Timer, Workflow } from "lucide-react";
import { AdminApiError, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import { parsePerformance, type PerformanceMetrics } from "./performanceContract";
import "./operations-workspace.css";

function Distribution({ title, values, empty }: { title: string; values: Record<string, number>; empty: string }) {
  const total = Object.values(values).reduce((sum, count) => sum + count, 0);
  return <section className="operations-panel">
    <header><h2>{title}</h2><span>{total.toLocaleString("en-KE")} records</span></header>
    {total === 0 ? <p className="operations-empty">{empty}</p> : <dl className="operations-distribution">
      {Object.entries(values).sort((a, b) => b[1] - a[1]).map(([status, count]) => <div key={status}>
        <dt>{formatStatus(status)}</dt><dd>{count.toLocaleString("en-KE")} <span>({Math.round(count / total * 100)}%)</span></dd>
        <meter min={0} max={total} value={count} aria-label={`${formatStatus(status)}: ${count} of ${total}`} />
      </div>)}
    </dl>}
  </section>;
}

export default function PerformancePage({ token, isDevelopmentPreview, refreshKey }: { token: string; isDevelopmentPreview: boolean; refreshKey: number }) {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<PerformanceMetrics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    if (isDevelopmentPreview) {
      setError("Sign in with a real administrator session to view processing metrics.");
      setLoading(false);
      return () => controller.abort();
    }
    void adminRequest<unknown>(`/api/v1/admin/performance?days=${days}`, token, controller.signal)
      .then((raw) => { if (!controller.signal.aborted) setData(parsePerformance(raw)); })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(failure instanceof AdminApiError && failure.status === 401
          ? "Your session has expired. Sign in again to view performance."
          : failure instanceof AdminApiError && failure.status === 403
            ? "A verified Super Admin session is required to view performance."
            : "Processing metrics could not be loaded. Check the API connection and try again.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, refresh, token, isDevelopmentPreview, refreshKey]);
  return <div className="operations-workspace">
    <header className="operations-heading">
      <div><h1>Performance metrics</h1><p>Reconciliation processing times and import outcomes across the platform.</p></div>
      <div className="operations-controls">
        <label>Reporting period<select value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select></label>
        <button className="button button--secondary" type="button" disabled={loading} onClick={() => setRefresh((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" />Refresh</button>
      </div>
    </header>
    {error && <section className="state-card state-card--error" role="alert"><div><h2>Metrics unavailable</h2><p>{error}</p><button className="button button--secondary" type="button" onClick={() => setRefresh((n) => n + 1)}>Try again</button></div></section>}
    {loading && <p className="operations-loading" role="status">Loading processing metrics…</p>}
    {data && <>
      <p className="operations-timestamp">{formatTimestamp(data.window_start)} to {formatTimestamp(data.as_of)}</p>
      <section className="operations-metrics" aria-label="Processing summary">
        {[
          { label: "Reconciliation records", value: data.reconciliation.records.toLocaleString("en-KE"), icon: Activity, hint: "Persisted decisions in this period" },
          { label: "Average processing time", value: data.reconciliation.average_ms === null ? "No measurements" : `${data.reconciliation.average_ms} ms`, icon: Clock3, hint: "Mean recorded reconciliation latency" },
          { label: "Longest processing time", value: data.reconciliation.maximum_ms === null ? "No measurements" : `${data.reconciliation.maximum_ms} ms`, icon: Timer, hint: "Maximum recorded reconciliation latency" },
          { label: "Imports created", value: Object.values(data.imports).reduce((sum, n) => sum + n, 0).toLocaleString("en-KE"), icon: Workflow, hint: "Current state of jobs created in this period" },
        ].map(({ label, value, icon: Icon, hint }) => <article key={label}><Icon size={20} aria-hidden="true" /><h2>{label}</h2><strong>{value}</strong><p>{hint}</p></article>)}
      </section>
      <div className="operations-columns">
        <Distribution title="Reconciliation outcomes" values={data.reconciliation.outcomes} empty="No reconciliation decisions were recorded in this period." />
        <Distribution title="Import outcomes" values={data.imports} empty="No file imports were created in this period." />
      </div>
      <aside className="operations-note"><h2>About these measurements</h2><p>Times cover reconciliation processing recorded by the engine. They do not measure browser response time, provider delivery, or settlement. Date ranges use UTC and include the current partial day.</p></aside>
    </>}
  </div>;
}
