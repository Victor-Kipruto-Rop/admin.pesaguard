import { useEffect, useState, type FormEvent } from "react";
import { adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import "./developer-operations.css";

type Resource = "organizations" | "projects" | "credentials" | "support-tickets";
type Item = Record<string, unknown>;
type Directory = { items: Item[]; page: number; pageSize: number; totalElements: number; totalPages: number };

const views: { id: Resource; label: string; description: string; columns: [string, string][] }[] = [
  { id: "organizations", label: "Organizations", description: "Independent developer workspaces and their verification state.", columns: [["name", "Organization"], ["slug", "Slug"], ["status", "Status"], ["createdAt", "Created"]] },
  { id: "projects", label: "Projects", description: "Projects owned by developer organizations.", columns: [["name", "Project"], ["organizationId", "Organization ID"], ["status", "Status"], ["createdAt", "Created"]] },
  { id: "credentials", label: "API credentials", description: "Prefixes and status only. Secret values stay in the developer service.", columns: [["name", "Credential"], ["keyPrefix", "Prefix"], ["status", "Status"], ["lastUsedAt", "Last used"]] },
  { id: "support-tickets", label: "Support", description: "Requests submitted through the developer platform.", columns: [["subject", "Subject"], ["priority", "Priority"], ["status", "Status"], ["createdAt", "Created"]] },
];

function parseDirectory(value: unknown): Directory {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The developer directory returned invalid data.");
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.items) || !data.items.every(item => item && typeof item === "object" && !Array.isArray(item))
    || !["page", "pageSize", "totalElements", "totalPages"].every(key => Number.isSafeInteger(data[key]) && (data[key] as number) >= 0)) {
    throw new Error("The developer directory returned invalid data.");
  }
  return data as Directory;
}

function cell(item: Item, field: string): string {
  const value = item[field];
  if (field.endsWith("At")) return formatTimestamp(value);
  if (value == null || value === "") return "—";
  return field === "status" || field === "priority" ? formatStatus(value) : String(value);
}

export default function DeveloperOperations({ token, refreshKey, isDevelopmentPreview }: {
  token: string;
  refreshKey: number;
  isDevelopmentPreview: boolean;
}) {
  const [resource, setResource] = useState<Resource>("organizations");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Directory | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const view = views.find(item => item.id === resource)!;

  async function resolveTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^SUP-[A-F0-9]{16}$/.test(selectedTicket) || !resolutionNote.trim() || !actionReason.trim()) return;
    setActionBusy(true);
    setActionError("");
    try {
      await adminMutation(`/api/v1/admin/developer/support-tickets/${selectedTicket}/resolve`, token,
        { note: resolutionNote.trim(), reason: actionReason.trim() });
      setSelectedTicket("");
      setResolutionNote("");
      setActionReason("");
      setRetry(value => value + 1);
    } catch {
      setActionError("The ticket could not be resolved. Confirm its current status and retry.");
    } finally {
      setActionBusy(false);
    }
  }

  useEffect(() => {
    if (isDevelopmentPreview) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(null);
    void adminRequest<unknown>(`/api/v1/admin/developer/${resource}?page=${page}&pageSize=25`, token, controller.signal)
      .then(value => { if (!controller.signal.aborted) setResult(parseDirectory(value)); })
      .catch(() => { if (!controller.signal.aborted) setError("Developer operations could not be loaded. Retry when the service is available."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, resource, page, refreshKey, retry, isDevelopmentPreview]);

  return <section className="developer-operations" aria-labelledby="developer-operations-title">
    <header className="developer-operations__header">
      <div><p className="developer-operations__eyebrow">Independent platform · operator view</p><h1 id="developer-operations-title">Developer platform</h1><p>Review developer workspaces, projects, credentials, and support from one authorized console.</p></div>
      <a href="https://developers.pesaguard.co.ke" target="_blank" rel="noreferrer">Open developer portal</a>
    </header>
    <div className="developer-operations__tabs" role="tablist" aria-label="Developer resources">
      {views.map(item => <button key={item.id} type="button" role="tab" aria-selected={resource === item.id} onClick={() => { setResource(item.id); setPage(0); }}>{item.label}</button>)}
    </div>
    <section className="developer-operations__panel" role="tabpanel">
      <div className="developer-operations__panel-heading"><div><h2>{view.label}</h2><p>{view.description}</p></div><button type="button" onClick={() => setRetry(value => value + 1)} disabled={loading || isDevelopmentPreview}>Refresh</button></div>
      {isDevelopmentPreview ? <p role="status">Sign in with a verified platform administrator account to view developer operations.</p>
        : error ? <div role="alert"><p>{error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></div>
        : loading ? <p role="status">Loading developer {view.label.toLowerCase()}…</p>
        : result && result.items.length === 0 ? <p role="status">No {view.label.toLowerCase()} records yet.</p>
        : result ? <><div className="developer-operations__table-wrap"><table><caption className="visually-hidden">{view.label} from the developer platform</caption><thead><tr>{view.columns.map(([, label]) => <th key={label} scope="col">{label}</th>)}{resource === "support-tickets" && <th scope="col">Action</th>}</tr></thead><tbody>{result.items.map((item, index) => <tr key={String(item.id ?? index)}>{view.columns.map(([field]) => <td key={field}>{cell(item, field)}</td>)}{resource === "support-tickets" && <td>{item.status === "OPEN" && typeof item.id === "string" && /^SUP-[A-F0-9]{16}$/.test(item.id) && <button type="button" onClick={() => { setSelectedTicket(item.id as string); setActionError(""); }}>Resolve</button>}</td>}</tr>)}</tbody></table></div><footer><span>{result.totalElements} total</span><div><button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page + 1} of {Math.max(1, result.totalPages)}</span><button type="button" disabled={page + 1 >= result.totalPages} onClick={() => setPage(value => value + 1)}>Next</button></div></footer></> : null}
      {resource === "support-tickets" && selectedTicket && <form className="developer-operations__action" onSubmit={event => void resolveTicket(event)}>
        <h3>Resolve {selectedTicket}</h3>
        <label htmlFor="developer-resolution-note">Resolution sent to the developer</label>
        <textarea id="developer-resolution-note" required maxLength={1000} value={resolutionNote} onChange={event => setResolutionNote(event.target.value)} />
        <label htmlFor="developer-action-reason">Internal action reason</label>
        <textarea id="developer-action-reason" required maxLength={500} value={actionReason} onChange={event => setActionReason(event.target.value)} />
        {actionError && <p role="alert">{actionError}</p>}
        <div><button type="button" onClick={() => setSelectedTicket("")} disabled={actionBusy}>Cancel</button><button type="submit" disabled={actionBusy || !resolutionNote.trim() || !actionReason.trim()}>{actionBusy ? "Resolving…" : "Resolve ticket"}</button></div>
      </form>}
    </section>
  </section>;
}
