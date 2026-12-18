import { useEffect, useRef, useState, type FormEvent } from "react";
import { RefreshCw, Search, ShieldCheck, UsersRound } from "lucide-react";
import { AdminApiError, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import { useToast } from "./ToastNotifications";
import { assertAccountTransitionReceipt, availableAccountActions, parseManagedRoles, parseUserDirectory, type AccountAction, type ManagedRole, type ManagedUser, type UserDirectory } from "./userManagementContract";
import "./operations-workspace.css";

function failureMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again.";
    if (error.status === 403) return "A verified Super Admin session is required.";
    if (error.status === 0 || error.status >= 500) return "The API is unavailable. Try again when the connection is restored.";
    return error.message;
  }
  return "The response could not be validated. Refresh and try again.";
}

export function RolesPage({ token, refreshKey }: { token: string; refreshKey: number }) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("all");
  const [roles, setRoles] = useState<ManagedRole[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(""); setRoles(null);
    void adminRequest<unknown>("/api/v1/admin/roles", token, controller.signal).then(parseManagedRoles)
      .then((data) => { if (!controller.signal.aborted) setRoles(data); })
      .catch((error) => { if (!controller.signal.aborted) setError(failureMessage(error)); });
    return () => controller.abort();
  }, [token, retry, refreshKey]);
  const query = search.trim().toLowerCase();
  const visibleRoles = roles?.filter(role => (scope === "all" || role.scope === scope)
    && (!query || role.name.toLowerCase().includes(query) || role.permissions.some(permission => permission.toLowerCase().includes(query))));
  return <div className="operations-workspace">
    <header className="operations-heading"><div><h1>Roles & permissions</h1><p>The permissions enforced by PesaGuard for each canonical role.</p></div>
      <button className="button button--secondary" type="button" onClick={() => setRetry((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" />Refresh</button></header>
    <div className="role-directory-tools"><label>Find a role or permission<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search access permissions" /></label><label>Access scope<select value={scope} onChange={event => setScope(event.target.value)}><option value="all">All scopes</option><option value="platform">Platform</option><option value="tenant">Tenant</option></select></label>{roles && <span>{visibleRoles?.length} of {roles.length} roles</span>}</div>
    {error ? <section className="state-card" role="alert"><p>{error}</p><button type="button" className="button button--secondary" onClick={() => setRetry((n) => n + 1)}>Try again</button></section>
      : !roles ? <p role="status">Loading permissions…</p> : <div className="operations-columns">{visibleRoles?.length === 0 && <p className="operations-empty">No roles match these filters.</p>}{visibleRoles?.map((role) => <section className={`operations-panel role-card role-card--${role.scope}`} key={role.name}>
        <header><h2><ShieldCheck size={18} aria-hidden="true" /> {formatStatus(role.name)}</h2><span>{role.scope === "platform" ? "Across tenants" : "Within one tenant"}</span></header>
        <p className="role-card__count"><strong>{role.permissions.length}</strong> granted permissions</p><ul className="permission-list">{role.permissions.map((permission) => <li key={permission}><code>{permission}</code></li>)}</ul>
      </section>)}</div>}
    <aside className="operations-note"><h2>Role boundaries</h2><p>Custom roles are disabled. Tenant administrators cannot grant platform authority. Super Admin access requires explicit provisioning and a verified MFA session.</p></aside>
  </div>;
}

export function UserManagement({ token, administrators = false, currentUserId, refreshKey }: { token: string; administrators?: boolean; currentUserId: string; refreshKey: number }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState({ search: "", status: "" });
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<UserDirectory | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<ManagedUser | null>(null);
  const [action, setAction] = useState<AccountAction>("suspend");
  const [reason, setReason] = useState("administrative_review");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const intent = useRef({ signature: "", key: "" });
  const { notifySuccess, notifyError } = useToast();
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(""); setSelected(null);
    const params = new URLSearchParams({ ...query, administrators: String(administrators), limit: "25", offset: String(offset) });
    if (!query.status) params.delete("status");
    void adminRequest<unknown>(`/api/v1/admin/users?${params}`, token, controller.signal).then(parseUserDirectory)
      .then((value) => { if (!controller.signal.aborted) setData(value); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failureMessage(failure)); });
    return () => controller.abort();
  }, [query, offset, retry, token, administrators, refreshKey]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !confirmed || inFlight.current || !availableAccountActions(selected, currentUserId).includes(action)) return;
    const paths: Record<AccountAction, string> = {
      suspend: `/api/v1/auth/admin/accounts/${encodeURIComponent(selected.tenant_id)}/${encodeURIComponent(selected.id)}/suspend`,
      disable: `/api/v1/auth/admin/accounts/${encodeURIComponent(selected.tenant_id)}/${encodeURIComponent(selected.id)}/disable`,
      restore: `/api/v1/auth/admin/accounts/${encodeURIComponent(selected.tenant_id)}/${encodeURIComponent(selected.id)}/restore`,
    };
    const path = paths[action];
    if (!path) return;
    const payload = { reason_category: reason };
    const signature = JSON.stringify([path, payload]);
    if (intent.current.signature !== signature) intent.current = { signature, key: crypto.randomUUID() };
    inFlight.current = true; setBusy(true);
    try {
      const result = await adminMutation<unknown>(path, token, payload, { idempotencyKey: intent.current.key });
      assertAccountTransitionReceipt(result, selected, action);
      notifySuccess("Account status updated. The change is recorded in the audit history.", intent.current.key);
      intent.current = { signature: "", key: "" };
      setSelected(null); setConfirmed(false); setRetry((n) => n + 1);
    } catch (failure) {
      notifyError(failure instanceof AdminApiError ? failureMessage(failure) : "The account change could not be confirmed. Refresh the account before retrying.", intent.current.key);
    } finally { inFlight.current = false; setBusy(false); }
  };

  return <div className="operations-workspace">
    <header className="operations-heading"><div><h1>{administrators ? "Administrators" : "All users"}</h1><p>{administrators ? "Tenant owners and explicitly provisioned platform administrators." : "Review account access, verification, and security across tenants."}</p></div>
      <button type="button" className="button button--secondary" disabled={busy} onClick={() => setRetry((n) => n + 1)}><RefreshCw size={16} aria-hidden="true" />Refresh</button></header>
    <section className="panel table-panel">
      <form className="filter-bar" onSubmit={(event) => { event.preventDefault(); setQuery({ search: search.trim(), status }); setOffset(0); }}>
        <label className="filter-field filter-field--search"><span>Name, email or user ID</span><input value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="filter-field"><span>Account status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["active", "pending_verification", "locked", "suspended", "disabled", "deactivated", "deletion_pending", "deleted"].map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label>
        <button type="submit" className="button button--primary" disabled={busy}><Search size={16} aria-hidden="true" />Search</button>
      </form>
      {error ? <div className="state-card" role="alert"><p>{error}</p><button type="button" className="button button--secondary" onClick={() => setRetry((n) => n + 1)}>Try again</button></div>
        : !data ? <p className="operations-loading" role="status">Loading accounts…</p>
          : <><div className="table-wrap"><table className="data-table"><caption className="visually-hidden">{administrators ? "Administrator" : "User"} accounts</caption><thead><tr>{["Account", "Tenant", "Roles", "Status", "Verification", ""].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{data.items.length === 0 ? <tr><td colSpan={6} className="table-empty">No accounts match these filters.</td></tr> : data.items.map((user) => <tr key={user.id}>
              <td><div className="account-cell"><span className="account-cell__avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span><div><strong>{user.username}</strong><span>{user.email ?? "No email recorded"}</span></div></div></td><td><code>{user.tenant_id}</code></td><td>{user.roles.map(formatStatus).join(", ")}</td><td><span className={`status-badge status-badge--${user.status === "active" ? "success" : ["suspended", "disabled", "deleted"].includes(user.status) ? "danger" : "warning"}`}>{formatStatus(user.status)}</span></td>
              <td>{user.email_verified ? "Email verified" : "Email pending"}<br />{user.mfa_enabled ? "MFA enabled" : "MFA not enabled"}</td>
              <td><button className="row-link" type="button" disabled={busy} onClick={() => { setSelected(user); setConfirmed(false); setAction(availableAccountActions(user, currentUserId)[0] ?? "suspend"); }}>Manage<span className="visually-hidden"> {user.username}</span></button></td>
            </tr>)}</tbody></table></div>
            <footer className="operations-pagination"><span>{data.total.toLocaleString("en-KE")} accounts · Page {Math.floor(offset / 25) + 1}</span><div><button className="button button--secondary" type="button" disabled={offset === 0 || busy} onClick={() => setOffset((n) => Math.max(0, n - 25))}>Previous</button><button className="button button--secondary" type="button" disabled={offset + data.items.length >= data.total || busy} onClick={() => setOffset((n) => n + 25)}>Next</button></div></footer>
          </>}
    </section>
    {selected && <section className="operations-panel" aria-label="Manage selected account">
      <header><h2><UsersRound size={20} aria-hidden="true" /> {selected.username}</h2><button className="button button--secondary" type="button" disabled={busy} onClick={() => setSelected(null)}>Close</button></header>
      <dl className="operations-account-facts"><div><dt>Account ID</dt><dd>{selected.id}</dd></div><div><dt>Created</dt><dd>{formatTimestamp(selected.created_at)}</dd></div><div><dt>Onboarding</dt><dd>{selected.onboarding_completed ? "Completed" : "Incomplete"}</dd></div></dl>
      {availableAccountActions(selected, currentUserId).length === 0
        ? <p>No supported access transition is available for this account. Platform administrators require a separately reviewed provisioning process.</p>
        : <form className="operations-action-form" onSubmit={(event) => void submit(event)}>
          <label>Account action<select value={action} disabled={busy} onChange={(event) => { const next = availableAccountActions(selected, currentUserId).find((item) => item === event.target.value); if (next) setAction(next); setConfirmed(false); }}>{availableAccountActions(selected, currentUserId).map((item) => <option key={item} value={item}>{formatStatus(item)} access</option>)}</select></label>
          <label>Reason category<select value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)}>{["administrative_review", "security_review", "policy_compliance", "legal_requirement"].map((value) => <option value={value} key={value}>{formatStatus(value)}</option>)}</select></label>
          <p>{action === "restore" ? "The backend checks recovery restrictions before restoring access." : "This restricts sign-in and revokes active sessions. The last active organization owner cannot be suspended or disabled."}</p>
          <label className="operations-confirmation"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />I confirm this access change for {selected.username}.</label>
          <button className={`button ${action === "restore" ? "button--primary" : "button--danger"}`} type="submit" disabled={!confirmed || busy}>{busy ? "Updating account…" : `${formatStatus(action)} account`}</button>
        </form>}
    </section>}
  </div>;
}
