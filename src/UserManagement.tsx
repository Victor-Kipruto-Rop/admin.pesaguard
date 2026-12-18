import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Eye, RefreshCw, Search, ShieldCheck } from "lucide-react";
import AccessRequestDialog from "./AccessRequestDialog";
import { AdminApiError, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import { useToast } from "./ToastNotifications";
import type { AdminPage } from "./types";
import { assertAccountTransitionReceipt, availableAccountActions, parseManagedRoles, parseUserDirectory, type AccountAction, type ManagedRole, type ManagedUser, type UserDirectory } from "./userManagementContract";
import "./operations-workspace.css";

const userViews = [
  { page: "users", label: "All Users" },
  { page: "administrators", label: "Administrators" },
  { page: "roles", label: "Roles & Permissions" },
] as const;
type Navigate = (page: AdminPage) => void;
const count = (n: number) => n.toLocaleString("en-KE");
const roleLabel = (role: string) => role === "super-admin" ? "Super Admin" : formatStatus(role);

function UserManagementTabs({ current, onNavigate }: { current: AdminPage; onNavigate: Navigate }) {
  return (
    <nav className="onboarding-tabs" aria-label="User Management views">
      {userViews.map(({ page, label }) => (
        <button type="button" key={page} aria-current={current === page ? "page" : undefined}
          className={current === page ? "onboarding-tabs__active" : ""} onClick={() => onNavigate(page)}>{label}</button>
      ))}
    </nav>
  );
}

function failureMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again.";
    if (error.status === 403) return "A verified Super Admin session is required.";
    if (error.status === 0 || error.status >= 500) return "The API is unavailable. Try again when the connection is restored.";
    return error.message;
  }
  return "The response could not be validated. Refresh and try again.";
}

function DirectoryError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="access-request-queue__state">
    <p className="inline-error" role="alert">{message}</p>
    <button type="button" className="button button--secondary" onClick={onRetry}>Try again</button>
  </div>;
}

function RoleDetails({ role, startingSearch }: { role: ManagedRole; startingSearch: string }) {
  const [filter, setFilter] = useState(startingSearch);
  const q = filter.trim().toLowerCase();
  const permissions = role.permissions.filter((permission) => permission.toLowerCase().includes(q));
  return <div className="onboarding-detail access-request-detail">
    <div className="access-request-detail__tab-panel">
      <section className="onboarding-subsection">
        <h3>Access scope</h3>
        <p>{role.scope === "platform" ? "Platform scope. Access is not confined to a single tenant." : "Tenant scope. Access is confined to the assigned tenant."}</p>
      </section>
      <section className="onboarding-subsection">
        <h3>Granted permissions</h3>
        <label className="filter-field"><span>Filter granted permissions</span>
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Example: read, manage" maxLength={100} />
        </label>
        <p className="onboarding-help" role="status">{count(permissions.length)} of {count(role.permissions.length)} permissions</p>
        {permissions.length === 0 ? <p className="empty-inline">{role.permissions.length ? "No permissions match this search." : "No permissions are listed for this role."}</p>
          : <ul className="user-management__permissions" aria-label="Granted permissions">
            {permissions.map((permission) => <li key={permission}><code>{permission}</code></li>)}
          </ul>}
      </section>
    </div>
  </div>;
}

