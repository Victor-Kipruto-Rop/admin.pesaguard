import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { ApiResult } from "../lib/api";
import { assisted, errorCopy, label, PAGE_SIZE, type Intake, type Case, type Application, type EvidenceDocument, type Invitation, type Match, type Queue } from "./api";
import "./assisted.css";

export const ASSISTED_PATH = "/assisted-onboarding";
type Tab = "requests" | "cases" | "applications";
type Selection = { tab: Tab; id: string };
const tabLabels: Record<Tab, string> = { requests: "Intake requests", cases: "Assisted cases", applications: "Applications" };
const date = (value: string | null | undefined) => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
const record = (details: Record<string, unknown> | undefined, key: string) => typeof details?.[key] === "string" ? String(details[key]) : "";
const inputKey: Record<Tab, string> = { requests: "request", cases: "case", applications: "application" };
const readSelection = (): Selection => {
  const query = new URLSearchParams(window.location.search);
  for (const tab of Object.keys(inputKey) as Tab[]) {
    const id = query.get(inputKey[tab]);
    if (id && id.length <= 128) return { tab, id };
  }
  const tab = query.get("tab");
  return { tab: tab === "cases" || tab === "applications" ? tab : "requests", id: "" };
};
const requestTransitions: Record<string, string[]> = {
  RECEIVED: ["CONTACT_PENDING", "CONTACTED", "IN_PROGRESS", "ON_HOLD", "CLOSED", "DUPLICATE", "SPAM"],
  CONTACT_PENDING: ["CONTACTED", "IN_PROGRESS", "ON_HOLD", "CLOSED", "DUPLICATE", "SPAM"],
  CONTACTED: ["CONTACT_PENDING", "IN_PROGRESS", "ON_HOLD", "CLOSED", "DUPLICATE", "SPAM"],
  IN_PROGRESS: ["CONTACT_PENDING", "CONTACTED", "ON_HOLD", "APPROVED", "REJECTED", "CLOSED"],
  ON_HOLD: ["CONTACT_PENDING", "CONTACTED", "IN_PROGRESS", "CLOSED"],
  APPROVED: ["CLOSED"],
};
const applicationStates = ["DRAFT", "INVITED", "IN_PROGRESS", "SUBMITTED", "UNDER_REVIEW", "ACTION_REQUIRED", "APPROVED", "PROVISIONING", "PROVISIONING_FAILED", "ACTIVE", "REJECTED", "EXPIRED", "WITHDRAWN"];
const requestStates = [...Object.keys(requestTransitions), "REJECTED", "CLOSED", "DUPLICATE", "SPAM", "CONVERTED_TO_CASE"];
const sections = ["business_information", "organization_details", "ownership_contacts", "documents", "mpesa", "security_access", "review"];
type Check = (result: ApiResult<unknown>) => void;
type Resource<T> = { data?: T; error?: string; pending: boolean; revision?: number };
const empty = { pending: true };

function useResource<T>(loader: (signal: AbortSignal) => Promise<ApiResult<T>>, enabled: boolean, check: Check, revision: number): Resource<T> {
  const [state, setState] = useState<Resource<T>>(empty);
  useEffect(() => {
    if (!enabled) { setState(empty); return; }
    const controller = new AbortController();
    setState(empty);
    void loader(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      check(result);
      setState(result.data ? { data: result.data, pending: false, revision } : { error: errorCopy(result), pending: false, revision });
    });
    return () => controller.abort();
  }, [loader, enabled, check, revision]);
  return enabled && state.revision === revision ? state : empty;
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <section className="panel assisted-panel"><div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div></div><div className="assisted-panel-body">{children}</div></section>;
}
function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={"notice " + (error ? "warning" : "info")} role={error ? "alert" : "status"}>{children}</div>;
}
function Status({ value }: { value: string | null | undefined }) {
  if (!value) return <>—</>;
  const normalized = value.toLowerCase();
  const tone = ["active", "accepted", "approved", "completed", "verified", "succeeded", "converted_to_case"].includes(normalized)
    ? "positive" : ["failed", "rejected", "revoked", "provisioning_failed", "cancelled"].includes(normalized)
      ? "critical" : ["action_required", "on_hold", "pending", "contact_pending", "expired"].includes(normalized)
        ? "attention" : "neutral";
  return <span className="assisted-status" data-tone={tone}>{label(value)}</span>;
}
function Fields({ items }: { items: [string, ReactNode][] }) {
  return <dl className="assisted-fields">{items.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value || "—"}</dd></div>)}</dl>;
}
function DetailFields({ details, keys }: { details?: Record<string, unknown>; keys: string[] }) {
  if (!details) return null;
  const items = keys.flatMap((key): [string, ReactNode][] => {
    const value = details[key];
    if (typeof value === "string" && value.trim()) return [[label(key), value]];
    if (Array.isArray(value)) {
      const entries = value.filter((entry): entry is string => typeof entry === "string");
      if (entries.length) return [[label(key), entries.map(label).join(", ")]];
    }
    return [];
  });
  return items.length ? <Fields items={items}/> : null;
}
function LinkTo({ tab, id, onSelect, children }: { tab: Tab; id: string; onSelect: (tab: Tab, id?: string) => void; children: ReactNode }) {
  return <a href={ASSISTED_PATH + "?" + new URLSearchParams({ [inputKey[tab]]: id })} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault(); onSelect(tab, id);
  }}>{children}</a>;
}
function Loaded<T>({ state, render }: { state: Resource<T>; render: (data: T) => ReactNode }) {
  if (state.pending) return <p className="assisted-muted" role="status">Loading live records…</p>;
  if (state.error) return <Notice error>{state.error}</Notice>;
  return state.data ? render(state.data) : null;
}
const signIn = import.meta.env.VITE_ADMIN_SIGN_IN_URL || "https://app.pesaguard.co.ke/login";

