import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { AdminApiError, adminDownload, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import "./public-contact-inbox.css";

type ContactEnquiry = {
  id: string;
  reference: string;
  type: string;
  source: string;
  full_name: string;
  email: string;
  organization: string | null;
  subject: string;
  initial_message: string;
  status: string;
  priority: string;
  sales_stage: string | null;
  details: Record<string, unknown>;
  assigned_to: string | null;
  is_read: boolean;
  sla_due_at: string | null;
  escalation_level: number;
  next_follow_up_at: string | null;
  demo_scheduled_at: string | null;
  created_at: string | null;
  updated_at: string | null;
};

type ContactMessage = {
  id: string;
  sender_type: string;
  message: string;
  message_type: string;
  email_delivery_status: string;
  created_at: string | null;
};

type ContactNote = {
  id: string;
  administrator_id: string;
  note: string;
  created_at: string | null;
};

type ContactActivity = {
  id: string;
  administrator_id: string;
  activity_type: string;
  summary: string;
  scheduled_at: string | null;
  created_at: string | null;
};

type ContactNotification = {
  id: string;
  purpose: string;
  status: string;
  outbox_status: string;
};

type ContactEmailEvent = {
  id: string;
  provider: string;
  event_type: string;
  event_timestamp: string | null;
};

type ContactStatusHistory = {
  from_status: string | null;
  to_status: string;
  actor_type: string;
  created_at: string | null;
};

type ContactDetail = {
  enquiry: ContactEnquiry;
  messages: ContactMessage[];
  internal_notes: ContactNote[];
  activities: ContactActivity[];
  notifications: ContactNotification[];
  email_events: ContactEmailEvent[];
  status_history: ContactStatusHistory[];
};

type DocumentRequirement = {
  id: string;
  title: string;
  description: string;
  required: boolean;
  status: string;
  due_at: string | null;
};

type ContactDocument = {
  id: string;
  requirement_id: string | null;
  file_name: string;
  content_type: string;
  size_bytes: number;
  review_status: string;
  review_message: string | null;
  created_at: string | null;
  reviewed_at: string | null;
};

type ContactDocuments = {
  items: ContactDocument[];
  requirements: DocumentRequirement[];
};

type Administrator = { id: string; username: string };
type ContactStatistics = {
  total: number;
  unread: number;
  failed_notifications: number;
  overdue: number;
  awaiting_assignment: number;
  assigned: number;
  by_priority: Record<string, number>;
  workload_by_assignee: Record<string, number>;
  average_response_seconds: number | null;
  average_resolution_seconds: number | null;
};
type Filters = {
  type: string;
  status: string;
  unread: string;
  email_status: string;
};
type ContactInboxProps = {
  token: string;
  isDevelopmentPreview: boolean;
  refreshKey: number;
};

const PAGE_SIZE = 25;
const CONTACT_STATUSES = [
  "new",
  "open",
  "under_review",
  "assigned",
  "in_progress",
  "waiting_for_customer",
  "approved",
  "on_hold",
  "escalated",
  "resolved",
  "awaiting_confirmation",
  "closed",
  "reopened",
  "rejected",
  "cancelled",
];
const PRIORITIES = ["low", "normal", "high", "urgent", "critical"];
const SALES_STAGES = ["new_lead", "qualified", "proposal_sent", "negotiation", "won", "lost"];
const DOCUMENT_REVIEW_STATES = ["accepted", "replacement_required", "rejected"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "Not measurable";
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}s`;
  if (rounded < 3600) return `${Math.round(rounded / 60)}m`;
  if (rounded < 86400) return `${Math.round(rounded / 3600)}h`;
  return `${Math.round(rounded / 86400)}d`;
}

function parseEnquiry(value: unknown): ContactEnquiry {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || typeof value.reference !== "string"
    || typeof value.type !== "string"
    || typeof value.source !== "string"
    || typeof value.full_name !== "string"
    || typeof value.email !== "string"
    || (value.organization !== null && typeof value.organization !== "string")
    || typeof value.subject !== "string"
    || typeof value.initial_message !== "string"
    || typeof value.status !== "string"
    || typeof value.priority !== "string"
    || (value.sales_stage !== null && typeof value.sales_stage !== "string")
    || !isRecord(value.details)
    || (value.assigned_to !== null && typeof value.assigned_to !== "string")
    || typeof value.is_read !== "boolean"
    || (value.sla_due_at !== null && typeof value.sla_due_at !== "string")
    || typeof value.escalation_level !== "number"
    || (value.next_follow_up_at !== null && typeof value.next_follow_up_at !== "string")
    || (value.demo_scheduled_at !== null && typeof value.demo_scheduled_at !== "string")
    || (value.created_at !== null && typeof value.created_at !== "string")
    || (value.updated_at !== null && typeof value.updated_at !== "string")
  ) {
    throw new AdminApiError("The contact inbox returned an invalid enquiry.", 502);
  }
  return value as ContactEnquiry;
}

function parseArray<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
  label: string,
): T[] {
  if (!Array.isArray(value)) {
    throw new AdminApiError(`The contact inbox returned invalid ${label}.`, 502);
  }
  return value.map(parseItem);
}

function parseDetail(value: unknown): ContactDetail {
  if (!isRecord(value) || !isRecord(value.enquiry)) {
    throw new AdminApiError("The contact inbox returned invalid enquiry details.", 502);
  }
  const parseMessage = (item: unknown): ContactMessage => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.sender_type !== "string"
      || typeof item.message !== "string"
      || typeof item.message_type !== "string"
      || typeof item.email_delivery_status !== "string"
      || (item.created_at !== null && typeof item.created_at !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid message.", 502);
    return item as ContactMessage;
  };
  const parseNote = (item: unknown): ContactNote => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.administrator_id !== "string"
      || typeof item.note !== "string"
      || (item.created_at !== null && typeof item.created_at !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid internal note.", 502);
    return item as ContactNote;
  };
  const parseActivity = (item: unknown): ContactActivity => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.administrator_id !== "string"
      || typeof item.activity_type !== "string"
      || typeof item.summary !== "string"
      || (item.scheduled_at !== null && typeof item.scheduled_at !== "string")
      || (item.created_at !== null && typeof item.created_at !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid activity.", 502);
    return item as ContactActivity;
  };
  const parseNotification = (item: unknown): ContactNotification => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.purpose !== "string"
      || typeof item.status !== "string"
      || typeof item.outbox_status !== "string"
    ) throw new AdminApiError("The contact inbox returned an invalid notification.", 502);
    return item as ContactNotification;
  };
  const parseEmailEvent = (item: unknown): ContactEmailEvent => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.provider !== "string"
      || typeof item.event_type !== "string"
      || (item.event_timestamp !== null && typeof item.event_timestamp !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid delivery event.", 502);
    return item as ContactEmailEvent;
  };
  const parseStatus = (item: unknown): ContactStatusHistory => {
    if (
      !isRecord(item)
      || (item.from_status !== null && typeof item.from_status !== "string")
      || typeof item.to_status !== "string"
      || typeof item.actor_type !== "string"
      || (item.created_at !== null && typeof item.created_at !== "string")
    ) throw new AdminApiError("The contact inbox returned invalid status history.", 502);
    return item as ContactStatusHistory;
  };
  return {
    enquiry: parseEnquiry(value.enquiry),
    messages: parseArray(value.messages, parseMessage, "messages"),
    internal_notes: parseArray(value.internal_notes, parseNote, "internal notes"),
    activities: parseArray(value.activities, parseActivity, "activities"),
    notifications: parseArray(value.notifications, parseNotification, "notifications"),
    email_events: parseArray(value.email_events, parseEmailEvent, "delivery events"),
    status_history: parseArray(value.status_history, parseStatus, "status history"),
  };
}

function parseDocuments(value: unknown): ContactDocuments {
  if (!isRecord(value) || !Array.isArray(value.items) || !Array.isArray(value.requirements)) {
    throw new AdminApiError("The contact inbox returned invalid document details.", 502);
  }
  const items = value.items.map((item): ContactDocument => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || (item.requirement_id !== null && typeof item.requirement_id !== "string")
      || typeof item.file_name !== "string"
      || typeof item.content_type !== "string"
      || typeof item.size_bytes !== "number"
      || typeof item.review_status !== "string"
      || (item.review_message !== null && typeof item.review_message !== "string")
      || (item.created_at !== null && typeof item.created_at !== "string")
      || (item.reviewed_at !== null && typeof item.reviewed_at !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid document.", 502);
    return item as ContactDocument;
  });
  const requirements = value.requirements.map((item): DocumentRequirement => {
    if (
      !isRecord(item)
      || typeof item.id !== "string"
      || typeof item.title !== "string"
      || typeof item.description !== "string"
      || typeof item.required !== "boolean"
      || typeof item.status !== "string"
      || (item.due_at !== null && typeof item.due_at !== "string")
    ) throw new AdminApiError("The contact inbox returned an invalid document requirement.", 502);
    return item as DocumentRequirement;
  });
  return { items, requirements };
}

function errorMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return "Your administrator session expired. Sign in again, then retry.";
    if (error.status === 403) return "Your account is not authorized to manage public enquiries.";
    if (error.status === 0 || error.status >= 500) {
      return "The API could not confirm this action. Refresh the record before retrying.";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function detailPath(enquiryId: string): string {
  return `/api/v1/admin/contact/enquiries/${encodeURIComponent(enquiryId)}`;
}

function detailOf(value: unknown): ContactDetail {
  return parseDetail(value);
}

function parseCount(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new AdminApiError(`The contact inbox returned an invalid ${label}.`, 502);
  }
  return value;
}

function displayDetail(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return "—";
  return String(value);
}

export function PublicContactInbox({
  token,
  isDevelopmentPreview,
  refreshKey,
}: ContactInboxProps) {
  const [items, setItems] = useState<ContactEnquiry[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [documents, setDocuments] = useState<ContactDocuments | null>(null);
  const [documentsError, setDocumentsError] = useState("");
  const [administrators, setAdministrators] = useState<Administrator[]>([]);
  const [statistics, setStatistics] = useState<ContactStatistics | null>(null);
  const [statisticsError, setStatisticsError] = useState("");
  const [filterDraft, setFilterDraft] = useState<Filters>({
    type: "",
    status: "",
    unread: "",
    email_status: "",
  });
  const [filters, setFilters] = useState<Filters>(filterDraft);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [statusChoice, setStatusChoice] = useState("");
  const [priorityChoice, setPriorityChoice] = useState("");
  const [salesStage, setSalesStage] = useState("");
  const [salesStageReason, setSalesStageReason] = useState("");
  const [assignee, setAssignee] = useState("");
  const [reply, setReply] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [activityNote, setActivityNote] = useState("");
  const [escalationReason, setEscalationReason] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [demoDate, setDemoDate] = useState("");
  const [requirementTitle, setRequirementTitle] = useState("");
  const [requirementDescription, setRequirementDescription] = useState("");
  const [requiredDocument, setRequiredDocument] = useState(true);
  const [documentDecisions, setDocumentDecisions] = useState<
    Record<string, { status: string; message: string }>
  >({});
  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const replyIdempotency = useRef<{ message: string; key: string } | null>(null);
  const requirementIdempotency = useRef<{ payload: string; key: string } | null>(null);
  const documentIdempotency = useRef(new Map<string, { payload: string; key: string }>());

  useEffect(() => {
    if (isDevelopmentPreview) return;
    let active = true;
    setListLoading(true);
    setListError("");
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(PAGE_SIZE),
      sort: "created_at",
      order: "desc",
    });
    if (search) params.set("search", search);
    if (filters.type) params.set("type", filters.type);
    if (filters.status) params.set("status", filters.status);
    if (filters.unread) params.set("unread", filters.unread);
    if (filters.email_status) params.set("email_status", filters.email_status);
    void adminRequest<unknown>(
      `/api/v1/admin/contact/enquiries?${params.toString()}`,
      token,
    ).then((value) => {
      if (
        !isRecord(value)
        || !Array.isArray(value.items)
        || typeof value.total !== "number"
        || !Number.isSafeInteger(value.total)
        || value.total < 0
      ) {
        throw new AdminApiError("The contact inbox returned an invalid enquiry list.", 502);
      }
      const nextItems = value.items.map(parseEnquiry);
      if (!active) return;
      setItems(nextItems);
      setTotal(value.total as number);
      setSelectedId((current) =>
        current && nextItems.some((item) => item.id === current)
          ? current
          : nextItems[0]?.id ?? "",
      );
    }).catch((error: unknown) => {
      if (active) setListError(errorMessage(error));
    }).finally(() => {
      if (active) setListLoading(false);
    });
    return () => { active = false; };
  }, [filters, isDevelopmentPreview, page, refreshKey, revision, search, token]);

  useEffect(() => {
    if (isDevelopmentPreview) return;
    let active = true;
    setStatisticsError("");
    void adminRequest<unknown>("/api/v1/admin/contact/statistics", token)
      .then((value) => {
        if (!isRecord(value)) {
          throw new AdminApiError("The contact inbox returned invalid summary data.", 502);
        }
        if (!active) return;
        setStatistics({
          total: parseCount(value.total, "total count"),
          unread: parseCount(value.unread, "unread count"),
          failed_notifications: parseCount(value.failed_notifications, "failed notification count"),
          overdue: parseCount(value.contact_overdue, "overdue contact count")
            + parseCount(value.sales_overdue, "overdue Sales count")
            + parseCount(value.support_overdue, "overdue Support count")
            + parseCount(value.security_overdue, "overdue Security count"),
          awaiting_assignment: parseCount(value.awaiting_assignment, "awaiting assignment count"),
          assigned: parseCount(value.assigned, "assigned open count"),
          by_priority: isRecord(value.by_priority)
            ? Object.fromEntries(Object.entries(value.by_priority)
              .filter((entry): entry is [string, number] => typeof entry[1] === "number"))
            : {},
          workload_by_assignee: isRecord(value.workload_by_assignee)
            ? Object.fromEntries(Object.entries(value.workload_by_assignee)
              .filter((entry): entry is [string, number] => typeof entry[1] === "number"))
            : {},
          average_response_seconds: typeof value.average_response_seconds === "number"
            ? value.average_response_seconds
            : null,
          average_resolution_seconds: typeof value.average_resolution_seconds === "number"
            ? value.average_resolution_seconds
            : null,
        });
      })
      .catch((error: unknown) => {
        if (active) setStatisticsError(errorMessage(error));
      });
    void adminRequest<unknown>("/api/v1/admin/contact/administrators", token)
      .then((value) => {
        if (!isRecord(value) || !Array.isArray(value.items)) {
          throw new AdminApiError("The contact inbox returned an invalid administrator list.", 502);
        }
        const next = value.items.map((item): Administrator => {
          if (!isRecord(item) || typeof item.id !== "string" || typeof item.username !== "string") {
            throw new AdminApiError("The contact inbox returned an invalid administrator.", 502);
          }
          return { id: item.id, username: item.username };
        });
        if (active) setAdministrators(next);
      })
      .catch((error: unknown) => {
        if (active) setActionError(errorMessage(error));
      });
    return () => { active = false; };
  }, [isDevelopmentPreview, refreshKey, revision, token]);

  useEffect(() => {
    if (isDevelopmentPreview || !selectedId) {
      setDetail(null);
      setDocuments(null);
      setDetailLoading(false);
      return;
    }
    let active = true;
    setDetail(null);
    setDocuments(null);
    setDetailLoading(true);
    setDetailError("");
    setDocumentsError("");
    const path = detailPath(selectedId);
    void adminRequest<unknown>(path, token)
      .then((value) => {
        const parsed = detailOf(value);
        if (!active) return;
        setDetail(parsed);
        setStatusChoice(parsed.enquiry.status);
        setPriorityChoice(parsed.enquiry.priority);
        setSalesStage(parsed.enquiry.sales_stage ?? "new_lead");
        setAssignee(parsed.enquiry.assigned_to ?? "");
      })
      .catch((error: unknown) => {
        if (active) setDetailError(errorMessage(error));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    void adminRequest<unknown>(`${path}/documents`, token)
      .then((value) => {
        if (active) setDocuments(parseDocuments(value));
      })
      .catch((error: unknown) => {
        if (active) setDocumentsError(errorMessage(error));
      });
    return () => { active = false; };
  }, [isDevelopmentPreview, refreshKey, revision, selectedId, token]);

  async function performAction(
    label: string,
    path: string,
    payload: unknown,
    method: "POST" | "PATCH" = "POST",
    idempotencyKey?: string,
  ): Promise<boolean> {
    setActionBusy(label);
    setActionError("");
    setNotice("");
    try {
      await adminMutation<unknown>(path, token, payload, { method, idempotencyKey });
      setNotice(`${label} saved.`);
      setRevision((value) => value + 1);
      return true;
    } catch (error) {
      setActionError(errorMessage(error));
      return false;
    } finally {
      setActionBusy("");
    }
  }

  async function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = reply.trim();
    if (!selectedId || !message) return;
    try {
      if (!replyIdempotency.current || replyIdempotency.current.message !== message) {
        replyIdempotency.current = { message, key: crypto.randomUUID() };
      }
    } catch {
      setActionError("This browser could not securely prepare the reply. Try again in a current browser.");
      return;
    }
    const saved = await performAction(
      "Customer-visible reply",
      `${detailPath(selectedId)}/reply`,
      { message },
      "POST",
      replyIdempotency.current.key,
    );
    if (saved) {
      setReply("");
      replyIdempotency.current = null;
    }
  }

  async function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = internalNote.trim();
    if (!selectedId || !note) return;
    if (await performAction("Internal note", `${detailPath(selectedId)}/notes`, { note })) {
      setInternalNote("");
    }
  }

  async function submitActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const summary = activityNote.trim();
    if (!selectedId || !summary) return;
    if (await performAction(
      "Sales activity",
      `${detailPath(selectedId)}/sales-activities`,
      { activity_type: "note", summary },
    )) setActivityNote("");
  }

  async function submitDocumentRequirement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      title: requirementTitle.trim(),
      description: requirementDescription.trim(),
      required: requiredDocument,
    };
    if (!selectedId || !payload.title || !payload.description) return;
    const fingerprint = JSON.stringify(payload);
    try {
      if (!requirementIdempotency.current || requirementIdempotency.current.payload !== fingerprint) {
        requirementIdempotency.current = { payload: fingerprint, key: crypto.randomUUID() };
      }
    } catch {
      setActionError("This browser could not securely prepare the document request. Try a current browser.");
      return;
    }
    if (await performAction(
      "Document requirement",
      `${detailPath(selectedId)}/document-requirements`,
      payload,
      "POST",
      requirementIdempotency.current.key,
    )) {
      setRequirementTitle("");
      setRequirementDescription("");
      requirementIdempotency.current = null;
    }
  }

  async function reviewDocument(
    document: ContactDocument,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const decision = documentDecisions[document.id] ?? {
      status: "accepted",
      message: "",
    };
    const payload = { status: decision.status, message: decision.message.trim() };
    const fingerprint = JSON.stringify(payload);
    const current = documentIdempotency.current.get(document.id);
    let requestKey = current?.payload === fingerprint ? current.key : "";
    try {
      if (!requestKey) {
        requestKey = crypto.randomUUID();
        documentIdempotency.current.set(document.id, { payload: fingerprint, key: requestKey });
      }
    } catch {
      setActionError("This browser could not securely prepare the document review. Try a current browser.");
      return;
    }
    await performAction(
      "Document review",
      `${detailPath(selectedId)}/documents/${encodeURIComponent(document.id)}/review`,
      payload,
      "POST",
      requestKey,
    );
  }

  async function downloadDocument(document: ContactDocument) {
    setActionBusy(`Download ${document.file_name}`);
    setActionError("");
    try {
      const blob = await adminDownload(
        `${detailPath(selectedId)}/documents/${encodeURIComponent(document.id)}/download`,
        token,
      );
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = document.file_name;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setActionBusy("");
    }
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({ ...filterDraft });
    setSearch(searchDraft.trim());
    setPage(1);
  }

  if (isDevelopmentPreview) {
    return (
      <section className="contact-inbox-preview state-card state-card--neutral" role="status">
        <ShieldAlert size={20} aria-hidden="true" />
        <div>
          <h1>Public contact inbox</h1>
          <p>Contact records are not included in the developer preview. Sign in with an authorized platform administrator to access live enquiries.</p>
        </div>
      </section>
    );
  }

  const activeDetail = detail?.enquiry.id === selectedId ? detail : null;
  const enquiry = activeDetail?.enquiry;
  const basePath = selectedId ? detailPath(selectedId) : "";

  return (
    <section className="contact-inbox" aria-labelledby="contact-inbox-title">
      <header className="contact-inbox__header">
        <div>
          <p className="eyebrow">Communications</p>
          <h1 id="contact-inbox-title">Public contact inbox</h1>
          <p>Review and respond to Sales, Support, Security and general enquiries.</p>
        </div>
        <button
          className="button button--secondary"
          type="button"
          disabled={listLoading || detailLoading}
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </header>

      <div className="contact-inbox__metrics" aria-label="Contact inbox summary">
        <div><span>Total enquiries</span><strong>{statistics?.total ?? "—"}</strong></div>
        <div><span>Unread</span><strong>{statistics?.unread ?? "—"}</strong></div>
        <div><span>Awaiting assignment</span><strong>{statistics?.awaiting_assignment ?? "—"}</strong></div>
        <div><span>Assigned open</span><strong>{statistics?.assigned ?? "—"}</strong></div>
        <div><span>Overdue first response</span><strong>{statistics?.overdue ?? "—"}</strong></div>
        <div><span>Failed notifications</span><strong>{statistics?.failed_notifications ?? "—"}</strong></div>
        <div>
          <span>Average first response</span>
          <strong>
            {statistics?.average_response_seconds == null
              ? "Not measurable"
              : formatDuration(statistics.average_response_seconds)}
          </strong>
        </div>
        <div>
          <span>Average resolution</span>
          <strong>
            {statistics?.average_resolution_seconds == null
              ? "Not measurable"
              : formatDuration(statistics.average_resolution_seconds)}
          </strong>
        </div>
      </div>
      {statisticsError && <p className="contact-inbox__error" role="alert">Summary unavailable: {statisticsError}</p>}

      <div className="contact-inbox__workspace">
        <aside className="contact-inbox__queue" aria-label="Enquiry queue">
          <form className="contact-inbox__filters" onSubmit={applyFilters}>
            <label>
              Search
              <input
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Reference, name, email or subject"
              />
            </label>
            <div className="contact-inbox__filter-row">
              <label>
                Type
                <select value={filterDraft.type} onChange={(event) => setFilterDraft((value) => ({ ...value, type: event.target.value }))}>
                  <option value="">All types</option>
                  <option value="sales">Sales</option>
                  <option value="support">Support</option>
                  <option value="security">Security</option>
                  <option value="contact">General</option>
                </select>
              </label>
              <label>
                Status
                <select value={filterDraft.status} onChange={(event) => setFilterDraft((value) => ({ ...value, status: event.target.value }))}>
                  <option value="">All statuses</option>
                  {CONTACT_STATUSES.map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
                </select>
              </label>
            </div>
            <div className="contact-inbox__filter-row">
              <label>
                Read state
                <select value={filterDraft.unread} onChange={(event) => setFilterDraft((value) => ({ ...value, unread: event.target.value }))}>
                  <option value="">All</option>
                  <option value="true">Unread</option>
                  <option value="false">Read</option>
                </select>
              </label>
              <label>
                Email state
                <select value={filterDraft.email_status} onChange={(event) => setFilterDraft((value) => ({ ...value, email_status: event.target.value }))}>
                  <option value="">All</option>
                  <option value="queued">Queued</option>
                  <option value="dead_letter">Failed / dead-lettered</option>
                  <option value="delivered">Delivered event</option>
                  <option value="bounced">Bounced</option>
                  <option value="complained">Complaint</option>
                </select>
              </label>
            </div>
            <button className="button button--primary" type="submit">Apply filters</button>
          </form>

          {listError && (
            <div className="contact-inbox__error" role="alert">
              <p>{listError}</p>
              <button type="button" className="button button--secondary" onClick={() => setRevision((value) => value + 1)}>Try again</button>
            </div>
          )}
          {listLoading && <p className="contact-inbox__empty" role="status">Loading enquiries…</p>}
          {!listLoading && !listError && items.length === 0 && (
            <p className="contact-inbox__empty">No enquiries match these filters.</p>
          )}
          <ul className="contact-inbox__list" aria-busy={listLoading}>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`contact-inbox__row${item.id === selectedId ? " contact-inbox__row--selected" : ""}${!item.is_read ? " contact-inbox__row--unread" : ""}`}
                  aria-current={item.id === selectedId ? "true" : undefined}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="contact-inbox__row-top">
                    <strong>{item.subject}</strong>
                    <span className={`contact-inbox__type contact-inbox__type--${item.type}`}>{formatStatus(item.type)}</span>
                  </span>
                  <span>{item.full_name} · {item.organization || "No organization"}</span>
                  <span className="contact-inbox__row-bottom">
                    <span>{item.reference}</span>
                    <span>{formatStatus(item.status)}</span>
                  </span>
                  <time dateTime={item.created_at ?? undefined}>{formatTimestamp(item.created_at)}</time>
                </button>
              </li>
            ))}
          </ul>
          <div className="contact-inbox__pagination">
            <span>{total ? `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}` : "0 enquiries"}</span>
            <div>
              <button type="button" aria-label="Previous enquiry page" disabled={page <= 1 || listLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Next enquiry page" disabled={page * PAGE_SIZE >= total || listLoading} onClick={() => setPage((value) => value + 1)}>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </aside>

        <div className="contact-inbox__detail">
          {!selectedId && !listLoading && (
            <div className="contact-inbox__empty">
              <h2>Select an enquiry</h2>
              <p>Choose an item from the queue to review its details and take action.</p>
            </div>
          )}
          {detailLoading && <p role="status">Loading enquiry details…</p>}
          {detailError && (
            <div className="contact-inbox__error" role="alert">
              <p>{detailError}</p>
              <button type="button" className="button button--secondary" onClick={() => setRevision((value) => value + 1)}>Try again</button>
            </div>
          )}
          {actionError && <p className="contact-inbox__error" role="alert">{actionError}</p>}
          {notice && <p className="contact-inbox__notice" role="status">{notice}</p>}

          {enquiry && activeDetail && (
            <>
              <header className="contact-inbox__record-header">
                <div>
                  <p className="eyebrow">{formatStatus(enquiry.type)} enquiry · {enquiry.reference}</p>
                  <h2>{enquiry.subject}</h2>
                  <p>{enquiry.full_name} · <a href={`mailto:${encodeURIComponent(enquiry.email)}`}>{enquiry.email}</a></p>
                </div>
                {!enquiry.is_read && (
                  <button
                    className="button button--secondary"
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void performAction("Mark as read", basePath, { is_read: true }, "PATCH")}
                  >
                    Mark as read
                  </button>
                )}
              </header>

              {enquiry.type === "security" && (
                <p className="contact-inbox__security-note" role="note">
                  <ShieldAlert size={17} aria-hidden="true" />
                  Restricted security report. Handle details only in this authorized Super Admin workspace.
                </p>
              )}

              <dl className="contact-inbox__metadata">
                <div><dt>Organization</dt><dd>{enquiry.organization || "Not provided"}</dd></div>
                <div><dt>Submitted</dt><dd>{formatTimestamp(enquiry.created_at)}</dd></div>
                <div><dt>Source</dt><dd>{formatStatus(enquiry.source)}</dd></div>
                <div><dt>Assigned to</dt><dd>{administrators.find((item) => item.id === enquiry.assigned_to)?.username ?? "Unassigned"}</dd></div>
                <div><dt>First response SLA</dt><dd>{formatTimestamp(enquiry.sla_due_at)}</dd></div>
                <div><dt>Escalation level</dt><dd>{enquiry.escalation_level}</dd></div>
              </dl>

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-message-title">
                <h3 id="contact-inbox-message-title">Initial message</h3>
                <p className="contact-inbox__message">{enquiry.initial_message}</p>
                {Object.keys(enquiry.details).length > 0 && (
                  <dl className="contact-inbox__details">
                    {Object.entries(enquiry.details).map(([key, value]) => (
                      <div key={key}><dt>{formatStatus(key)}</dt><dd>{displayDetail(value)}</dd></div>
                    ))}
                  </dl>
                )}
              </section>

              <section className="contact-inbox__actions" aria-label="Enquiry workflow">
                <label>
                  Status
                  <select value={statusChoice} onChange={(event) => setStatusChoice(event.target.value)}>
                    {CONTACT_STATUSES
                      .filter((status) => (
                        status !== "resolved"
                        || !["support", "security"].includes(enquiry.type)
                        || status === enquiry.status
                      ))
                      .map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
                  </select>
                </label>
                <label>
                  Internal priority
                  <select value={priorityChoice} onChange={(event) => setPriorityChoice(event.target.value)}>
                    {PRIORITIES.map((priority) => <option key={priority} value={priority}>{formatStatus(priority)}</option>)}
                  </select>
                </label>
                <button
                  className="button button--primary"
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void performAction("Enquiry status and priority", basePath, {
                    status: statusChoice,
                    priority: priorityChoice,
                  }, "PATCH")}
                >
                  Save workflow
                </button>
                <label>
                  Assign to
                  <select value={assignee} onChange={(event) => setAssignee(event.target.value)}>
                    <option value="">Unassigned</option>
                    {administrators.map((item) => <option key={item.id} value={item.id}>{item.username}</option>)}
                  </select>
                </label>
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => void performAction("Assignment", `${basePath}/assign`, { assigned_to: assignee || null })}
                >
                  Save assignment
                </button>
              </section>

              {enquiry.type === "sales" && (
                <section className="contact-inbox__section" aria-labelledby="contact-sales-title">
                  <h3 id="contact-sales-title">Sales pipeline</h3>
                  <div className="contact-inbox__actions">
                    <label>
                      Lead stage
                      <select value={salesStage} onChange={(event) => setSalesStage(event.target.value)}>
                        {SALES_STAGES.map((stage) => <option key={stage} value={stage}>{formatStatus(stage)}</option>)}
                        {salesStage === "demo_scheduled" && <option value="demo_scheduled">Demo scheduled</option>}
                      </select>
                    </label>
                    {["won", "lost"].includes(salesStage) && (
                      <label>
                        Outcome reason
                        <input value={salesStageReason} onChange={(event) => setSalesStageReason(event.target.value)} maxLength={2000} />
                      </label>
                    )}
                    <button
                      className="button button--secondary"
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void performAction("Sales stage", basePath, {
                        sales_stage: salesStage,
                        ...(["won", "lost"].includes(salesStage) ? { sales_stage_reason: salesStageReason } : {}),
                      }, "PATCH")}
                    >
                      Save stage
                    </button>
                  </div>
                  <form className="contact-inbox__inline-form" onSubmit={(event) => {
                    event.preventDefault();
                    if (!demoDate) return;
                    const scheduledAt = new Date(demoDate);
                    if (Number.isNaN(scheduledAt.getTime())) {
                      setActionError("Choose a valid demonstration date and time.");
                      return;
                    }
                    void performAction("Demo schedule", `${basePath}/schedule-demo`, {
                      scheduled_at: scheduledAt.toISOString(),
                    });
                  }}>
                    <label>
                      Schedule a demo
                      <input type="datetime-local" value={demoDate} onChange={(event) => setDemoDate(event.target.value)} required />
                    </label>
                    <button className="button button--secondary" type="submit" disabled={Boolean(actionBusy)}>Schedule and notify</button>
                  </form>
                  <form className="contact-inbox__inline-form" onSubmit={submitActivity}>
                    <label>
                      Record a Sales activity
                      <input value={activityNote} onChange={(event) => setActivityNote(event.target.value)} maxLength={2000} required placeholder="Call, meeting, or follow-up summary" />
                    </label>
                    <button className="button button--secondary" type="submit" disabled={Boolean(actionBusy)}>Add activity</button>
                  </form>
                </section>
              )}

              {["support", "security"].includes(enquiry.type) && (
                <section className="contact-inbox__section" aria-label={`${formatStatus(enquiry.type)} resolution actions`}>
                  <h3>{formatStatus(enquiry.type)} handling</h3>
                  <form className="contact-inbox__inline-form" onSubmit={(event) => {
                    event.preventDefault();
                    void performAction("Escalation", `${basePath}/escalate`, { reason: escalationReason });
                  }}>
                    <label>
                      Escalation reason
                      <input value={escalationReason} onChange={(event) => setEscalationReason(event.target.value)} minLength={3} maxLength={2000} required />
                    </label>
                    <button className="button button--secondary" type="submit" disabled={Boolean(actionBusy)}>Escalate</button>
                  </form>
                  <form className="contact-inbox__inline-form" onSubmit={(event) => {
                    event.preventDefault();
                    void performAction("Resolution", `${basePath}/resolve`, { resolution_note: resolutionNote });
                  }}>
                    <label>
                      Resolution note (optional)
                      <input value={resolutionNote} onChange={(event) => setResolutionNote(event.target.value)} maxLength={2000} />
                    </label>
                    <button className="button button--primary" type="submit" disabled={Boolean(actionBusy)}>Resolve ticket</button>
                  </form>
                </section>
              )}

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-reply-title">
                <h3 id="contact-inbox-reply-title">Customer-visible conversation</h3>
                <ol className="contact-inbox__timeline">
                  {activeDetail.messages.map((message) => (
                    <li key={message.id}>
                      <div><strong>{formatStatus(message.sender_type)}</strong><time dateTime={message.created_at ?? undefined}>{formatTimestamp(message.created_at)}</time></div>
                      <p>{message.message}</p>
                      <small>Email state: {formatStatus(message.email_delivery_status)}</small>
                    </li>
                  ))}
                  {activeDetail.messages.length === 0 && <li>No customer-visible replies have been sent yet.</li>}
                </ol>
                <form className="contact-inbox__message-form" onSubmit={submitReply}>
                  <label>
                    Send a reply to the requester
                    <textarea value={reply} onChange={(event) => setReply(event.target.value)} minLength={1} maxLength={10_000} required rows={4} />
                  </label>
                  <button className="button button--primary" type="submit" disabled={Boolean(actionBusy) || !reply.trim()}>
                    <Send size={15} aria-hidden="true" /> {actionBusy === "Customer-visible reply" ? "Queuing reply…" : "Queue customer reply"}
                  </button>
                  <p className="contact-inbox__hint">The reply is customer-visible and queued for email delivery. Queueing is not proof of delivery.</p>
                </form>
              </section>

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-notes-title">
                <h3 id="contact-inbox-notes-title">Internal notes</h3>
                <ol className="contact-inbox__timeline">
                  {activeDetail.internal_notes.map((note) => (
                    <li key={note.id}>
                      <div><strong>Private staff note</strong><time dateTime={note.created_at ?? undefined}>{formatTimestamp(note.created_at)}</time></div>
                      <p>{note.note}</p>
                    </li>
                  ))}
                  {activeDetail.internal_notes.length === 0 && <li>No internal notes have been added.</li>}
                </ol>
                <form className="contact-inbox__message-form" onSubmit={submitNote}>
                  <label>
                    Add an internal note (not sent to the requester)
                    <textarea value={internalNote} onChange={(event) => setInternalNote(event.target.value)} maxLength={10_000} required rows={3} />
                  </label>
                  <button className="button button--secondary" type="submit" disabled={Boolean(actionBusy) || !internalNote.trim()}>Save private note</button>
                </form>
              </section>

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-documents-title">
                <h3 id="contact-inbox-documents-title">Private request documents</h3>
                {documentsError && <p className="contact-inbox__error" role="alert">{documentsError}</p>}
                {!documents && !documentsError && <p role="status">Loading documents…</p>}
                {documents?.requirements.map((requirement) => (
                  <div className="contact-inbox__document" key={requirement.id}>
                    <div>
                      <strong>{requirement.title}{requirement.required ? " · Required" : ""}</strong>
                      <p>{requirement.description}</p>
                      <span>{formatStatus(requirement.status)}{requirement.due_at ? ` · Due ${formatTimestamp(requirement.due_at)}` : ""}</span>
                    </div>
                  </div>
                ))}
                {documents?.items.map((document) => {
                  const decision = documentDecisions[document.id] ?? { status: "accepted", message: "" };
                  const pendingReview = document.review_status === "pending_review";
                  return (
                    <div className="contact-inbox__document" key={document.id}>
                      <div>
                        <strong>{document.file_name}</strong>
                        <p>{formatStatus(document.review_status)} · {Math.ceil(document.size_bytes / 1024)} KB</p>
                        {document.review_message && <p>{document.review_message}</p>}
                        <time dateTime={document.reviewed_at ?? document.created_at ?? undefined}>{formatTimestamp(document.reviewed_at ?? document.created_at)}</time>
                      </div>
                      <div className="contact-inbox__document-actions">
                        <button className="button button--secondary" type="button" disabled={Boolean(actionBusy)} onClick={() => void downloadDocument(document)}>Download</button>
                        {pendingReview && (
                          <form onSubmit={(event) => void reviewDocument(document, event)}>
                            <label>
                              Review decision
                              <select
                                value={decision.status}
                                onChange={(event) => setDocumentDecisions((current) => ({
                                  ...current,
                                  [document.id]: { ...decision, status: event.target.value },
                                }))}
                              >
                                {DOCUMENT_REVIEW_STATES.map((state) => <option key={state} value={state}>{formatStatus(state)}</option>)}
                              </select>
                            </label>
                            {decision.status !== "accepted" && (
                              <label>
                                Explain the decision
                                <textarea
                                  value={decision.message}
                                  onChange={(event) => setDocumentDecisions((current) => ({
                                    ...current,
                                    [document.id]: { ...decision, message: event.target.value },
                                  }))}
                                  minLength={1}
                                  maxLength={1000}
                                  required
                                  rows={2}
                                />
                              </label>
                            )}
                            <button className="button button--primary" type="submit" disabled={Boolean(actionBusy) || (decision.status !== "accepted" && !decision.message.trim())}>Save review and notify customer</button>
                          </form>
                        )}
                      </div>
                    </div>
                  );
                })}
                {documents && documents.items.length === 0 && documents.requirements.length === 0 && (
                  <p className="contact-inbox__empty">No customer documents or requirements are recorded.</p>
                )}
                <form className="contact-inbox__inline-form" onSubmit={submitDocumentRequirement}>
                  <label>
                    Request a document
                    <input value={requirementTitle} onChange={(event) => setRequirementTitle(event.target.value)} maxLength={200} required placeholder="Document name" />
                  </label>
                  <label>
                    Instructions
                    <input value={requirementDescription} onChange={(event) => setRequirementDescription(event.target.value)} maxLength={1000} required placeholder="What should the customer provide?" />
                  </label>
                  <label className="contact-inbox__checkbox">
                    <input type="checkbox" checked={requiredDocument} onChange={(event) => setRequiredDocument(event.target.checked)} />
                    Required
                  </label>
                  <button className="button button--secondary" type="submit" disabled={Boolean(actionBusy) || !requirementTitle.trim() || !requirementDescription.trim()}>Request document</button>
                </form>
              </section>

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-notification-title">
                <h3 id="contact-inbox-notification-title">Notification delivery</h3>
                <ul className="contact-inbox__delivery-list">
                  {activeDetail.notifications.map((notification) => (
                    <li key={notification.id}>
                      <span><strong>{formatStatus(notification.purpose)}</strong><small>Queue: {formatStatus(notification.outbox_status)} · Provider: {formatStatus(notification.status)}</small></span>
                      {notification.outbox_status === "dead_letter" && (
                        <button
                          className="button button--secondary"
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void performAction("Notification retry", `${basePath}/retry-notification`, {
                            notification_id: notification.id,
                          })}
                        >
                          Retry notification
                        </button>
                      )}
                    </li>
                  ))}
                  {activeDetail.notifications.length === 0 && <li>No notification records are attached to this enquiry.</li>}
                </ul>
                {activeDetail.email_events.map((event) => (
                  <p className="contact-inbox__delivery-event" key={event.id}>
                    {formatStatus(event.event_type)} · {formatStatus(event.provider)} · {formatTimestamp(event.event_timestamp)}
                  </p>
                ))}
                <p className="contact-inbox__hint">Provider acceptance and queued retries do not prove final delivery or inbox receipt.</p>
              </section>

              <section className="contact-inbox__section" aria-labelledby="contact-inbox-history-title">
                <h3 id="contact-inbox-history-title">Status and staff activity</h3>
                <ol className="contact-inbox__timeline">
                  {activeDetail.status_history.map((item, index) => (
                    <li key={`${item.created_at}-${index}`}>
                      <div><strong>{item.from_status ? `${formatStatus(item.from_status)} → ` : ""}{formatStatus(item.to_status)}</strong><time dateTime={item.created_at ?? undefined}>{formatTimestamp(item.created_at)}</time></div>
                      <p>Updated by {formatStatus(item.actor_type)}.</p>
                    </li>
                  ))}
                  {activeDetail.activities.map((activity) => (
                    <li key={activity.id}>
                      <div><strong>{formatStatus(activity.activity_type)}</strong><time dateTime={activity.created_at ?? undefined}>{formatTimestamp(activity.created_at)}</time></div>
                      <p>{activity.summary}</p>
                      {activity.scheduled_at && <time dateTime={activity.scheduled_at}>Scheduled {formatTimestamp(activity.scheduled_at)}</time>}
                    </li>
                  ))}
                  {activeDetail.status_history.length === 0 && activeDetail.activities.length === 0 && <li>No status history or staff activity is recorded.</li>}
                </ol>
              </section>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