export function RolesPage({ token, refreshKey, onNavigate }: { token: string; refreshKey: number; onNavigate: Navigate }) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("all");
  const [roles, setRoles] = useState<ManagedRole[] | null>(null);
  const [selectedName, setSelectedName] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setError(""); setRoles(null); setSelectedName("");
    void adminRequest<unknown>("/api/v1/admin/roles", token, controller.signal).then(parseManagedRoles)
      .then((data) => { if (!controller.signal.aborted) setRoles(data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failureMessage(failure)); });
    return () => controller.abort();
  }, [token, retry, refreshKey]);
  const q = search.trim().toLowerCase();
  const visibleRoles = roles?.filter((role) => (scope === "all" || role.scope === scope)
    && (!q || [role.name, roleLabel(role.name)].some((label) => label.toLowerCase().includes(q))
      || role.permissions.some((permission) => permission.toLowerCase().includes(q))));
  const selected = visibleRoles?.find((role) => role.name === selectedName);
  const refresh = () => setRetry((n) => n + 1);
  return <div className="access-request-queue user-management">
    <header className="access-request-queue__header"><div>
      <p className="eyebrow">User management</p>
      <h1>Roles & permissions</h1><p>See which permissions PesaGuard grants to each role and where they apply.</p>
    </div><button className="button button--secondary" type="button" disabled={!roles && !error} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button></header>
    <UserManagementTabs current="roles" onNavigate={onNavigate} />
    <section className="access-request-queue__card" aria-labelledby="role-directory-heading">
      <div className="access-request-queue__card-heading">
        <div><h2 id="role-directory-heading" ref={heading} tabIndex={-1}>Role catalogue</h2><p>Read-only. Open a role to inspect its granted permissions.</p></div>
        {visibleRoles && roles && <span className="access-request-queue__count" role="status">{count(visibleRoles.length)} of {count(roles.length)} roles</span>}
      </div>
      <div className="access-request-queue__filters"><div className="access-request-queue__quick-filters user-management__filters user-management__filters--roles">
        <label className="filter-field"><span>Find a role or permission</span><input type="search" maxLength={100}
          value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Role name or permission" /></label>
        <label className="filter-field"><span>Access scope</span><select value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="all">All scopes</option><option value="platform">Platform</option><option value="tenant">Tenant</option>
        </select></label>
      </div></div>
      {error ? <DirectoryError message={error} onRetry={refresh} />
        : !visibleRoles ? <p className="access-request-queue__state" role="status">Loading permissions…</p>
        : visibleRoles.length === 0 ? <p className="access-request-queue__state">No roles match these filters.</p>
        : <>
          <div className="access-request-queue__columns user-management__role-grid" aria-hidden="true">
            <span>Role</span><span>Access scope</span><span>Permissions</span><span>Action</span>
          </div>
          <ul className="access-request-queue__list" aria-label="Canonical roles">
            {visibleRoles.map((role) => <li className="access-request-queue__row user-management__role-grid" key={role.name}>
              <div className="access-request-queue__organization"><strong>{roleLabel(role.name)}</strong><small>{role.name}</small></div>
              <div className="access-request-queue__person"><span>{role.scope === "platform" ? "Platform" : "Within one tenant"}</span></div>
              <div className="access-request-queue__status"><span className="access-request-queue__count">{count(role.permissions.length)} granted</span></div>
              <button type="button" className="button button--secondary access-request-queue__view" id={`view-role-${role.name}`}
                aria-haspopup="dialog" aria-label={`View ${roleLabel(role.name)} permissions`} onClick={() => setSelectedName(role.name)}>
                <Eye size={16} aria-hidden="true" /> View
              </button>
            </li>)}
          </ul>
        </>}
    </section>
    <aside className="access-request-queue__card user-management__boundaries">
      <ShieldCheck size={19} aria-hidden="true" /><div><h2>Role boundaries</h2>
        <p>Custom roles are disabled. Tenant administrators cannot grant platform authority. Super Admin access requires explicit provisioning and a verified MFA session.</p>
      </div>
    </aside>
    {selected && <AccessRequestDialog key={selected.name} title={roleLabel(selected.name)} eyebrow="Role permissions"
      metadata={`Canonical role: ${selected.name}`} closeLabel="Close role permissions"
      onClose={() => {
        setSelectedName("");
        window.requestAnimationFrame(() => (document.getElementById(`view-role-${selected.name}`) ?? heading.current)?.focus({ preventScroll: true }));
      }}>
      <RoleDetails role={selected} startingSearch={q && selected.permissions.some((permission) => permission.toLowerCase().includes(q)) ? search.trim() : ""} />
    </AccessRequestDialog>}
  </div>;
}

function AccountStatus({ status }: { status: string }) {
  const tone = status === "active" ? "good" : ["suspended", "disabled", "deleted", "locked"].includes(status) ? "danger" : "warning";
  return <span className={`status-badge status-badge--${tone}`}>{formatStatus(status)}</span>;
}