export function AssistedOnboarding() {
  const [selection, setSelection] = useState(readSelection);
  const [revision, setRevision] = useState(0);
  const [gateRevision, setGateRevision] = useState(0);
  const [authBlock, setAuthBlock] = useState<{ kind: "session" | "forbidden"; message: string }>();
  const [actionMessage, setActionMessage] = useState<{ selection: string; text: string; error: boolean }>();
  const [pendingAction, setPendingAction] = useState(false);
  const inFlight = useRef(false);
  const gateInFlight = useRef(true);
  const recheckQueued = useRef(false);
  const [retainedAccess, setRetainedAccess] = useState(false);
  const [accessShielded, setAccessShielded] = useState(false);
  const selectionKey = selection.tab + "/" + selection.id;
  const currentSelection = useRef(selectionKey);
  const check = useCallback<Check>(result => {
    if (result.status === 401) {
      setRetainedAccess(false);
      setActionMessage(undefined);
      setAuthBlock({ kind: "session", message: "Sign in again with your PesaGuard staff account and complete any required MFA." });
    }
    // A workflow's individual 403 may be contextual (e.g. a stale assignee); the
    // platform capability probe is responsible for hiding the entire workspace.
  }, []);
  const gateLoader = assisted.access;
  const gateCheck = useCallback<Check>(result => {
    gateInFlight.current = false;
    check(result);
    const allowed = !result.error && result.data !== null
      && (result.data as { allowed?: unknown }).allowed === true;
    setRetainedAccess(allowed);
    if (allowed) {
      // Never reveal the previous record snapshot after focus or restoration.
      setRevision(value => value + 1);
    } else {
      setActionMessage(undefined);
      if (result.status === 403 || (result.data as { allowed?: unknown } | null)?.allowed === false) {
        setAuthBlock({ kind: "forbidden", message: "This workspace requires a platform account with the manage:all_tenants permission. If MFA is required, complete it in the staff sign-in flow." });
      }
    }
    setAccessShielded(document.visibilityState === "hidden");
  }, [check]);
  const gate = useResource(gateLoader, true, gateCheck, gateRevision);
  const refresh = useCallback(() => {
    if (document.visibilityState === "hidden" || gateInFlight.current) return;
    setAccessShielded(true);
    if (inFlight.current) {
      // Hide the record, but do not abort the write or unmount its form.
      recheckQueued.current = true;
      return;
    }
    recheckQueued.current = false;
    gateInFlight.current = true;
    setAuthBlock(undefined);
    setGateRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const changeVisibility = () => {
      if (document.visibilityState === "hidden") flushSync(() => setAccessShielded(true));
      else refresh();
    };
    // Keep cached UI concealed even before the next document activation.
    const hide = () => flushSync(() => setAccessShielded(true));
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", changeVisibility);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", changeVisibility);
    };
  }, [refresh]);
  const onSelect = (tab: Tab, id = "") => {
    const query = new URLSearchParams(id ? { [inputKey[tab]]: id } : tab === "requests" ? {} : { tab });
    const queryText = query.toString();
    window.history.pushState(null, "", ASSISTED_PATH + (queryText ? "?" + queryText : ""));
    currentSelection.current = tab + "/" + id;
    setSelection({ tab, id });
    setActionMessage(undefined);
  };
  useEffect(() => {
    const pop = () => {
      const next = readSelection();
      currentSelection.current = next.tab + "/" + next.id;
      setSelection(next);
      setActionMessage(undefined);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  async function mutate<T>(operation: () => Promise<ApiResult<T>>, success: (value: T) => string, done?: (value: T) => void) {
    if (inFlight.current || gateInFlight.current || recheckQueued.current || accessShielded || authBlock) return;
    inFlight.current = true;
    setPendingAction(true);
    setActionMessage(undefined);
    try {
      const result = await operation();
      check(result);
      if (result.error || !result.data) {
        setActionMessage({ selection: selectionKey, error: true, text: errorCopy(result) });
        if (!recheckQueued.current && (result.status === 409 || (result.status && result.status >= 500))) setRevision(value => value + 1);
        return;
      }
      const value = result.data;
      if (currentSelection.current === selectionKey) {
        done?.(value);
        setActionMessage({ selection: currentSelection.current, error: false, text: success(value) });
      }
      if (!recheckQueued.current) setRevision(current => current + 1);
    } finally {
      inFlight.current = false;
      setPendingAction(false);
      if (recheckQueued.current) refresh();
    }
  }
  const accessPending = gate.pending || accessShielded;
  const authorized = !authBlock && !accessPending && gate.data?.allowed === true;
  const keepMounted = authorized || (!authBlock && retainedAccess && accessPending);
  return <div className="page-content assisted"><div className="assisted-layout">
    <div className="page-heading"><div><div className="eyebrow">ONBOARDING OPERATIONS</div><h1>Assisted onboarding</h1><p>Assess requests, coordinate preparation and independently review submitted applications.</p></div>
      <button className="button-secondary" onClick={refresh} disabled={pendingAction || gate.pending}>Refresh</button></div>
    {authBlock && <Notice error>{authBlock.message} {authBlock.kind === "session" && <a href={signIn} target="_blank" rel="noopener noreferrer">Open staff sign-in</a>}</Notice>}
    {!authBlock && !authorized && (accessPending ? <Notice>{pendingAction ? "Finishing the current change before checking staff access…" : "Checking staff access…"}</Notice> : <Notice error>{gate.error || "The API did not confirm staff access. Check your staff session and try again."}</Notice>)}
    {keepMounted && <div className="assisted-secured-records" hidden={!authorized} inert={!authorized} aria-hidden={!authorized || undefined}>
      <nav className="assisted-tabs" aria-label="Assisted onboarding queues">{(Object.entries(tabLabels) as [Tab, string][]).map(([tab, name]) =>
        <button key={tab} className="button-secondary" aria-current={selection.tab === tab ? "page" : undefined} onClick={() => onSelect(tab)} disabled={pendingAction}>{name}</button>)}</nav>
      {actionMessage?.selection === selectionKey && <Notice error={actionMessage.error}>{actionMessage.text}</Notice>}
      {selection.id ? <>
        <button className="button-secondary assisted-back" onClick={() => onSelect(selection.tab)} disabled={pendingAction}>Back to {tabLabels[selection.tab].toLowerCase()}</button>
        {selection.tab === "requests" && <IntakePanel key={selectionKey} id={selection.id} revision={revision} check={check} select={onSelect} mutate={mutate} busy={pendingAction}/>}
        {selection.tab === "cases" && <CasePanel key={selectionKey} id={selection.id} revision={revision} check={check} select={onSelect} mutate={mutate} busy={pendingAction}/>}
        {selection.tab === "applications" && <ApplicationPanel key={selectionKey} id={selection.id} revision={revision} check={check} select={onSelect} mutate={mutate} busy={pendingAction}/>}
      </> : <QueuePanel key={selection.tab} tab={selection.tab} revision={revision} check={check} select={onSelect}/>}
    </div>}
  </div></div>;
}

type Screen = { id: string; revision: number; check: Check; select: (tab: Tab, id?: string) => void; busy: boolean;
  mutate: <T>(operation: () => Promise<ApiResult<T>>, success: (value: T) => string, done?: (value: T) => void) => Promise<void> };

function QueuePanel({ tab, revision, check, select }: Pick<Screen, "revision" | "check" | "select"> & { tab: Tab }) {
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [caseStatuses, setCaseStatuses] = useState<string[]>([]);
  const loader = useCallback(async (signal: AbortSignal) => {
    const result = await (tab === "requests" ? assisted.intake(offset, status, signal) : tab === "cases" ? assisted.cases(offset, status, signal) : assisted.applications(offset, status, signal));
    if (tab === "cases" && !signal.aborted && result.data?.status_counts) setCaseStatuses(Object.keys(result.data.status_counts).sort());
    return result;
  }, [tab, offset, status]);
  const state = useResource<Queue<Intake | Case | Application>>(loader, true, check, revision);
  const filters = tab === "requests" ? requestStates : tab === "cases" ? caseStatuses : applicationStates;
  return <Panel title={tabLabels[tab]} subtitle={tab === "applications" ? "Only canonical assisted applications are listed here." : undefined}>
    <label className="assisted-filter">Filter by status <select value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}>
      <option value="">All statuses</option>{filters.map(item => <option key={item} value={item}>{label(item)}</option>)}
    </select></label>
    <Loaded state={state} render={queue => <>
      {queue.items.length ? <div className="assisted-table" role="region" aria-label={tabLabels[tab] + " table"} tabIndex={0}><table><thead><tr><th scope="col">Reference</th><th scope="col">Organization</th><th scope="col">Status</th><th scope="col">Created</th></tr></thead><tbody>
        {queue.items.map(row => {
          const item = row as Intake | Case | Application;
          const key = "id" in item ? item.id : item.application_reference;
          const name = "organization_name" in item ? item.organization_name : record(item.details, "organization_name");
          return <tr key={key}><td><LinkTo tab={tab} id={key} onSelect={select}>{"reference" in item ? item.reference : key}</LinkTo></td><td>{name || "—"}</td><td><Status value={item.status}/></td><td>{date(item.created_at)}</td></tr>;
        })}
      </tbody></table></div> : <p className="assisted-muted">No records on this page for the selected filter.</p>}
      <div className="assisted-actions"><span>{queue.total ? offset + 1 + "–" + Math.min(offset + queue.items.length, queue.total) + " of " + queue.total : "0 records"}</span>
        <button className="button-secondary" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - PAGE_SIZE))}>Previous</button>
        <button className="button-secondary" disabled={offset + PAGE_SIZE >= queue.total} onClick={() => setOffset(value => value + PAGE_SIZE)}>Next</button></div>
    </>}/>
  </Panel>;
}