export function UserManagement({ token, administrators = false, currentUserId, refreshKey, onNavigate }: {
  token: string; administrators?: boolean; currentUserId: string; refreshKey: number; onNavigate: Navigate;
}) {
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
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { notifySuccess, notifyError } = useToast();
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(""); setSelected(null); setConfirmed(false);
    const params = new URLSearchParams({ ...query, administrators: String(administrators), limit: "25", offset: String(offset) });
    if (!query.status) params.delete("status");
    void adminRequest<unknown>(`/api/v1/admin/users?${params}`, token, controller.signal).then(parseUserDirectory)
      .then((value) => {
        if (controller.signal.aborted) return;
        if (administrators && value.items.some((user) => !user.roles.some((role) => role === "owner" || role === "super-admin"))) {
          throw new Error("The API returned an account outside the administrator scope.");
        }
        setData(value);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failureMessage(failure)); });
    return () => controller.abort();
  }, [query, offset, retry, token, administrators, refreshKey]);

  const closeAccount = (focusHeading = false) => {
    const previous = trigger.current;
    trigger.current = null;
    setSelected(null);
    setConfirmed(false);
    window.requestAnimationFrame(() => (focusHeading || !previous?.isConnected ? heading.current : previous)?.focus({ preventScroll: true }));
  };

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
      closeAccount(true); setRetry((n) => n + 1);
    } catch (failure) {
      notifyError(failure instanceof AdminApiError ? failureMessage(failure) : "The account change could not be confirmed. Refresh the account before retrying.", intent.current.key);
    } finally { inFlight.current = false; setBusy(false); }
  };

  const refresh = () => setRetry((n) => n + 1);
  const accountActions = selected ? availableAccountActions(selected, currentUserId) : [];

  return <div className="access-request-queue user-management">
    <header className="access-request-queue__header"><div>
      <p className="eyebrow">User management</p>
      <h1>{administrators ? "Administrators" : "All users"}</h1>
      <p>{administrators ? "Review tenant owners and explicitly provisioned platform administrators." : "Review account status, verification, and access across tenants."}</p>
    </div><button type="button" className="button button--secondary" disabled={busy || (!data && !error)} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button></header>
    <UserManagementTabs current={administrators ? "administrators" : "users"} onNavigate={onNavigate} />
    <section className="access-request-queue__card" aria-labelledby="user-directory-heading">
      <div className="access-request-queue__card-heading">
        <div><h2 id="user-directory-heading" ref={heading} tabIndex={-1}>{administrators ? "Administrator directory" : "User directory"}</h2>
          <p>{administrators ? "Platform access and tenant ownership are shown separately." : "Open an account to see verification, roles, and available access actions."}</p>
        </div>
        {data && <span className="access-request-queue__count" role="status">{count(data.total)} {data.total === 1 ? "account" : "accounts"}</span>}
      </div>
      <form className="access-request-queue__filters" onSubmit={(event) => { event.preventDefault(); setQuery({ search: search.trim(), status }); setOffset(0); }}>
        <div className="access-request-queue__quick-filters user-management__filters">
          <label className="filter-field"><span>Search accounts</span><input value={search} maxLength={100}
            placeholder="Name, email or user ID" onChange={(event) => setSearch(event.target.value)} /></label>
          <label className="filter-field"><span>Account status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["active", "pending_verification", "locked", "suspended", "disabled", "deactivated", "deletion_pending", "deleted"].map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label>
          <button type="submit" className="button button--primary" disabled={busy}><Search size={16} aria-hidden="true" /> Apply filters</button>
        </div>
      </form>
      {error ? <DirectoryError message={error} onRetry={refresh} />
        : !data ? <p className="access-request-queue__state" role="status">Loading accounts…</p>
        : data.items.length === 0 ? <p className="access-request-queue__state">No accounts match these filters.</p>
        : <>
          <div className="access-request-queue__columns user-management__account-grid" aria-hidden="true">
            <span>Account</span><span>{administrators ? "Access scope" : "Tenant & roles"}</span><span>Status</span><span>Verification</span><span>Action</span>
          </div>
          <ul className="access-request-queue__list" aria-label={administrators ? "Administrator accounts" : "User accounts"}>
            {data.items.map((user) => {
              const platform = user.roles.includes("super-admin");
              return <li className="access-request-queue__row user-management__account-grid" key={`${user.tenant_id}:${user.id}`}>
                <div className="access-request-queue__organization"><strong>{user.username}</strong><span>{user.email ?? "No email recorded"}</span></div>
                <div className="access-request-queue__person">
                  <strong>{administrators ? (platform ? "Platform Super Admin" : "Tenant owner") : user.tenant_id}</strong>
                  <small>{administrators && !platform ? user.tenant_id : user.roles.map(roleLabel).join(", ") || "No roles recorded"}</small>
                </div>
                <div className="access-request-queue__status"><AccountStatus status={user.status} /></div>
                <div className="user-management__verification"><small>{user.email_verified ? "Email verified" : "Email not verified"}</small><small>{user.mfa_enabled ? "MFA enabled" : "MFA not enabled"}</small></div>
                <button type="button" className="button button--secondary access-request-queue__view" aria-haspopup="dialog"
                  aria-label={`View ${user.username}, account ${user.id}`} disabled={busy}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setSelected(user); setConfirmed(false); setReason("administrative_review");
                    setAction(availableAccountActions(user, currentUserId)[0] ?? "suspend");
                  }}>
                  <Eye size={16} aria-hidden="true" /> View
                </button>
              </li>;
            })}
          </ul>
          <div className="table-footer access-request-queue__pagination">
            <span>{count(offset + 1)}–{count(offset + data.items.length)} of {count(data.total)}</span>
            <div className="pagination">
              <button type="button" aria-label="Previous account page" disabled={offset === 0 || busy} onClick={() => setOffset(Math.max(0, offset - 25))}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next account page" disabled={offset + 25 >= data.total || busy} onClick={() => setOffset(offset + 25)}><ChevronRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        </>}
    </section>
    {selected && <AccessRequestDialog key={`${selected.tenant_id}:${selected.id}`} title={selected.username}
      eyebrow={administrators ? "Administrator account" : "User account"} metadata={`Account ${selected.id} · Tenant ${selected.tenant_id}`}
      closeLabel="Close account details" closeDisabled={busy} onClose={() => { if (!inFlight.current) closeAccount(); }}>
      <div className="onboarding-detail access-request-detail">
        <div className="access-request-detail__context"><AccountStatus status={selected.status} /><span>{selected.roles.map(roleLabel).join(", ") || "No roles recorded"}</span></div>
        <div className="access-request-detail__tab-panel">
          <section className="onboarding-subsection"><h3>Account profile</h3><dl className="onboarding-contact-grid">
            <div><dt>Email</dt><dd>{selected.email ?? "No email recorded"}</dd></div>
            <div><dt>Created</dt><dd>{formatTimestamp(selected.created_at)}</dd></div>
            <div><dt>Onboarding</dt><dd>{selected.onboarding_completed ? "Completed" : "Incomplete"}</dd></div>
          </dl></section>
          <section className="onboarding-subsection"><h3>Verification & security</h3><dl className="onboarding-contact-grid">
            <div><dt>Email verification</dt><dd>{selected.email_verified ? "Verified" : "Not verified"}</dd></div>
            <div><dt>Multi-factor authentication</dt><dd>{selected.mfa_enabled ? "Enabled" : "Not enabled"}</dd></div>
          </dl></section>
          <section className="onboarding-subsection"><h3>Account access</h3>
            {accountActions.length === 0 ? <p>No supported access transition is available for this account. Platform administrators require a separately reviewed provisioning process.</p>
              : <form className="operations-action-form" onSubmit={(event) => void submit(event)}>
                <label>Account action<select value={action} disabled={busy} onChange={(event) => {
                  const next = accountActions.find((item) => item === event.target.value);
                  if (next) setAction(next);
                  setConfirmed(false);
                }}>{accountActions.map((item) => <option key={item} value={item}>{formatStatus(item)} access</option>)}</select></label>
                <label>Reason category<select value={reason} disabled={busy} onChange={(event) => { setReason(event.target.value); setConfirmed(false); }}>
                  {["administrative_review", "security_review", "policy_compliance", "legal_requirement"].map((value) => <option value={value} key={value}>{formatStatus(value)}</option>)}
                </select></label>
                <p>{action === "restore" ? "The backend checks recovery restrictions before restoring access." : "This restricts sign-in and revokes active sessions. The last active organization owner cannot be suspended or disabled."}</p>
                <label className="operations-confirmation"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />I confirm this access change for {selected.username}.</label>
                <button className={`button ${action === "restore" ? "button--primary" : "button--danger"}`} type="submit" disabled={!confirmed || busy}>
                  {busy ? "Updating account…" : `${formatStatus(action)} account`}
                </button>
              </form>}
          </section>
        </div>
      </div>
    </AccessRequestDialog>}
  </div>;
}