const requestDetailFields = ["request_type", "phone", "preferred_contact_method", "job_title", "department", "trading_name", "organization_type", "country", "county", "operating_address", "registration_number", "website", "organization_size", "estimated_transaction_volume", "assistance", "description", "preferred_contact_time", "preferred_meeting_date", "preferred_meeting_time", "additional_notes", "administrator_email", "administrator_name"];
function IntakePanel(props: Screen) {
  const { id, revision, check, select, mutate, busy } = props;
  const load = useCallback((signal: AbortSignal) => assisted.request(id, signal), [id]);
  const state = useResource(load, true, check, revision);
  const [next, setNext] = useState("");
  const [update, setUpdate] = useState("");
  const [search, setSearch] = useState("");
  const [match, setMatch] = useState("");
  const [results, setResults] = useState<Match[] | null>(null);
  const [matchError, setMatchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [confirmConvert, setConfirmConvert] = useState(false);
  const lastUpdate = useRef<{ key: string; signature: string } | null>(null);
  const request = state.data?.request;
  async function lookup(event: FormEvent) {
    event.preventDefault(); setSearching(true); setResults(null); setMatch(""); setMatchError("");
    const result = await assisted.matches(search.trim() || request?.organization_name || "");
    check(result);
    setSearching(false);
    if (result.data) setResults(result.data.items);
    else setMatchError(errorCopy(result));
  }
  function updateRequest(event: FormEvent) {
    event.preventDefault();
    const body = { ...(next ? { status: next } : {}), ...(update.trim() ? { customer_visible_update: update.trim() } : {}) };
    const signature = JSON.stringify(body);
    if (lastUpdate.current?.signature !== signature) lastUpdate.current = { signature, key: crypto.randomUUID() };
    const operationId = lastUpdate.current.key;
    void mutate(() => assisted.updateRequest(id, body, operationId), result =>
      result.notification_queued ? "Intake updated. The applicant notification was queued." : "Intake updated.",
    () => { setNext(""); setUpdate(""); lastUpdate.current = null; });
  }
  return <Loaded state={state} render={({ request, events }) => <>
    <Panel title={request.reference} subtitle={request.organization_name}>
      <Fields items={[["Status", <Status value={request.status}/>], ["Applicant", request.full_name], ["Work email", request.email], ["Received", date(request.created_at)], ["Latest public update", request.customer_visible_update]]}/>
      <DetailFields details={request.details} keys={requestDetailFields}/>
      {Array.isArray(request.details?.additional_information) && request.details.additional_information.length > 0 && <div>
        <h3>Information supplied by the applicant</h3><ol className="assisted-history">
          {(request.details.additional_information as { message?: string; submitted_at?: string }[]).filter(row => row && typeof row.message === "string").map((row, index) =>
            <li key={String(row.submitted_at) + index}><span>{row.message}</span><time>{date(row.submitted_at)}</time></li>)}
        </ol></div>}
      {request.case_id && <LinkTo tab="cases" id={request.case_id} onSelect={select}>Open linked assisted case</LinkTo>}
    </Panel>
    {requestTransitions[request.status] && <Panel title="Assess intake" subtitle="This intake decision does not approve or activate a workspace.">
      <form className="assisted-form" onSubmit={updateRequest}><label>Next status<select value={next} onChange={event => setNext(event.target.value)}>
        <option value="">Keep current status</option>{requestTransitions[request.status].map(item => <option key={item} value={item}>{label(item)}</option>)}
      </select></label>
      <label>Applicant-visible update<textarea rows={3} maxLength={1000} required={["APPROVED", "REJECTED", "ON_HOLD"].includes(next)} value={update} onChange={event => setUpdate(event.target.value)}/></label>
      <button className="button-secondary assisted-primary" disabled={busy || (!next && !update.trim())}>Save intake update</button></form></Panel>}
    {["IN_PROGRESS", "APPROVED"].includes(request.status) && !request.converted && <Panel title="Create an assisted case" subtitle="Check for an eligible existing draft first, or start a new organization draft. This does not send an administrator invitation.">
      <form className="assisted-form assisted-inline" onSubmit={lookup}><label>Find existing draft<input minLength={2} maxLength={120} placeholder={request.organization_name} value={search} onChange={event => { setSearch(event.target.value); setResults(null); setMatch(""); setConfirmConvert(false); }}/></label>
        <button className="button-secondary" disabled={searching || busy}>{searching ? "Searching…" : "Search"}</button></form>
      {matchError && <Notice error>{matchError}</Notice>}
      {results && <label className="assisted-filter">{results.length ? "Eligible draft organization" : "No eligible draft matches"}<select value={match} onChange={event => { setMatch(event.target.value); setConfirmConvert(false); }}>
        <option value="">Create a new draft</option>{results.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}</select></label>}
      <form className="assisted-form" onSubmit={event => {
        event.preventDefault();
        void mutate(() => assisted.convert(id, match), () => "Assisted case created.", value => {
          select("cases", value.case.id);
        });
      }}>
        <label className="assisted-check"><input type="checkbox" required checked={confirmConvert} onChange={event => setConfirmConvert(event.target.checked)}/> {match ? "Link the selected eligible draft" : "Create a new organization draft"}</label>
        <button className="button-secondary assisted-primary" disabled={busy || !confirmConvert}>Convert to case</button>
      </form></Panel>}
    <Panel title="Intake history">{events.length ? <ol className="assisted-history">{events.map((event, index) => <li key={event.created_at + index}>
      <div><strong>{label(event.event_type)}</strong>{event.to_status && <> · {label(event.to_status)}</>}</div><time dateTime={event.created_at}>{date(event.created_at)}</time>
    </li>)}</ol> : <p className="assisted-muted">No intake events recorded.</p>}</Panel>
  </>}/>;
}

const caseFields = ["organization_name", "organization_type", "administrator_name", "administrator_email", "administrator_phone", "administrator_title", "country", "county", "description", "notes"];
function CasePanel({ id, revision, check, select, mutate, busy }: Screen) {
  const load = useCallback((signal: AbortSignal) => assisted.case(id, signal), [id]);
  const state = useResource(load, true, check, revision);
  const [assignee, setAssignee] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"invite" | "resend" | "revoke" | null>(null);
  const item = state.data?.case;
  const editable = !!item && !["closed", "cancelled", "submitted", "active", "rejected", "withdrawn", "under_review", "action_required", "approved", "provisioning", "provisioning_failed"].includes(item.status.toLowerCase());
  const reps = useResource(assisted.representatives, editable, check, revision);
  const invitationId = item?.invitation_id;
  const invitationLoader = useCallback((signal: AbortSignal) => assisted.invitation(invitationId || "", signal), [invitationId]);
  const inviteState = useResource(invitationLoader, Boolean(invitationId), check, revision);
  const renderInvite = (invitation: Invitation) => {
    const expired = Date.parse(invitation.expires_at) <= Date.now();
    const pending = invitation.status === "pending" && !expired;
    return <>
      <Fields items={[["Recipient", invitation.email], ["Invitation", <Status value={expired && invitation.status === "pending" ? "expired" : invitation.status}/>], ["Email provider", <Status value={invitation.provider_status}/>], ["Expires", date(invitation.expires_at)]]}/>
      {pending && <div className="assisted-actions">
        <button className="button-secondary" disabled={busy} onClick={() => setConfirm("resend")}>Resend invitation</button>
        <button className="button-secondary assisted-danger" disabled={busy} onClick={() => setConfirm("revoke")}>Revoke invitation</button>
      </div>}
    </>;
  };
  return <Loaded state={state} render={({ case: onboardCase }) => {
    const email = record(onboardCase.details, "administrator_email");
    const status = inviteState.data?.invitation.status || onboardCase.invitation_status;
    const invitationExpired = !!inviteState.data && Date.parse(inviteState.data.invitation.expires_at) <= Date.now();
    const canInvite = editable && !!email && (!invitationId || ["revoked", "expired"].includes(status || "") || (status === "pending" && invitationExpired));
    return <>
      <Panel title={record(onboardCase.details, "organization_name") || "Assisted case"} subtitle={onboardCase.id}>
        <Fields items={[["Case status", <Status value={onboardCase.status}/>], ["Created", date(onboardCase.created_at)], ["Last updated", date(onboardCase.updated_at)], ["Assigned staff ID", onboardCase.assigned_to_user_id]]}/>
        <DetailFields details={onboardCase.details} keys={caseFields.filter(key => key !== "organization_name")}/>
        <div className="assisted-actions">{onboardCase.source_request_id && <LinkTo tab="requests" id={onboardCase.source_request_id} onSelect={select}>Open intake request</LinkTo>}
        {onboardCase.application_reference && <LinkTo tab="applications" id={onboardCase.application_reference} onSelect={select}>Open canonical application</LinkTo>}</div>
      </Panel>
      {editable && <Panel title="Assign a representative" subtitle="Current and prior case preparers cannot act as independent reviewers.">
        <Loaded state={reps} render={({ items }) => <form className="assisted-form" onSubmit={event => {
          event.preventDefault();
          if (assignee !== null) void mutate(() => assisted.assign(id, assignee, reason), () => "Case assignment updated.", () => { setAssignee(null); setReason(""); });
        }}>
          <label>Representative<select value={assignee ?? onboardCase.assigned_to_user_id ?? ""} onChange={event => setAssignee(event.target.value)}>
            <option value="">Unassigned</option>
            {onboardCase.assigned_to_user_id && !items.some(item => item.user_id === onboardCase.assigned_to_user_id) && <option value={onboardCase.assigned_to_user_id}>Current assignee (no longer eligible)</option>}
            {items.map(item => <option key={item.user_id} value={item.user_id}>{item.name} · {label(item.role)} · {item.open_case_count} open</option>)}
          </select></label>
          {!items.length && <p className="assisted-muted">No active representatives are eligible for assignment.</p>}
          <label>Assignment reason<input maxLength={500} value={reason} onChange={event => setReason(event.target.value)}/></label>
          <button className="button-secondary assisted-primary" disabled={busy || assignee === null || assignee === (onboardCase.assigned_to_user_id ?? "")}>Save assignment</button>
        </form>}/></Panel>}
      <Panel title="Administrator invitation" subtitle="Provider acceptance does not confirm delivery or the administrator’s acceptance.">
        {invitationId ? <Loaded state={inviteState} render={value => renderInvite(value.invitation)}/> : <p className="assisted-muted">No invitation has been sent.</p>}
        {canInvite && <button className="button-secondary" disabled={busy} onClick={() => setConfirm("invite")}>Invite administrator</button>}
        {confirm && <form className="assisted-form assisted-confirm" onSubmit={event => {
          event.preventDefault();
          if (confirm === "invite") void mutate(() => assisted.invite(id), value => value.email_accepted ? "The email provider accepted the administrator invitation. Delivery is not confirmed." : "Invitation created. Check email provider status.", () => setConfirm(null));
          else if (invitationId) void mutate(() => assisted.manageInvitation(invitationId, confirm), value => confirm === "revoke" ? "Invitation revoked." : value.email_accepted || value.email_provider_accepted ? "Replacement invitation accepted by the email provider. Delivery is not confirmed." : "Resend processed. Check email provider status.", () => setConfirm(null));
        }}>
          <p>{confirm === "invite" ? "Send the invitation to " + email + "?" : confirm === "resend" ? "Send a replacement link? The previous link will no longer work." : "Revoke this link? The recipient will no longer be able to accept it."}</p>
          <div className="assisted-actions"><button className={"button-secondary " + (confirm === "revoke" ? "assisted-danger" : "assisted-primary")} disabled={busy}>Confirm {confirm}</button><button type="button" className="button-secondary" onClick={() => setConfirm(null)} disabled={busy}>Cancel</button></div>
        </form>}
      </Panel>
    </>;
  }}/>;
}

type Correction = { section: string; requested_information: string; responsible_party: string; due_at: string };
const blankCorrection = (): Correction => ({ section: sections[0], requested_information: "", responsible_party: "applicant", due_at: "" });
const reviewDecisions = { start_review: "Start review", approve: "Approve", request_information: "Request corrections", request_verification: "Request supplemental verification", reject: "Reject" };
type Decision = keyof typeof reviewDecisions;
function EvidenceRow({ document, application, canReview, busy, mutate }: {
  document: EvidenceDocument; application: Application; canReview: boolean; busy: boolean; mutate: Screen["mutate"];
}) {
  const [decision, setDecision] = useState<"verify" | "request_reupload" | "">("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const url = assisted.evidenceDownload(application.organization_id, application.application_reference, document.id);
  const reviewableDocument = canReview && ["UPLOADED", "UNDER_REVIEW", "REUPLOAD_REQUIRED", "REJECTED"].includes(document.verification_status);
  return <li>
    <div><strong>{label(document.document_type)}</strong> · <Status value={document.verification_status}/>
      <p>{document.file_name} · Version {document.version} · {date(document.uploaded_at)}</p>
      {document.rejection_reason && <p>{document.rejection_reason}</p>}
      <div className="assisted-actions">
        {url && <a className="button-secondary" href={url} target="_blank" rel="noopener noreferrer">Download evidence for staff review</a>}
        {reviewableDocument && !decision && <button type="button" className="button-secondary" disabled={busy} onClick={() => setDecision("verify")}>Review document</button>}
      </div>
      {reviewableDocument && decision && <form className="assisted-form" onSubmit={event => {
        event.preventDefault();
        if (!confirmed || (decision === "request_reupload" && !reason.trim())) return;
        void mutate(() => assisted.reviewEvidence(application.application_reference, document.id, decision, reason, crypto.randomUUID()),
          value => value.status === "VERIFIED" ? "Document verified. This does not approve or activate the workspace." : "Replacement requested.",
          () => { setDecision(""); setReason(""); setConfirmed(false); });
      }}>
        <label>Document decision<select value={decision} onChange={event => { setDecision(event.target.value as "verify" | "request_reupload"); setConfirmed(false); }}>
          <option value="verify">Verify document</option><option value="request_reupload">Request replacement</option>
        </select></label>
        <label>{decision === "request_reupload" ? "Reason for replacement" : "Reviewer note (optional)"}<textarea required={decision === "request_reupload"} maxLength={1000} rows={2} value={reason} onChange={event => setReason(event.target.value)}/></label>
        <label className="assisted-check"><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>I reviewed this document and confirm the decision.</label>
        <div className="assisted-actions">
          <button className="button-secondary assisted-primary" disabled={busy || !confirmed || (decision === "request_reupload" && !reason.trim())}>Save document decision</button>
          <button type="button" className="button-secondary" disabled={busy} onClick={() => { setDecision(""); setReason(""); setConfirmed(false); }}>Cancel</button>
        </div>
      </form>}
    </div>
  </li>;
}

function OrganizationVerificationDecision({ application, busy, mutate }: { application: Application; busy: boolean; mutate: Screen["mutate"] }) {
  const [decision, setDecision] = useState<"approve" | "reject" | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("");
  const job = application.organization_verification_review;
  if (!job || job.status !== "review_required") return null;
  const canApprove = Boolean(application.evidence_documents?.length)
    && application.evidence_documents?.every(document => document.verification_status === "VERIFIED");
  return <Panel title="Organization verification decision" subtitle="Record the independent organization evidence decision. A separate canonical application approval is still required.">
    {!canApprove && <Notice>Review the current evidence before approving organization verification.</Notice>}
    <form className="assisted-form" onSubmit={event => {
      event.preventDefault();
      if (!decision || !confirmed || !reason.trim() || (decision === "approve" && !canApprove)) return;
      void mutate(() => assisted.decideOrganizationVerification(application.application_reference, job.job_id, decision, reason, crypto.randomUUID()),
        value => value.status === "verified" ? "Organization verification accepted. Check the separate application and provisioning status." : "Organization verification was not accepted.",
        () => { setDecision(""); setReason(""); setConfirmed(false); });
    }}>
      <label>Organization verification decision<select required value={decision} onChange={event => { setDecision(event.target.value as "approve" | "reject" | ""); setConfirmed(false); }}>
        <option value="">Select a decision</option><option value="approve" disabled={!canApprove}>Accept verification</option><option value="reject">Reject verification</option>
      </select></label>
      <label>Applicant-visible reason<textarea required maxLength={1000} rows={3} value={reason} onChange={event => setReason(event.target.value)}/></label>
      <label className="assisted-check"><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>Confirm this organization verification decision.</label>
      <button className="button-secondary assisted-primary" disabled={busy || !decision || !confirmed || (decision === "approve" && !canApprove)}>Save organization verification</button>
    </form>
  </Panel>;
}

function SupplementalVerification({ application, busy, mutate, canReview }: {
  application: Application; busy: boolean; mutate: Screen["mutate"]; canReview: boolean;
}) {
  const verification = application.supplemental_verification;
  const [decision, setDecision] = useState<"under_review" | "satisfied" | "rejected" | "">("");
  const [reason, setReason] = useState("");
  if (!verification) return null;
  return <Panel title="Supplemental verification" subtitle="This request is separate from organization verification and final application approval.">
    <Fields items={[["Status", <Status value={verification.status}/>], ["Requested evidence", verification.requirements.map(label).join(", ")], ["Applicant instructions", verification.customer_message], ["Evidence submitted", date(verification.submitted_at)]]}/>
    {canReview && ["SUBMITTED", "UNDER_REVIEW"].includes(verification.status) && <form className="assisted-form" onSubmit={event => {
      event.preventDefault();
      if (!decision || !reason.trim()) return;
      void mutate(() => assisted.reviewSupplemental(application.application_reference, verification.id, decision, reason),
        () => "Supplemental evidence decision recorded. Check the latest application status.", () => { setDecision(""); setReason(""); });
    }}>
      <label>Supplemental verification decision<select required value={decision} onChange={event => setDecision(event.target.value as typeof decision)}>
        <option value="">Select a decision</option>{verification.status === "SUBMITTED" && <option value="under_review">Start evidence review</option>}
        <option value="satisfied">Accept supplemental evidence</option><option value="rejected">Request replacement evidence</option>
      </select></label>
      <label>Applicant-visible explanation<textarea required maxLength={1000} rows={3} value={reason} onChange={event => setReason(event.target.value)}/></label>
      <button className="button-secondary assisted-primary" disabled={busy || !decision || !reason.trim()}>Save supplemental decision</button>
    </form>}
  </Panel>;
}

function ApplicationPanel({ id, revision, check, select, mutate, busy }: Screen) {
  const load = useCallback((signal: AbortSignal) => assisted.application(id, signal), [id]);
  const state = useResource(load, true, check, revision);
  const [decision, setDecision] = useState<Decision | "">("");
  const [reason, setReason] = useState("");
  const [evidenceTypes, setEvidenceTypes] = useState<string[]>([]);
  const [internal, setInternal] = useState("");
  const [retryConfirmed, setRetryConfirmed] = useState(false);
  const [resolvingCorrection, setResolvingCorrection] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [corrections, setCorrections] = useState<Correction[]>([blankCorrection()]);
  const [validation, setValidation] = useState("");
  const organizationId = state.data?.application.organization_id;
  const loadProvisioning = useCallback((signal: AbortSignal) => assisted.provisioning(organizationId || "", id, signal), [organizationId, id]);
  const provisioning = useResource(loadProvisioning, Boolean(organizationId), check, revision);
  const patchCorrection = (index: number, patch: Partial<Correction>) => setCorrections(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  function submitReview(event: FormEvent) {
    event.preventDefault();
    setValidation("");
    if (!decision || !reason.trim()) return;
    if (decision === "request_information" && corrections.some(row => !row.requested_information.trim() || (row.due_at && !(Date.parse(row.due_at) > Date.now())))) {
      setValidation("Enter each correction and use a future due date if one is provided."); return;
    }
    if (decision === "request_verification" && !evidenceTypes.length) {
      setValidation("Choose at least one evidence type."); return;
    }
    const body = { decision, reason: reason.trim(), internal_reason: internal.trim() || null,
      ...(decision === "request_verification" ? { evidence_required: evidenceTypes } : {}),
      ...(decision === "request_information" ? { information_requests: corrections.map(row => ({
        section: row.section, requested_information: row.requested_information.trim(), responsible_party: row.responsible_party,
        ...(row.due_at ? { due_at: new Date(row.due_at).toISOString() } : {}),
      })) } : {}) };
    void mutate(() => assisted.review(id, body), () => "Application decision saved. The API determines when the workspace is active.",
      () => { setDecision(""); setReason(""); setInternal(""); setCorrections([blankCorrection()]); setEvidenceTypes([]); setReviewConfirmed(false); });
  }
  return <Loaded state={state} render={({ application }) => {
    const reviewable = ["SUBMITTED", "UNDER_REVIEW", "ACTION_REQUIRED"].includes(application.status);
    const canRequestVerification = !!application.supplemental_evidence_types?.length
      && !["REQUESTED", "SUBMITTED", "UNDER_REVIEW"].includes(application.supplemental_verification?.status || "");
    const decisions = (Object.entries(reviewDecisions) as [Decision, string][]).filter(([key]) =>
      (key !== "start_review" || application.status === "SUBMITTED")
      && (key !== "request_verification" || canRequestVerification));
    return <>
      <Panel title={application.application_reference} subtitle={application.organization_name}>
        <Fields items={[["Method", "Assisted"], ["Current setup step", label(application.current_step)], ["Organization verification", <Status value={application.organization_verification_status}/>], ["Application status", <Status value={application.status}/>], ["Provisioning status", <Status value={application.provisioning_status}/>], ["Submitted", date(application.submitted_at)]]}/>
        {application.assisted_case_id && <LinkTo tab="cases" id={application.assisted_case_id} onSelect={select}>Open linked case</LinkTo>}
      </Panel>
      {reviewable && <Panel title="Independent application review" subtitle="A reviewer must not have prepared or worked on the case. Approval and workspace activation are separate.">
        <form className="assisted-form" onSubmit={submitReview}>
          <label>Decision<select required value={decision} onChange={event => { setDecision(event.target.value as Decision | ""); setReviewConfirmed(false); }}>
            <option value="">Select a decision</option>{decisions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
          <label>Applicant-visible reason<textarea required rows={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)}/></label>
          <label>Internal reason (optional)<textarea rows={3} maxLength={4000} value={internal} onChange={event => setInternal(event.target.value)}/></label>
          {decision === "request_information" && <>
            {corrections.map((row, index) => <fieldset key={index} className="assisted-form"><legend>Correction {index + 1}</legend>
              <label>Section<select value={row.section} onChange={event => patchCorrection(index, { section: event.target.value })}>{sections.map(section => <option key={section} value={section}>{label(section)}</option>)}</select></label>
              <label>Requested information<textarea required rows={3} maxLength={2000} value={row.requested_information} onChange={event => patchCorrection(index, { requested_information: event.target.value })}/></label>
              <label>Responsible party<select value={row.responsible_party} onChange={event => patchCorrection(index, { responsible_party: event.target.value })}><option value="applicant">Applicant</option><option value="business">Business</option><option value="representative">Representative</option></select></label>
              <label>Due date and time (optional, your browser time zone)<input type="datetime-local" value={row.due_at} onChange={event => patchCorrection(index, { due_at: event.target.value })}/></label>
              {corrections.length > 1 && <button type="button" className="button-secondary" onClick={() => setCorrections(rows => rows.filter((_, i) => i !== index))}>Remove correction</button>}
            </fieldset>)}
            <button type="button" className="button-secondary" disabled={corrections.length >= 20} onClick={() => setCorrections(rows => [...rows, blankCorrection()])}>Add another correction</button>
          </>}
          {decision === "request_verification" && <fieldset className="assisted-form"><legend>Required supplemental evidence</legend>
            {application.supplemental_evidence_types?.map(kind => <label className="assisted-check" key={kind}>
              <input type="checkbox" checked={evidenceTypes.includes(kind)} onChange={event => setEvidenceTypes(before => event.target.checked ? [...before, kind] : before.filter(value => value !== kind))}/>{label(kind)}
            </label>)}
          </fieldset>}
          {validation && <Notice error>{validation}</Notice>}
          {(decision === "approve" || decision === "reject") && <label className="assisted-check"><input type="checkbox" required checked={reviewConfirmed} onChange={event => setReviewConfirmed(event.target.checked)}/> Confirm {reviewDecisions[decision].toLowerCase()} for {id}</label>}
          <button className={"button-secondary " + (decision === "reject" ? "assisted-danger" : "assisted-primary")} disabled={busy || !decision}>Save review decision</button>
        </form></Panel>}
      <Panel title="Organization evidence" subtitle="Privately review the current submitted documents. Document verification is separate from application approval.">
        {application.evidence_documents === undefined ? <Notice error>The API does not provide scoped document review for this application.</Notice> :
          application.evidence_documents.length ? <ol className="assisted-history">{application.evidence_documents.map(document =>
            <EvidenceRow key={document.id} document={document} application={application} canReview={reviewable || application.status === "APPROVED"} busy={busy} mutate={mutate}/>)}</ol> :
            <p className="assisted-muted">No current evidence has been submitted for this application.</p>}
      </Panel>
      <SupplementalVerification application={application} canReview={reviewable} busy={busy} mutate={mutate}/>
      <OrganizationVerificationDecision application={application} busy={busy} mutate={mutate}/>
      {!!application.information_requests?.length && <Panel title="Correction history">
        <ol className="assisted-history">{application.information_requests.map(row => <li key={row.id}>
          <div><strong>{label(row.section)}</strong> · <Status value={row.status}/><p>{row.requested_information}</p>{row.response && <p>Response: {row.response}</p>}
            {reviewable && row.status === "responded" && (resolvingCorrection === row.id ?
              <form className="assisted-actions" onSubmit={event => {
                event.preventDefault();
                void mutate(() => assisted.resolveCorrection(id, row.id), () => "Correction response marked resolved.", () => setResolvingCorrection(""));
              }}>
                <button className="button-secondary assisted-primary" disabled={busy}>Confirm resolution</button>
                <button type="button" className="button-secondary" disabled={busy} onClick={() => setResolvingCorrection("")}>Cancel</button>
              </form> :
              <button type="button" className="button-secondary" disabled={busy} onClick={() => setResolvingCorrection(row.id)}>Resolve correction response</button>)}
          </div><span>{label(row.responsible_party)} · {date(row.due_at)}</span>
        </li>)}</ol></Panel>}
      <Panel title="Workspace provisioning" subtitle="Only the exact application’s provisioning record is shown.">
        <Loaded state={provisioning} render={data => {
          if (data.application_reference !== id) return <Notice error>The API returned a different application. No provisioning action is available here.</Notice>;
          const canRetry = ["APPROVED", "PROVISIONING_FAILED"].includes(data.application_status) && !["active", "completed", "processing", "succeeded"].includes(data.job?.status?.toLowerCase() || "");
          return <>
            <Fields items={[["Status", <Status value={data.provisioning_status}/>], ["Job", <Status value={data.job?.status}/>], ["Attempts", data.job?.attempt_count ?? "—"], ["Last error", data.job?.last_error_code ? label(data.job.last_error_code) : "—"], ["Completed", date(data.job?.completed_at)]]}/>
            {!data.job && <p className="assisted-muted">No provisioning attempt recorded.</p>}
            {!!data.steps.length && <ol className="assisted-history">{data.steps.map(step => <li key={step.attempt_number + ":" + step.step_order}>
              <div><strong>{label(step.step_key)}</strong> <Status value={step.status}/>{step.error_code && <p>{label(step.error_code)}</p>}</div><span>Attempt {step.attempt_number}</span>
            </li>)}</ol>}
            {canRetry && <form className="assisted-form" onSubmit={event => {
              event.preventDefault();
              void mutate(() => assisted.retry(application.organization_id, id), value => value.provisioning_status === "ACTIVE" ? "Workspace is active." : "Provisioning attempt completed. Check the recorded status.", () => setRetryConfirmed(false));
            }}>
              <label className="assisted-check"><input type="checkbox" required checked={retryConfirmed} onChange={event => setRetryConfirmed(event.target.checked)}/> Confirm provisioning retry for {id}</label>
              <button className="button-secondary assisted-primary" disabled={busy || !retryConfirmed}>Retry provisioning</button>
            </form>}
          </>;
        }}/>
      </Panel>
    </>;
  }}/>;
}
