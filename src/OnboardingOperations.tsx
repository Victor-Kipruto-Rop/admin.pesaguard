import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ChevronDown,
  Inbox,
  Layers3,
  Eye,
  FileCheck2,
  RefreshCw,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { AdminApiError, adminDownload, adminMutation, adminRequest } from "./api";
import { formatStatus, formatTimestamp } from "./format";
import AccessRequestDialog from "./AccessRequestDialog";
import { useToast } from "./ToastNotifications";
import type { AdminPage } from "./types";

type AsyncState<T> =
  | { kind: "loading" }
  | { kind: "ready"; data: T }
  | { kind: "error"; message: string };

type AssistedRequest = {
  id: string;
  reference: string;
  full_name: string;
  email: string;
  phone?: string | null;
  organization_name: string;
  request_type: string;
  possible_duplicate: boolean;
  duplicate_reference: string | null;
  duplicate_match_reasons: string[];
  status: string;
  expires_at?: string | null;
  expired_at?: string | null;
  created_at: string;
  updated_at: string;
  converted: boolean;
  requested_role?: string | null;
  assigned_reviewer?: string | null;
};

type AssistedRequestDetail = AssistedRequest & {
  allowed_transitions: string[];
  customer_visible_update: string | null;
  details: Record<string, unknown>;
  notifications: AssistedRequestNotification[];
  notification_warnings: AssistedRequestNotificationWarning[];
  case: {
    id: string;
    organization_id?: string | null;
    status: string;
    invitation_status: string | null;
    invitation?: {
      id: string;
      email: string;
      role: string;
      status: string;
      provider_status: string | null;
      created_at: string;
      expires_at: string;
      accepted_at: string | null;
      revoked_at: string | null;
    };
  } | null;
  organization: {
    id: string; name: string; status: string; tenant_id: string;
    administrators: Array<{ user_id: string; name: string; email: string | null; role: string }>;
  } | null;
  events: Array<{ id: string; event_type: string; actor_user_id: string | null; actor_name?: string; from_status?: string | null; to_status?: string | null; created_at: string; details: Record<string, unknown> }>;
};

type AssistedActivity = {
  id: string;
  activity_type: string;
  contact_method: string;
  outcome: string;
  summary: string | null;
  next_action: string | null;
  occurred_at: string;
  follow_up_at: string | null;
};

type AssistedSession = {
  id: string;
  starts_at: string;
  ends_at: string;
  time_zone: string;
  session_type: string;
  status: string;
  location_or_link: string | null;
  agenda: string | null;
  internal_notes: string | null;
};

type AssistedRequestNotification = {
  id: string;
  purpose: string;
  status: string;
  outbox_status: string | null;
  attempt_count: number;
  max_attempts: number;
  failure_code: string | null;
  retryable: boolean;
};

type AssistedRequestNotificationWarning = {
  id: string;
  purpose: string;
  reason: string;
  retryable: boolean;
  created_at: string;
};
type AssistedReviewer = { id: string; name: string; email: string };
type AssistedRequestList = { items: AssistedRequest[]; total: number; status_counts: Record<string, number>; reviewers: AssistedReviewer[] };
type AccessRequestOverview = {
  total: number;
  actionable: number;
  status_counts: Record<string, number>;
  recent_requests: Array<Pick<
    AssistedRequest,
    "id" | "reference" | "full_name" | "email" | "organization_name" | "request_type" | "status" | "created_at"
  > & { requested_role: string }>;
  review_workload: { unassigned: number; reviewers: Array<AssistedReviewer & { open_requests: number }> };
  recent_activity: Array<{
    id: string;
    reference: string;
    event_type: string;
    actor_user_id: string | null;
    actor_name: string;
    created_at: string;
  }>;
};
export const ACCESS_REQUESTS_PATH = "/onboarding/access-requests";

const accessRequestStatusGroups = [
  {
    title: "In progress",
    statuses: [
      ["RECEIVED", "Newly submitted"],
      ["CONTACT_PENDING", "Contact pending"],
      ["CONTACTED", "Contacted"],
      ["IN_PROGRESS", "Under review"],
      ["ON_HOLD", "Awaiting information"],
      ["APPROVED", "Approved"],
      ["CONVERTED_TO_CASE", "In onboarding"],
    ],
  },
  {
    title: "Closed outcomes",
    statuses: [
      ["FULFILLED", "Fulfilled"],
      ["REJECTED", "Rejected"],
      ["CANCELLED", "Cancelled"],
      ["EXPIRED", "Expired"],
      ["CLOSED", "Closed (legacy)"],
      ["DUPLICATE", "Duplicates"],
      ["SPAM", "Spam"],
    ],
  },
] as const;

const accessRequestStatuses = accessRequestStatusGroups.flatMap((group) =>
  group.statuses.map(([status]) => status as string),
);

const accessRequestHref = (key: "status" | "reference", value: string) =>
  `${ACCESS_REQUESTS_PATH}?${new URLSearchParams({ [key]: value })}`;

const isOverviewCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

type ManagedInvitation = {
  id: string;
  organization_id: string;
  organization_name: string;
  email: string;
  role: string;
  status: string;
  provider_status: string | null;
  created_by_user_id: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  accepted_by_user_id: string | null;
  application_reference: string | null;
};

type OrganizationMatch = {
  id: string;
  name: string;
  status: string;
  onboarding_method: string;
};

type Application = {
  application_reference: string;
  tenant_id: string;
  organization_id: string;
  organization_name: string;
  method: string;
  status: string;
  provisioning_status: string;
  submitted_at: string | null;
  created_at: string;
  information_requests: Array<Record<string, unknown>>;
  withdrawal: {
    previous_status: string | null;
    withdrawn_at: string;
    actor_user_id: string | null;
    reason: string | null;
  } | null;
};

type ApplicationDetail = {
  reference: string;
  tenantId: string;
  organizationId: string;
  status: string;
  revision: {
    number: number;
    status: string;
    submitted_at: string;
    profile: Record<string, unknown>;
    documents: Array<Record<string, unknown>>;
    agreement_versions: Record<string, string>;
  } | null;
  withdrawal: Application["withdrawal"];
  history: Array<{
    event_type: string;
    from_status: string | null;
    to_status: string | null;
    actor_user_id: string | null;
    created_at: string;
    details: Record<string, unknown>;
  }>;
};

type ActivationEmailStatus = {
  status: string;
  outbox_status: string | null;
  attempt_count: number;
  max_attempts: number;
  failure_code: string | null;
  reason: string | null;
  retryable: boolean;
};

type ProvisioningDetail = {
  applicationReference: string | null;
  status: string;
  job: {
    status: string;
    attemptCount: number;
    cycle: number;
    failureCode: string | null;
    completedAt: string | null;
  } | null;
  steps: { key: string; status: string; attempt: number; order: number; failureCode: string | null }[];
  email: ActivationEmailStatus;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseActivationEmailStatus(value: unknown): ActivationEmailStatus {
  if (!isRecord(value) || !isRecord(value.activation_email)) {
    throw new Error("The provisioning API returned an invalid activation-email status.");
  }
  const status = value.activation_email;
  if (
    typeof status.status !== "string"
    || (status.outbox_status !== null && typeof status.outbox_status !== "string")
    || typeof status.attempt_count !== "number"
    || typeof status.max_attempts !== "number"
    || (status.failure_code !== null && typeof status.failure_code !== "string")
    || (status.reason !== null && typeof status.reason !== "string")
    || typeof status.retryable !== "boolean"
  ) {
    throw new Error("The provisioning API returned an invalid activation-email status.");
  }
  return {
    status: status.status,
    outbox_status: status.outbox_status,
    attempt_count: status.attempt_count,
    max_attempts: status.max_attempts,
    failure_code: status.failure_code,
    reason: status.reason,
    retryable: status.retryable,
  };
}

function parseProvisioningDetail(value: unknown, reference: string): ProvisioningDetail {
  if (!isRecord(value) || typeof value.provisioning_status !== "string" || !Array.isArray(value.steps)) {
    throw new Error("The provisioning API returned an invalid response.");
  }
  if (value.application_reference !== reference) {
    throw new Error("The API could not confirm provisioning for this application. No recovery action is available.");
  }
  const job = value.job;
  let parsedJob: ProvisioningDetail["job"] = null;
  if (job !== null) {
    if (!isRecord(job) || typeof job.status !== "string"
      || typeof job.attempt_count !== "number" || typeof job.cycle_number !== "number"
      || !(job.last_error_code === null || typeof job.last_error_code === "string")
      || !(job.completed_at === null || typeof job.completed_at === "string")) {
      throw new Error("The provisioning API returned an invalid job.");
    }
    parsedJob = {
      status: job.status, attemptCount: job.attempt_count, cycle: job.cycle_number,
      failureCode: job.last_error_code, completedAt: job.completed_at,
    };
  }
  const steps = value.steps.map((step: unknown) => {
    if (!isRecord(step) || typeof step.step_key !== "string" || typeof step.status !== "string"
      || typeof step.attempt_number !== "number" || typeof step.step_order !== "number"
      || !(step.error_code === null || typeof step.error_code === "string")) {
      throw new Error("The provisioning API returned an invalid step.");
    }
    return { key: step.step_key, status: step.status, attempt: step.attempt_number, order: step.step_order, failureCode: step.error_code };
  });
  return {
    applicationReference: reference,
    status: value.provisioning_status,
    job: parsedJob,
    steps,
    email: parseActivationEmailStatus(value),
  };
}

function parseApplicationDetail(value: unknown): ApplicationDetail {
  if (!isRecord(value) || !isRecord(value.application)) {
    throw new Error("The application detail API returned an invalid response.");
  }
  const { application_reference, tenant_id, organization_id, status } = value.application;
  if (typeof application_reference !== "string" || typeof tenant_id !== "string"
    || typeof organization_id !== "string" || typeof status !== "string") {
    throw new Error("The application details are missing their review scope.");
  }
  const scope = { reference: application_reference, tenantId: tenant_id, organizationId: organization_id, status };
  const revision = value.application.revision;
  const rawWithdrawal = value.application.withdrawal;
  const withdrawal = rawWithdrawal === null
    ? null
    : isRecord(rawWithdrawal)
      && (rawWithdrawal.previous_status === null || typeof rawWithdrawal.previous_status === "string")
      && typeof rawWithdrawal.withdrawn_at === "string"
      && (rawWithdrawal.actor_user_id === null || typeof rawWithdrawal.actor_user_id === "string")
      && (rawWithdrawal.reason === null || typeof rawWithdrawal.reason === "string")
      ? {
        previous_status: rawWithdrawal.previous_status,
        withdrawn_at: rawWithdrawal.withdrawn_at,
        actor_user_id: rawWithdrawal.actor_user_id,
        reason: rawWithdrawal.reason,
      }
      : undefined;
  const rawHistory = value.application.history;
  if (!Array.isArray(rawHistory)
    || !rawHistory.every((event) => isRecord(event)
      && typeof event.event_type === "string"
      && (event.from_status === null || typeof event.from_status === "string")
      && (event.to_status === null || typeof event.to_status === "string")
      && (event.actor_user_id === null || typeof event.actor_user_id === "string")
      && typeof event.created_at === "string"
      && isRecord(event.details))
    || withdrawal === undefined) {
    throw new Error("The application history API returned invalid withdrawal details.");
  }
  const history = rawHistory as ApplicationDetail["history"];
  if (revision === null) return { ...scope, revision: null, withdrawal, history };
  if (
    !isRecord(revision)
    || typeof revision.number !== "number"
    || typeof revision.status !== "string"
    || typeof revision.submitted_at !== "string"
    || !isRecord(revision.profile)
    || !Array.isArray(revision.documents)
    || !isRecord(revision.agreement_versions)
  ) {
    throw new Error("The application detail API returned an invalid revision.");
  }
  return {
    ...scope,
    revision: {
      number: revision.number,
      status: revision.status,
      submitted_at: revision.submitted_at,
      profile: revision.profile,
      documents: revision.documents.filter(isRecord),
      agreement_versions: Object.fromEntries(
        Object.entries(revision.agreement_versions)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      ),
    },
    withdrawal,
    history,
  };
}

function formatReviewValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (!isRecord(item)) return String(item);
      return Object.entries(item)
        .map(([key, nestedValue]) => `${formatStatus(key)}: ${formatReviewValue(nestedValue)}`)
        .join(" · ");
    }).join("; ");
  }
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return "—";
  return String(value);
}

function readFailure(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return "Your administrator session expired. Sign in again, then retry.";
    if (error.status === 403) return "Your account is not authorized to perform this Operations action.";
    if (error.status === 0 || error.status >= 500) {
      return "The API could not confirm this action. Refresh the record to check its current state before retrying.";
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function parseAssistedRequests(value: unknown): AssistedRequestList {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || typeof value.total !== "number"
    || !value.items.every((item) => isRecord(item)
      && typeof item.id === "string"
      && typeof item.reference === "string"
      && typeof item.organization_name === "string"
      && typeof item.status === "string")
  ) {
    throw new Error("The access-request API returned an invalid response.");
  }
  const counts = isRecord(value.status_counts) ? value.status_counts : {};
  const reviewers = Array.isArray(value.reviewers) ? value.reviewers.filter((reviewer): reviewer is AssistedReviewer =>
    isRecord(reviewer) && typeof reviewer.id === "string" && typeof reviewer.name === "string" && typeof reviewer.email === "string") : [];
  return { items: value.items as AssistedRequest[], total: value.total, status_counts: Object.fromEntries(Object.entries(counts).filter((entry): entry is [string, number] => typeof entry[1] === "number")), reviewers };
}

function parseAccessRequestOverview(value: unknown): AccessRequestOverview {
  if (
    !isRecord(value)
    || !isOverviewCount(value.total)
    || !isOverviewCount(value.actionable)
    || !isRecord(value.status_counts)
    || !Object.values(value.status_counts).every(isOverviewCount)
    || !Array.isArray(value.recent_requests)
    || !isRecord(value.review_workload)
    || !isOverviewCount(value.review_workload.unassigned)
    || !Array.isArray(value.review_workload.reviewers)
    || !Array.isArray(value.recent_activity)
  ) {
    throw new Error("The access-request overview API returned an invalid response.");
  }
  const recentRequests = value.recent_requests.filter((item): item is AccessRequestOverview["recent_requests"][number] =>
    isRecord(item)
    && typeof item.id === "string"
    && typeof item.reference === "string"
    && typeof item.full_name === "string"
    && typeof item.email === "string"
    && typeof item.organization_name === "string"
    && typeof item.request_type === "string"
    && typeof item.status === "string"
    && typeof item.created_at === "string"
    && typeof item.requested_role === "string");
  if (recentRequests.length !== value.recent_requests.length) {
    throw new Error("The access-request overview returned malformed recent requests.");
  }
  const reviewers = value.review_workload.reviewers.filter((reviewer): reviewer is AssistedReviewer & { open_requests: number } =>
    isRecord(reviewer)
    && typeof reviewer.id === "string"
    && typeof reviewer.name === "string"
    && typeof reviewer.email === "string"
    && isOverviewCount(reviewer.open_requests));
  if (reviewers.length !== value.review_workload.reviewers.length) {
    throw new Error("The access-request overview returned malformed reviewer workload.");
  }
  const recentActivity = value.recent_activity.filter((event): event is AccessRequestOverview["recent_activity"][number] =>
    isRecord(event)
    && typeof event.id === "string"
    && typeof event.reference === "string"
    && typeof event.event_type === "string"
    && (event.actor_user_id === null || typeof event.actor_user_id === "string")
    && typeof event.actor_name === "string"
    && typeof event.created_at === "string");
  if (recentActivity.length !== value.recent_activity.length) {
    throw new Error("The access-request overview returned malformed activity.");
  }
  const statusCounts = Object.fromEntries(
    Object.entries(value.status_counts).filter((entry): entry is [string, number] => isOverviewCount(entry[1])),
  );
  return {
    total: value.total,
    actionable: value.actionable,
    status_counts: statusCounts,
    recent_requests: recentRequests,
    review_workload: { unassigned: value.review_workload.unassigned, reviewers },
    recent_activity: recentActivity,
  };
}

function parseManagedInvitations(value: unknown): { items: ManagedInvitation[]; total: number } {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || typeof value.total !== "number"
    || !value.items.every((item) => isRecord(item)
      && typeof item.id === "string"
      && typeof item.organization_id === "string"
      && typeof item.organization_name === "string"
      && typeof item.email === "string"
      && typeof item.role === "string"
      && typeof item.status === "string"
      && typeof item.created_at === "string"
      && typeof item.expires_at === "string")
  ) {
    throw new Error("The managed-invitation API returned an invalid response.");
  }
  return { items: value.items as ManagedInvitation[], total: value.total };
}

function parseInvitationSummary(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    throw new Error("The invitation summary API returned an invalid response.");
  }
  const summary: Record<string, number> = {};
  for (const [key, count] of Object.entries(value)) {
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
      throw new Error("The invitation summary API returned invalid totals.");
    }
    summary[key] = count;
  }
  return summary;
}

function parseAssistedRequestDetail(value: unknown): AssistedRequestDetail {
  if (
    !isRecord(value)
    || !isRecord(value.request)
    || !Array.isArray(value.events)
    || typeof value.request.id !== "string"
    || !Array.isArray(value.request.allowed_transitions)
    || !isRecord(value.request.details)
  ) {
    throw new Error("The access-request detail API returned an invalid response.");
  }
  const rawCase = value.request.case;
  if (
    rawCase !== null
    && (!isRecord(rawCase) || typeof rawCase.id !== "string" || typeof rawCase.status !== "string")
  ) {
    throw new Error("The access-request case API returned an invalid response.");
  }
  const rawNotifications = value.request.notifications;
  if (
    !Array.isArray(rawNotifications)
    || !rawNotifications.every((notification) => isRecord(notification)
      && typeof notification.id === "string"
      && typeof notification.purpose === "string"
      && typeof notification.status === "string"
      && (notification.outbox_status === null || typeof notification.outbox_status === "string")
      && typeof notification.attempt_count === "number"
      && typeof notification.max_attempts === "number"
      && (notification.failure_code === null || typeof notification.failure_code === "string")
      && typeof notification.retryable === "boolean")
  ) {
    throw new Error("The access-request notification API returned an invalid response.");
  }
  const rawNotificationWarnings = value.request.notification_warnings;
  if (
    !Array.isArray(rawNotificationWarnings)
    || !rawNotificationWarnings.every((warning) => isRecord(warning)
      && typeof warning.id === "string"
      && typeof warning.purpose === "string"
      && typeof warning.reason === "string"
      && typeof warning.retryable === "boolean"
      && typeof warning.created_at === "string")
  ) {
    throw new Error("The access-request notification warning API returned an invalid response.");
  }
  return {
    ...value.request,
    allowed_transitions: value.request.allowed_transitions.filter(
      (item): item is string => typeof item === "string",
    ),
    notifications: rawNotifications as AssistedRequestNotification[],
    notification_warnings: rawNotificationWarnings as AssistedRequestNotificationWarning[],
    case: rawCase as AssistedRequestDetail["case"],
    events: value.events.filter((event): event is Record<string, unknown> => isRecord(event)).map((event) => ({
      id: typeof event.id === "string" ? event.id : `${String(event.event_type)}-${String(event.created_at)}`,
      event_type: typeof event.event_type === "string" ? event.event_type : "activity",
      actor_user_id: typeof event.actor_user_id === "string" ? event.actor_user_id : null,
      created_at: typeof event.created_at === "string" ? event.created_at : "",
      details: isRecord(event.details) ? event.details : {},
    })),
  } as AssistedRequestDetail;
}

function parseApplications(value: unknown): { items: Application[]; total: number } {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || typeof value.total !== "number"
    || !value.items.every((item) => isRecord(item)
      && typeof item.application_reference === "string"
      && typeof item.organization_id === "string"
      && typeof item.organization_name === "string"
      && typeof item.status === "string"
      && (item.withdrawal === null || item.withdrawal === undefined || isRecord(item.withdrawal)))
  ) {
    throw new Error("The application API returned an invalid response.");
  }
  return { items: value.items as Application[], total: value.total };
}

function StatusBadge({ value }: { value: string }) {
  const status = value.toLowerCase();
  const tone = ["active", "approved", "accepted", "completed", "fulfilled"].includes(status)
    ? "good"
    : ["rejected", "failed", "dead_letter", "closed", "duplicate", "spam"].includes(status)
      ? "danger"
      : ["received", "submitted", "in_progress", "under_review", "on_hold", "pending"].includes(status)
        ? "warning"
        : "neutral";
  return <span className={`status-badge status-badge--${tone}`}>{formatStatus(value)}</span>;
}

export function WorkspaceTabs({
  current,
  onNavigate,
}: {
  current: "overview" | "requests" | "invitations" | "applications" | "assisted" | "evidence";
  onNavigate: (page: AdminPage) => void;
}) {
  return (
    <nav className="onboarding-tabs" aria-label="Onboarding Operations">
      <button
        type="button"
        className={current === "overview" ? "onboarding-tabs__active" : ""}
        aria-current={current === "overview" ? "page" : undefined}
        onClick={() => onNavigate("onboarding-overview")}
      >
        Overview
      </button>
      <button
        type="button"
        className={current === "requests" ? "onboarding-tabs__active" : ""}
        aria-current={current === "requests" ? "page" : undefined}
        onClick={() => onNavigate("assisted-requests")}
      >
        Access Requests
      </button>
      <button
        type="button"
        className={current === "invitations" ? "onboarding-tabs__active" : ""}
        aria-current={current === "invitations" ? "page" : undefined}
        onClick={() => onNavigate("onboarding-invitations")}
      >
        Invitations
      </button>
      <button
        type="button"
        className={current === "applications" ? "onboarding-tabs__active" : ""}
        aria-current={current === "applications" ? "page" : undefined}
        onClick={() => onNavigate("onboarding")}
      >
        Organization Applications
      </button>
      <button
        type="button"
        className={current === "assisted" ? "onboarding-tabs__active" : ""}
        aria-current={current === "assisted" ? "page" : undefined}
        onClick={() => onNavigate("assisted-onboarding")}
      >
        Assisted Onboarding
      </button>
      <button
        type="button"
        className={current === "evidence" ? "onboarding-tabs__active" : ""}
        aria-current={current === "evidence" ? "page" : undefined}
        onClick={() => onNavigate("onboarding-evidence")}
      >
        Evidence review
      </button>
    </nav>
  );
}

type AccessRequestDetailTab = "submission" | "review" | "activity" | "workspace";

const requestDetailTabs: Array<{ id: AccessRequestDetailTab; label: string }> = [
  { id: "submission", label: "Submission" },
  { id: "review", label: "Review & decisions" },
  { id: "activity", label: "Activity & notes" },
  { id: "workspace", label: "Workspace" },
];

function RequestDetailPanel({
  item,
  token,
  reviewers,
  onNavigate,
  onChanged,
  activeTab,
  onTabChange,
}: {
  item: AssistedRequestDetail;
  token: string;
  reviewers: AssistedReviewer[];
  onNavigate: (page: AdminPage) => void;
  onChanged: () => void;
  activeTab: AccessRequestDetailTab;
  onTabChange: (tab: AccessRequestDetailTab) => void;
}) {
  const [nextStatus, setNextStatus] = useState("");
  const [customerUpdate, setCustomerUpdate] = useState("");
  const [duplicateReviewReason, setDuplicateReviewReason] = useState("");
  const [matchSearch, setMatchSearch] = useState(item.organization_name);
  const [matches, setMatches] = useState<OrganizationMatch[]>([]);
  const [selectedOrganization, setSelectedOrganization] = useState("");
  const [matchError, setMatchError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryingNotification, setRetryingNotification] = useState("");
  const [findingMatches, setFindingMatches] = useState(false);
  const mutationKey = useRef<{ payload: string; key: string } | null>(null);
  const { notifyError, notifySuccess } = useToast();
  const [activities, setActivities] = useState<AssistedActivity[]>([]);
  const [sessions, setSessions] = useState<AssistedSession[]>([]);
  const [engagementLoading, setEngagementLoading] = useState(false);
  const [engagementError, setEngagementError] = useState("");
  const [activityMessage, setActivityMessage] = useState("");
  const [activityType, setActivityType] = useState("email");
  const [contactMethod, setContactMethod] = useState("email");
  const [activityOutcome, setActivityOutcome] = useState("contact_successful");
  const [activityOccurredAt, setActivityOccurredAt] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [sessionStartsAt, setSessionStartsAt] = useState("");
  const [sessionEndsAt, setSessionEndsAt] = useState("");
  const [sessionType, setSessionType] = useState("video_meeting");
  const [meetingLink, setMeetingLink] = useState("");
  const [sessionPreparation, setSessionPreparation] = useState("");
  const [selectedReviewer, setSelectedReviewer] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [certificateReason, setCertificateReason] = useState("");

  useEffect(() => {
    setNextStatus("");
    setCustomerUpdate("");
    setDuplicateReviewReason("");
    setMatchSearch(item.organization_name);
    setMatches([]);
    setSelectedOrganization("");
    setMatchError("");
    setError("");
    setSelectedReviewer(
      reviewers.find((reviewer) => reviewer.email === item.assigned_reviewer)?.id ?? "",
    );
  }, [item.assigned_reviewer, item.id, reviewers]);

  useEffect(() => {
    if (!item.case) {
      setActivities([]);
      setSessions([]);
      return;
    }
    const controller = new AbortController();
    setEngagementLoading(true);
    setEngagementError("");
    void Promise.all([
      adminRequest<unknown>(
        `/api/v1/auth/onboarding/admin/assisted-cases/${encodeURIComponent(item.case.id)}/activities`,
        token,
        controller.signal,
      ),
      adminRequest<unknown>(
        `/api/v1/auth/onboarding/admin/assisted-cases/${encodeURIComponent(item.case.id)}/sessions`,
        token,
        controller.signal,
      ),
    ]).then(([activityPayload, sessionPayload]) => {
      if (!isRecord(activityPayload) || !Array.isArray(activityPayload.items)
        || !isRecord(sessionPayload) || !Array.isArray(sessionPayload.items)) {
        throw new Error("The assisted engagement API returned an invalid response.");
      }
      setActivities(activityPayload.items as AssistedActivity[]);
      setSessions(sessionPayload.items as AssistedSession[]);
    }).catch((failure) => {
      if (!controller.signal.aborted) setEngagementError(readFailure(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setEngagementLoading(false);
    });
    return () => controller.abort();
  }, [item.case, item.id, token]);

  const allowedTransitions = item.allowed_transitions.filter((status) => status !== "CONVERTED_TO_CASE");
  const statusNeedsCustomerReason = ["APPROVED", "REJECTED", "ON_HOLD", "CLOSED", "CANCELLED"].includes(nextStatus);
  const canUpdate = Boolean(nextStatus || customerUpdate.trim());

  const submitUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!canUpdate) {
      setError("Choose a status change or enter a customer-visible update.");
      return;
    }
    if (statusNeedsCustomerReason && !customerUpdate.trim()) {
      setError("Add the customer-visible explanation required for this decision or cancellation.");
      return;
    }
    if (["CLOSED", "CANCELLED"].includes(nextStatus) && !window.confirm("Cancel this request? The applicant will receive the explanation you entered.")) return;
    const payload = {
      ...(nextStatus ? { status: nextStatus } : {}),
      ...(customerUpdate.trim() ? { customer_visible_update: customerUpdate.trim() } : {}),
      ...(nextStatus === "APPROVED" && item.possible_duplicate
        ? { duplicate_review_reason: duplicateReviewReason.trim() } : {}),
    };
    if (nextStatus === "APPROVED" && item.possible_duplicate && !duplicateReviewReason.trim()) {
      setError("Record why this possible duplicate is safe to approve.");
      return;
    }
    const fingerprint = JSON.stringify(payload);
    if (!mutationKey.current || mutationKey.current.payload !== fingerprint) {
      mutationKey.current = { payload: fingerprint, key: crypto.randomUUID() };
    }
    setBusy(true);
    try {
      const result = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}`,
        token,
        payload,
        { method: "PATCH", idempotencyKey: mutationKey.current.key },
      );
      mutationKey.current = null;
      const queued = result.notification_queued === true;
      notifySuccess(queued
        ? "Request updated. The customer notification was queued; final delivery is not confirmed."
        : "Request updated, but no customer notification was queued. Contact the applicant through an approved channel if needed.");
      setNextStatus("");
      setCustomerUpdate("");
      onChanged();
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const certificate = isRecord(item.details.certificate) ? item.details.certificate : null;
  const hasUnifiedCertificate = item.details.intake_version === "unified_v1" && certificate !== null;
  const certificatePath = `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}/certificate`;

  const downloadCertificate = async () => {
    setBusy(true);
    setError("");
    try {
      const file = await adminDownload(certificatePath, token);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = typeof certificate?.file_name === "string" ? certificate.file_name : "registration-certificate";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (failure) {
      setError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const reviewCertificate = async (decision: "verified" | "rejected") => {
    if (decision === "rejected" && !certificateReason.trim()) {
      setError("Explain why the registration certificate was rejected.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await adminMutation(`${certificatePath}/review`, token, {
        decision,
        ...(decision === "rejected" ? { reason: certificateReason.trim() } : {}),
      }, { idempotencyKey: crypto.randomUUID() });
      setCertificateReason("");
      onChanged();
    } catch (failure) {
      setError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const findMatches = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMatchError("");
    setMatches([]);
    if (matchSearch.trim().length < 2) {
      setMatchError("Enter at least two characters to search available draft organizations.");
      return;
    }
    setFindingMatches(true);
    try {
      const result = await adminRequest<unknown>(
        `/api/v1/auth/onboarding/admin/organizations/matches?search=${encodeURIComponent(matchSearch.trim())}`,
        token,
      );
      if (!isRecord(result) || !Array.isArray(result.items) || !result.items.every((match) =>
        isRecord(match) && typeof match.id === "string" && typeof match.name === "string")) {
        throw new Error("The organization-match API returned an invalid response.");
      }
      setMatches(result.items as OrganizationMatch[]);
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setFindingMatches(false);
    }
  };

  const convertRequest = async () => {
    setError("");
    if (item.possible_duplicate && !duplicateReviewReason.trim()) {
      setError("Add a short rationale explaining why it is safe to proceed despite the duplicate warning.");
      return;
    }
    const organization = matches.find((match) => match.id === selectedOrganization);
    const action = organization
      ? `Link this request to ${organization.name} and create its onboarding case?`
      : `Create an onboarding case for ${item.organization_name}?`;
    if (!window.confirm(action)) return;
    setBusy(true);
    try {
      const payload = {
        ...(selectedOrganization ? { existing_organization_id: selectedOrganization } : {}),
        ...(item.possible_duplicate ? { duplicate_review_reason: duplicateReviewReason.trim() } : {}),
      };
      await adminMutation(
        `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}/convert`,
        token,
        payload,
      );
      notifySuccess("Request converted to an onboarding case.");
      onChanged();
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const retryNotification = async (notification: AssistedRequestNotification) => {
    setError("");
    setRetryingNotification(notification.id);
    try {
      await adminMutation(
        `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}`
          + `/notifications/${encodeURIComponent(notification.id)}/retry`,
        token,
        {},
      );
      notifySuccess("Notification retry queued. Check its status again after the worker processes it.");
      onChanged();
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setRetryingNotification("");
    }
  };

  const retryNotificationWarning = async (warning: AssistedRequestNotificationWarning) => {
    setError("");
    setRetryingNotification(warning.id);
    try {
      await adminMutation(
        `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}`
          + `/notification-warnings/${encodeURIComponent(warning.id)}/retry`,
        token,
        {},
      );
      notifySuccess("Notification queued. The original message's idempotency key was preserved.");
      onChanged();
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setRetryingNotification("");
    }
  };

  const recordActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!item.case || !activityMessage.trim()) {
      setEngagementError("Enter the contact update before recording it.");
      return;
    }
    setBusy(true);
    setEngagementError("");
    try {
      await adminMutation(
        `/api/v1/auth/onboarding/admin/assisted-cases/${encodeURIComponent(item.case.id)}/activities`,
        token,
        {
          activity_type: activityType,
          contact_method: contactMethod,
          outcome: activityOutcome,
          occurred_at: activityOccurredAt || new Date().toISOString(),
          follow_up_at: followUpAt || undefined,
          next_action: followUpAt ? activityMessage.trim() : "",
          summary: activityMessage.trim(),
        },
      );
      setActivityMessage("");
      setFollowUpAt("");
      notifySuccess("Customer contact activity recorded.");
      onChanged();
    } catch (failure) {
      setEngagementError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const scheduleSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!item.case) return;
    if (!sessionStartsAt || !sessionEndsAt) {
      setEngagementError("Choose a start and end time for the session.");
      return;
    }
    setBusy(true);
    setEngagementError("");
    try {
      await adminMutation(
        `/api/v1/auth/onboarding/admin/assisted-cases/${encodeURIComponent(item.case.id)}/sessions`,
        token,
        {
          starts_at: sessionStartsAt,
          ends_at: sessionEndsAt,
          time_zone: "Africa/Nairobi",
          session_type: sessionType,
          location_or_link: meetingLink.trim(),
          agenda: sessionPreparation.trim(),
          internal_notes: "",
        },
      );
      setSessionStartsAt("");
      setSessionEndsAt("");
      setMeetingLink("");
      setSessionPreparation("");
      notifySuccess("Assisted onboarding session scheduled.");
      onChanged();
    } catch (failure) {
      setEngagementError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const inviteAdministrator = async () => {
    if (!item.case) return;
    setError("");
    if (!window.confirm(`Send an administrator invitation to ${item.email}?`)) return;
    setBusy(true);
    try {
      const result = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/assisted-cases/${encodeURIComponent(item.case.id)}/invite-administrator`,
        token,
        {},
      );
      if (result.email_accepted !== true || result.delivery_confirmed !== false) {
        throw new Error("The invitation response did not confirm the provider acceptance state.");
      }
      notifySuccess("The invitation email was accepted by the provider; final delivery is not confirmed.");
      onChanged();
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const assignReviewer = async () => {
    if (!selectedReviewer) return;
    setBusy(true);
    try {
      await adminMutation(`/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}/reviewer`, token, { reviewer_id: selectedReviewer }, { idempotencyKey: crypto.randomUUID() });
      notifySuccess("Reviewer assignment recorded.");
      onChanged();
    } catch (failure) { notifyError(readFailure(failure)); }
    finally { setBusy(false); }
  };

  const addInternalNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!internalNote.trim()) return;
    setBusy(true);
    try {
      await adminMutation(`/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}/notes`, token, { note: internalNote.trim() }, { idempotencyKey: crypto.randomUUID() });
      setInternalNote("");
      notifySuccess("Private internal note added.");
      onChanged();
    } catch (failure) { notifyError(readFailure(failure)); }
    finally { setBusy(false); }
  };

  const reopenRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reopenReason.trim() || !window.confirm("Reopen this request and notify the applicant?")) return;
    setBusy(true);
    try {
      const result = await adminMutation<{ notification_queued: boolean }>(
        `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(item.id)}/reopen`,
        token,
        { reason: reopenReason.trim() },
        { idempotencyKey: crypto.randomUUID() },
      );
      setReopenReason("");
      notifySuccess(result.notification_queued
        ? "Request reopened and the applicant update was queued. Delivery is not confirmed."
        : "Request reopened. The applicant update could not be queued; contact them through an approved channel.");
      onChanged();
    } catch (failure) { notifyError(readFailure(failure)); }
    finally { setBusy(false); }
  };

  return (
    <section className="onboarding-detail access-request-detail" aria-label={`Request ${item.reference}`}>
      <div className="access-request-detail__context">
        <span>{formatStatus(item.request_type)}</span>
        <StatusBadge value={item.status} />
      </div>
      {item.possible_duplicate && (
        <div className="onboarding-warning" role="note">
          <AlertTriangle size={17} aria-hidden="true" />
          <div>
            <strong>Possible duplicate: review before conversion</strong>
            <p>
              {item.duplicate_reference ? `Matched request ${item.duplicate_reference}. ` : ""}
              {item.duplicate_match_reasons.map(formatStatus).join(", ") || "Compare the request details before proceeding."}
            </p>
          </div>
        </div>
      )}

      <nav className="access-request-detail__tabs" aria-label="Request detail sections">
        {requestDetailTabs.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={activeTab === tab.id} onClick={() => onTabChange(tab.id)}>{tab.label}</button>
        ))}
      </nav>
      <div className="access-request-detail__tab-panel" hidden={activeTab !== "submission"}>
        {item.expired_at ? (
          <p className="onboarding-last-update">Expired {formatTimestamp(item.expired_at)} after 30 days without activity.</p>
        ) : item.expires_at ? (
          <p className="onboarding-last-update">Inactivity deadline: {formatTimestamp(item.expires_at)}. Activity or an applicant response restarts the 30-day period.</p>
        ) : null}
        <dl className="onboarding-contact-grid">
          <div><dt>Applicant</dt><dd>{item.full_name}</dd></div>
          <div><dt>Work email</dt><dd>{item.email}</dd></div>
          <div><dt>Phone</dt><dd>{item.phone || "Not provided"}</dd></div>
          <div><dt>Last updated</dt><dd>{formatTimestamp(item.updated_at)}</dd></div>
          <div><dt>Request type</dt><dd>{formatStatus(item.request_type)}</dd></div>
          <div><dt>Requested role</dt><dd>{formatStatus(item.requested_role ?? String(item.details.requested_role ?? "owner"))}</dd></div>
          <div><dt>Assigned reviewer</dt><dd>{item.assigned_reviewer ?? "Unassigned"}</dd></div>
        </dl>

        <section className="onboarding-subsection">
          <h3>Submitted information</h3>
          {Object.keys(item.details).filter((key) => !["certificate", "certificate_sha256", "intake_version"].includes(key)).length === 0 && <p className="empty-inline">No additional submission fields were recorded.</p>}
          <dl className="onboarding-information">
            {Object.entries(item.details).filter(([key]) => !["certificate", "certificate_sha256", "intake_version"].includes(key)).map(([key, value]) => (
              <div key={key}>
                <dt>{formatStatus(key)}</dt>
                <dd>{Array.isArray(value) ? value.join(", ") : isRecord(value) ? JSON.stringify(value) : String(value ?? "—")}</dd>
              </div>
            ))}
          </dl>
        </section>

        {hasUnifiedCertificate && (
          <section className="onboarding-subsection" aria-label="Registration certificate review">
            <h3>Registration certificate</h3>
            <p>{typeof certificate.file_name === "string" ? certificate.file_name : "Uploaded certificate"}</p>
            <p>Review status: <StatusBadge value={typeof certificate.review_status === "string" ? certificate.review_status : "pending_review"} /></p>
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => void downloadCertificate()}>
              Download certificate
            </button>
            {!(["APPROVED", "FULFILLED", "REJECTED", "CLOSED", "CANCELLED"].includes(item.status)) && (
              <div className="onboarding-action-form">
                <button type="button" className="button button--primary" disabled={busy} onClick={() => void reviewCertificate("verified")}>Verify certificate</button>
                <label><span>Reason if rejecting the certificate</span><textarea value={certificateReason} onChange={(event) => setCertificateReason(event.target.value)} maxLength={1000} rows={2} /></label>
                <button type="button" className="button button--danger" disabled={busy || !certificateReason.trim()} onClick={() => void reviewCertificate("rejected")}>Reject certificate</button>
              </div>
            )}
            <p className="onboarding-help">Download and inspect the certificate before recording a review. Verification is required before approving this request.</p>
          </section>
        )}

      </div>
      <div className="access-request-detail__tab-panel" hidden={activeTab !== "review"}>
        <section className="onboarding-subsection">
          <h3>Customer communication and review</h3>
          {["CLOSED", "CANCELLED", "EXPIRED", "REJECTED"].includes(item.status) && <form className="onboarding-action-form" onSubmit={(event) => void reopenRequest(event)}>
            <label><span>Reopen request (reason sent to applicant)</span><textarea value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} maxLength={1000} rows={3} required /></label>
            <button type="submit" className="button button--primary" disabled={busy || !reopenReason.trim()}>Reopen request</button>
          </form>}
          {item.customer_visible_update && (
            <p className="onboarding-last-update"><strong>Latest customer update:</strong> {item.customer_visible_update}</p>
          )}
          <section className="onboarding-notifications" aria-labelledby="request-notification-status-title">
            <h4 id="request-notification-status-title">Notification delivery status</h4>
            {item.notification_warnings.length > 0 && (
              <div className="onboarding-notification-warning" role="status">
                <AlertTriangle size={15} aria-hidden="true" />
                <div>
                  <strong>Some notifications were not queued</strong>
                  <ul>
                    {item.notification_warnings.map((warning) => (
                      <li key={warning.id}>
                        {formatStatus(warning.purpose)} · {formatStatus(warning.reason)} · {formatTimestamp(warning.created_at)}
                      </li>
                    ))}
                  </ul>
                  <p>
                    {item.notification_warnings.some((warning) => warning.retryable)
                      ? "The encrypted original message can be retried after correcting queue or recipient configuration. Use an approved alternate channel if it still fails."
                      : "No safe retry snapshot is available for this older failure. Follow up through an approved alternate channel."}
                  </p>
                  {item.notification_warnings.filter((warning) => warning.retryable).map((warning) => (
                    <button
                      key={warning.id}
                      type="button"
                      className="button button--secondary"
                      disabled={Boolean(retryingNotification) || busy}
                      onClick={() => void retryNotificationWarning(warning)}
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      {retryingNotification === warning.id ? "Queueing…" : `Retry ${formatStatus(warning.purpose)}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {item.notifications.length === 0 ? (
              <p className="empty-inline">
                {item.notification_warnings.length > 0
                  ? "No queued notifications are recorded for this request."
                  : "No notification issues are recorded for this request."}
              </p>
            ) : (
              <ul>
                {item.notifications.map((notification) => (
                  <li key={notification.id}>
                    <div>
                      <strong>{formatStatus(notification.purpose)}</strong>
                      <StatusBadge value={notification.outbox_status ?? notification.status} />
                      <span>
                        {notification.attempt_count > 0
                          ? `${notification.attempt_count}/${notification.max_attempts} attempts`
                          : "Not yet attempted"}
                      </span>
                      {notification.failure_code && <span>Failure code: {notification.failure_code}</span>}
                    </div>
                    {notification.retryable && (
                      <button
                        type="button"
                        className="button button--secondary"
                        disabled={Boolean(retryingNotification) || busy}
                        onClick={() => void retryNotification(notification)}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                        {retryingNotification === notification.id ? "Queueing…" : "Retry notification"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="onboarding-help">A queued retry or provider acceptance does not confirm delivery to the recipient.</p>
          </section>
          {allowedTransitions.length > 0 ? (
            <form className="onboarding-action-form" onSubmit={(event) => void submitUpdate(event)}>
              <label>
                <span>Change request status</span>
                <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                  <option value="">Keep current status</option>
                  {allowedTransitions.map((status) => <option value={status} key={status}>{formatStatus(status)}</option>)}
                </select>
              </label>
              <label>
                <span>Customer-visible update{statusNeedsCustomerReason ? " (required)" : ""}</span>
                <textarea
                  value={customerUpdate}
                  onChange={(event) => setCustomerUpdate(event.target.value)}
                  maxLength={1000}
                  rows={3}
                  aria-describedby="request-update-help"
                />
              </label>
              <p id="request-update-help" className="onboarding-help">
                Approval, rejection, hold, and cancellation decisions require an explanation. Email queueing does not confirm delivery.
              </p>
              {nextStatus === "APPROVED" && item.possible_duplicate && (
                <label><span>Duplicate review rationale (required)</span><textarea value={duplicateReviewReason} onChange={(event) => setDuplicateReviewReason(event.target.value)} maxLength={1000} rows={2} /></label>
              )}
              <button type="submit" className="button button--primary" disabled={busy || !canUpdate}>
                <CheckCircle2 size={15} aria-hidden="true" /> Save request update
              </button>
            </form>
          ) : (
            <p className="empty-inline">This request has no further status transitions.</p>
          )}
        </section>

      </div>
      <div className="access-request-detail__tab-panel" hidden={activeTab !== "activity"}>
        <section className="onboarding-subsection">
          <h3>Review ownership and internal notes</h3>
          <div className="onboarding-review-assignment">
            <label><span>Assign Super Admin reviewer</span><select value={selectedReviewer} onChange={(event) => setSelectedReviewer(event.target.value)}><option value="">Choose reviewer</option>{reviewers.map((reviewer) => <option key={reviewer.id} value={reviewer.id}>{reviewer.name} · {reviewer.email}</option>)}</select></label>
            <button type="button" className="button button--secondary" disabled={busy || !selectedReviewer} onClick={() => void assignReviewer()}>Assign reviewer</button>
          </div>
          <form className="onboarding-action-form" onSubmit={(event) => void addInternalNote(event)}>
            <label><span>Private administrative note</span><textarea value={internalNote} onChange={(event) => setInternalNote(event.target.value)} maxLength={4000} rows={3} /></label>
            <button type="submit" className="button button--secondary" disabled={busy || !internalNote.trim()}>Add internal note</button>
          </form>
          <ul className="onboarding-request-timeline" aria-label="Request history">
          {item.events.map((event) => <li key={event.id}><span className="onboarding-timeline-dot" aria-hidden="true" /><div><strong>{event.event_type === "internal_note_added" ? "Private note" : formatStatus(event.event_type)}</strong><time dateTime={event.created_at}>{formatTimestamp(event.created_at)}</time><small>Actor: {event.actor_name || event.actor_user_id || "System"}</small>{typeof event.details.note === "string" && <p>{event.details.note}</p>}{typeof event.details.reviewer_email === "string" && <p>Assigned reviewer: {event.details.reviewer_email}</p>}{event.from_status && event.to_status && event.from_status !== event.to_status && <p>{formatStatus(event.from_status)} → {formatStatus(event.to_status)}</p>}</div></li>)}
          </ul>
        </section>

        {item.case && (
          <section className="onboarding-subsection" aria-label="Assisted onboarding engagement">
            <h3>Contact, follow-up and sessions</h3>
            {engagementError && <p className="inline-error" role="alert">{engagementError}</p>}
            {engagementLoading ? (
              <p className="empty-inline">Loading engagement history…</p>
            ) : (
              <>
                <form className="onboarding-action-form" onSubmit={(event) => void recordActivity(event)}>
                  <label><span>Activity type</span>
                    <select value={activityType} onChange={(event) => setActivityType(event.target.value)}>
                      <option value="initial_contact">Initial contact</option>
                      <option value="follow_up_call">Follow-up call</option>
                      <option value="email">Email</option>
                      <option value="meeting">Meeting</option>
                      <option value="video_consultation">Video consultation</option>
                      <option value="business_response">Business response</option>
                      <option value="missed_contact">Missed contact</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label><span>Contact method</span>
                    <select value={contactMethod} onChange={(event) => setContactMethod(event.target.value)}>
                      <option value="email">Email</option>
                      <option value="phone">Phone</option>
                      <option value="meeting">Meeting</option>
                      <option value="video">Video</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label><span>Outcome</span>
                    <select value={activityOutcome} onChange={(event) => setActivityOutcome(event.target.value)}>
                      <option value="contact_successful">Contact successful</option>
                      <option value="no_response">No response</option>
                      <option value="callback_requested">Callback requested</option>
                      <option value="interested">Interested</option>
                      <option value="not_interested">Not interested</option>
                      <option value="needs_information">Needs information</option>
                      <option value="postponed">Postponed</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label><span>Occurred at</span><input type="datetime-local" value={activityOccurredAt} onChange={(event) => setActivityOccurredAt(event.target.value)} /></label>
                  <label><span>Follow-up due (optional)</span><input type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} /></label>
                  <label><span>Contact note</span><textarea value={activityMessage} onChange={(event) => setActivityMessage(event.target.value)} maxLength={4000} rows={3} /></label>
                  <button type="submit" className="button button--secondary" disabled={busy || !activityMessage.trim()}><CheckCircle2 size={15} aria-hidden="true" /> Record contact</button>
                </form>

                {activities.length > 0 && (
                  <ul className="onboarding-notifications" aria-label="Contact history">
                    {activities.map((activity) => (
                      <li key={activity.id}>
                        <strong>{formatStatus(activity.activity_type)} · {formatStatus(activity.contact_method)}</strong>
                        <StatusBadge value={activity.outcome} />
                        <span>{formatTimestamp(activity.occurred_at)}</span>
                        {typeof activity.summary === "string" && <p>{activity.summary}</p>}
                      </li>
                    ))}
                  </ul>
                )}

                <form className="onboarding-action-form" onSubmit={(event) => void scheduleSession(event)}>
                  <label><span>Session start</span><input type="datetime-local" value={sessionStartsAt} onChange={(event) => setSessionStartsAt(event.target.value)} /></label>
                  <label><span>Session end</span><input type="datetime-local" value={sessionEndsAt} onChange={(event) => setSessionEndsAt(event.target.value)} /></label>
                  <label><span>Session type</span>
                    <select value={sessionType} onChange={(event) => setSessionType(event.target.value)}>
                      <option value="video_meeting">Video meeting</option>
                      <option value="in_person">In person</option>
                      <option value="telephone">Telephone</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label><span>Verified meeting link (optional)</span><input type="url" value={meetingLink} onChange={(event) => setMeetingLink(event.target.value)} maxLength={2048} /></label>
                  <label><span>Preparation instructions</span><textarea value={sessionPreparation} onChange={(event) => setSessionPreparation(event.target.value)} maxLength={4000} rows={3} /></label>
                  <button type="submit" className="button button--primary" disabled={busy || !sessionStartsAt || !sessionEndsAt}><FileCheck2 size={15} aria-hidden="true" /> Schedule session</button>
                </form>

                {sessions.length > 0 && (
                  <ul className="onboarding-notifications" aria-label="Scheduled sessions">
                    {sessions.map((session) => (
                      <li key={session.id}>
                        <strong>{formatStatus(session.session_type)}</strong>
                        <StatusBadge value={session.status} />
                        <span>{formatTimestamp(session.starts_at)}–{formatTimestamp(session.ends_at)} · {session.time_zone}</span>
                        {typeof session.location_or_link === "string" && session.location_or_link && (
                          <a href={session.location_or_link} target="_blank" rel="noreferrer">Open meeting link</a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

      </div>
      <div className="access-request-detail__tab-panel" hidden={activeTab !== "workspace"}>
        <section className="onboarding-subsection">
          <h3>Organization and account</h3>
          {item.organization ? <>
            <dl className="onboarding-information">
              <div><dt>Organization identifier</dt><dd>{item.organization.id}</dd></div>
              <div><dt>Organization status</dt><dd><StatusBadge value={item.organization.status} /></dd></div>
              <div><dt>Workspace tenant</dt><dd>{item.organization.tenant_id}</dd></div>
            </dl>
            <h4>Existing organization administrators</h4>
            {item.organization.administrators.length ? <ul className="onboarding-notifications">{item.organization.administrators.map((administrator) => <li key={administrator.user_id}><strong>{administrator.name}</strong><span>{administrator.email ?? "Email unavailable"}</span><StatusBadge value={administrator.role} /></li>)}</ul> : <p className="empty-inline">No active organization memberships are recorded yet.</p>}
          </> : <p className="empty-inline">The organization workspace is created after approval and case conversion.</p>}
        </section>

        {item.status === "APPROVED" && !item.converted && (
          <section className="onboarding-subsection">
            <h3>Create the onboarding case</h3>
            <form className="onboarding-action-form onboarding-match-form" onSubmit={(event) => void findMatches(event)}>
              <label>
                <span>Find an available existing organization to link (optional)</span>
                <input value={matchSearch} onChange={(event) => setMatchSearch(event.target.value)} maxLength={120} />
              </label>
              <button type="submit" className="button button--secondary" disabled={findingMatches || busy}>
                <Search size={15} aria-hidden="true" /> {findingMatches ? "Searching…" : "Find organizations"}
              </button>
            </form>
            {matchError && <p className="inline-error" role="alert">{matchError}</p>}
            {matches.length > 0 && (
              <fieldset className="onboarding-match-list">
                <legend>Matching draft organizations</legend>
                <label className="onboarding-match-option">
                  <input
                    type="radio"
                    name={`organization-match-${item.id}`}
                    checked={!selectedOrganization}
                    onChange={() => setSelectedOrganization("")}
                  />
                  <span>Create a new organization</span>
                </label>
                {matches.map((match) => (
                  <label className="onboarding-match-option" key={match.id}>
                    <input
                      type="radio"
                      name={`organization-match-${item.id}`}
                      value={match.id}
                      checked={selectedOrganization === match.id}
                      onChange={() => setSelectedOrganization(match.id)}
                    />
                    <span>{match.name} <small>{match.id} · {formatStatus(match.onboarding_method)}</small></span>
                  </label>
                ))}
              </fieldset>
            )}
            {item.possible_duplicate && (
              <label className="onboarding-field">
                <span>Duplicate review rationale (required)</span>
                <textarea
                  value={duplicateReviewReason}
                  onChange={(event) => setDuplicateReviewReason(event.target.value)}
                  maxLength={1000}
                  rows={2}
                />
                <small>Recorded in the request audit history; this explanation is not sent to the applicant.</small>
              </label>
            )}
            <button type="button" className="button button--primary" disabled={busy} onClick={() => void convertRequest()}>
              <ArrowRight size={15} aria-hidden="true" /> Convert approved request
            </button>
          </section>
        )}

        {item.case && (
          <section className="onboarding-case-card">
            <div>
              <p className="eyebrow">Onboarding case</p>
              <strong>{item.case.id}</strong>
              <p><StatusBadge value={item.case.status} /> {item.case.invitation_status && <StatusBadge value={item.case.invitation_status} />}</p>
              {item.case.invitation_status === "pending" && (
                <small>Invitation email accepted is not proof of final delivery.</small>
              )}

            </div>
            {item.case.invitation_status !== "pending" && item.case.invitation_status !== "accepted" && (
              <button type="button" className="button button--secondary" disabled={busy} onClick={() => void inviteAdministrator()}>
                <UserPlus size={15} aria-hidden="true" /> Invite administrator
              </button>
            )}
            {item.case.invitation_status === "accepted" && (
            <span className="onboarding-invitation-accepted">Invitation accepted; membership activation was recorded.</span>
            )}
            {item.case.invitation && (
            <dl className="onboarding-information">
              <div><dt>Invitation reference</dt><dd>{item.case.invitation.id}</dd></div>
              <div><dt>Invited email</dt><dd>{item.case.invitation.email}</dd></div>
              <div><dt>Approved role</dt><dd>{formatStatus(item.case.invitation.role)}</dd></div>
              <div><dt>Invitation status</dt><dd><StatusBadge value={item.case.invitation.status} /></dd></div>
              <div><dt>Delivery status</dt><dd>{formatStatus(item.case.invitation.provider_status ?? "not reported")}</dd></div>
              <div><dt>Created</dt><dd>{formatTimestamp(item.case.invitation.created_at)}</dd></div>
              <div><dt>Expires</dt><dd>{formatTimestamp(item.case.invitation.expires_at)}</dd></div>
              <div><dt>Accepted</dt><dd>{item.case.invitation.accepted_at ? formatTimestamp(item.case.invitation.accepted_at) : "—"}</dd></div>
              <div><dt>Revoked</dt><dd>{item.case.invitation.revoked_at ? formatTimestamp(item.case.invitation.revoked_at) : "—"}</dd></div>
            </dl>
            )}
            <button type="button" className="button button--text" onClick={() => onNavigate("onboarding")}>
              View applications <ChevronRight size={15} aria-hidden="true" />
            </button>
          </section>
        )}

      </div>
      {error && <p className="inline-error onboarding-feedback" role="alert">{error}</p>}
    </section>
  );
}

export function AssistedRequestsPage({
  token,
  onNavigate,
  refreshKey,
  initialRequestType = "",
}: {
  token: string;
  onNavigate: (page: AdminPage) => void;
  refreshKey: number;
  initialRequestType?: string;
}) {
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const linkedStatus = params.get("status") ?? "";
    return {
      status: accessRequestStatuses.includes(linkedStatus) ? linkedStatus : "",
      requestType: initialRequestType,
      duplicate: "",
      search: "",
      organization: "",
      role: "",
      submittedAfter: "",
      submittedBefore: "",
      sort: "newest",
      reference: params.get("reference")?.trim() ?? "",
    };
  });
  const [formFilters, setFormFilters] = useState(filters);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<AsyncState<AssistedRequestList>>({ kind: "loading" });
  const [selection, setSelection] = useState<AssistedRequest | null>(null);
  const [detailTab, setDetailTab] = useState<AccessRequestDetailTab>("submission");
  const initialLinkedReference = useRef(filters.reference.trim().toUpperCase());
  const viewTrigger = useRef<HTMLButtonElement | null>(null);
  const queueHeading = useRef<HTMLHeadingElement>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [detail, setDetail] = useState<AsyncState<AssistedRequestDetail> | null>(null);
  const pageSize = 25;

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
    if (filters.status) params.set("status", filters.status);
    if (filters.requestType) params.set("request_type", filters.requestType);
    if (filters.duplicate) params.set("possible_duplicate", filters.duplicate);
    if (filters.search.trim()) params.set("search", filters.search.trim());
    if (filters.organization.trim()) params.set("organization", filters.organization.trim());
    if (filters.role) params.set("requested_role", filters.role);
    if (filters.submittedAfter) params.set("submitted_after", filters.submittedAfter);
    if (filters.submittedBefore) params.set("submitted_before", filters.submittedBefore);
    if (filters.sort) params.set("sort", filters.sort);
    if (filters.reference.trim()) params.set("reference", filters.reference.trim());
    return params.toString();
  }, [filters, offset]);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/assisted-requests?${query}`,
      token,
      controller.signal,
    ).then(parseAssistedRequests)
      .then((data) => {
        if (controller.signal.aborted) return;
        const reference = filters.reference.trim().toUpperCase();
        if (reference && data.items.some((item) => item.reference !== reference)) {
          setSelection(null);
          setResult({ kind: "error", message: "The API did not return the requested reference. No other request was opened." });
          return;
        }
        setResult({ kind: "ready", data });
        if (initialLinkedReference.current && reference === initialLinkedReference.current) {
          initialLinkedReference.current = "";
          if (data.items.length === 1) setSelection(data.items[0]);
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResult({ kind: "error", message: readFailure(failure) });
      });
    return () => controller.abort();
  }, [filters.reference, query, refreshKey, retry, token]);

  const selectedId = selection?.id;
  const selectedReference = selection?.reference;
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setDetail({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/assisted-requests/${encodeURIComponent(selectedId)}`,
      token,
      controller.signal,
    ).then(parseAssistedRequestDetail)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.id !== selectedId || data.reference !== selectedReference) {
          setDetail({ kind: "error", message: "The API returned a different request. No details or actions were opened." });
          return;
        }
        setDetail({ kind: "ready", data });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setDetail({ kind: "error", message: readFailure(failure) });
      });
    return () => controller.abort();
  }, [detailRetry, selectedId, selectedReference, token]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    initialLinkedReference.current = "";
    setFilters(formFilters);
    setOffset(0);
  };

  const resetFilters = () => {
    const reset = { status: "", requestType: initialRequestType, duplicate: "", search: "", organization: "", role: "", submittedAfter: "", submittedBefore: "", sort: "newest", reference: "" };
    initialLinkedReference.current = "";
    setFilters(reset);
    setFormFilters(reset);
    setOffset(0);
  };
  const viewRequest = (item: AssistedRequest, trigger: HTMLButtonElement) => {
    viewTrigger.current = trigger;
    setDetail(null);
    setDetailTab("submission");
    setSelection(item);
  };
  const closeRequest = () => {
    setSelection(null);
    setDetail(null);
    const trigger = viewTrigger.current;
    viewTrigger.current = null;
    const id = selection?.id;
    window.requestAnimationFrame(() => {
      const rowButton = id ? document.getElementById(`access-queue-view-${id}`) : null;
      (trigger?.isConnected ? trigger : rowButton ?? queueHeading.current)?.focus({ preventScroll: true });
    });
  };

  const items = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const detailItem = detail?.kind === "ready" && detail.data.id === selectedId && detail.data.reference === selectedReference ? detail.data : null;
  const advancedCount = [
    filters.organization, filters.requestType !== initialRequestType && filters.requestType,
    filters.role, filters.duplicate, filters.submittedAfter, filters.submittedBefore, filters.reference,
  ].filter(Boolean).length;
  const hasFilters = advancedCount > 0 || !!filters.status || !!filters.search || filters.sort !== "newest";

  return (
    <div className="access-request-queue">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Onboarding management</p>
          <h1>{initialRequestType ? "Assisted onboarding requests" : "Access requests"}</h1>
          <p>Find a submission and open its review, activity, and workspace details.</p>
        </div>
        <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={() => setRetry((value) => value + 1)}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </header>
      <WorkspaceTabs current={initialRequestType ? "assisted" : "requests"} onNavigate={onNavigate} />
      <section className="access-request-queue__card" aria-labelledby="access-request-queue-title">
        <div className="access-request-queue__card-heading">
          <div><h2 id="access-request-queue-title" tabIndex={-1} ref={queueHeading}>{initialRequestType ? "Assisted request queue" : "Request queue"}</h2><p>Open a request to review its submission and manage next steps.</p></div>
          {result.kind === "ready" && <span className="access-request-queue__count" role="status">{total.toLocaleString("en-KE")} {total === 1 ? "request" : "requests"}</span>}
        </div>
        <form className="access-request-queue__filters" onSubmit={applyFilters}>
          <div className="access-request-queue__quick-filters">
            <label className="filter-field filter-field--search">
              <span>Search requests</span>
              <input value={formFilters.search} onChange={(event) => setFormFilters((value) => ({ ...value, search: event.target.value }))} maxLength={120} autoComplete="off" placeholder="Applicant, email, organization or reference" />
            </label>
            <label className="filter-field">
              <span>Request status</span>
              <select value={formFilters.status} onChange={(event) => setFormFilters((value) => ({ ...value, status: event.target.value }))}>
                <option value="">All statuses</option>
                {accessRequestStatuses.map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
              </select>
            </label>
            <label className="filter-field"><span>Sort by</span><select value={formFilters.sort} onChange={(event) => setFormFilters((value) => ({ ...value, sort: event.target.value }))}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="organization">Organization</option></select></label>
            <button type="submit" className="button button--primary"><Search size={15} aria-hidden="true" /> Apply filters</button>
          </div>
          <div className="access-request-queue__filter-tools">
            <details className="access-request-queue__advanced">
              <summary>More filters{advancedCount > 0 ? ` (${advancedCount} active)` : ""}<ChevronDown size={16} aria-hidden="true" /></summary>
              <div className="access-request-queue__advanced-grid">
                <label className="filter-field">
                  <span>Organization</span>
                  <input value={formFilters.organization} onChange={(event) => setFormFilters((value) => ({ ...value, organization: event.target.value }))} maxLength={200} autoComplete="organization" />
                </label>
                {!initialRequestType && <label className="filter-field">
                  <span>Request type</span>
                  <select value={formFilters.requestType} onChange={(event) => setFormFilters((value) => ({ ...value, requestType: event.target.value }))}>
                    <option value="">All types</option>
                    <option value="access_application">Access application</option>
                    <option value="assisted_onboarding">Assisted onboarding</option>
                    <option value="legacy">Legacy</option>
                  </select>
                </label>}
                <label className="filter-field">
                  <span>Requested role</span>
                  <select value={formFilters.role} onChange={(event) => setFormFilters((value) => ({ ...value, role: event.target.value }))}>
                    <option value="">All roles</option><option value="owner">Owner</option><option value="analyst">Analyst</option><option value="auditor">Auditor</option>
                  </select>
                </label>
                <label className="filter-field">
                  <span>Duplicate review</span>
                  <select value={formFilters.duplicate} onChange={(event) => setFormFilters((value) => ({ ...value, duplicate: event.target.value }))}>
                    <option value="">All requests</option><option value="true">Possible duplicates</option><option value="false">No duplicate flag</option>
                  </select>
                </label>
                <label className="filter-field filter-field--search">
                  <span>Submission date from</span>
                  <input
                    type="date" value={formFilters.submittedAfter}
                    onChange={(event) => setFormFilters((value) => ({ ...value, submittedAfter: event.target.value }))}
                  />
                </label>
                <label className="filter-field"><span>Submission date to</span><input type="date" value={formFilters.submittedBefore} onChange={(event) => setFormFilters((value) => ({ ...value, submittedBefore: event.target.value }))} /></label>
                <label className="filter-field filter-field--search"><span>Request reference</span><input value={formFilters.reference} onChange={(event) => setFormFilters((value) => ({ ...value, reference: event.target.value }))} maxLength={64} autoComplete="off" /></label>
              </div>
              <button type="submit" className="button button--secondary"><Search size={15} aria-hidden="true" /> Apply advanced filters</button>
            </details>
            {hasFilters && <button type="button" className="button button--text" onClick={resetFilters}>Clear filters</button>}
          </div>
        </form>
        {result.kind === "error" && (
          <div className="access-request-queue__state">
            <p className="inline-error" role="alert">{result.message}</p>
            <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button>
          </div>
        )}
        {result.kind === "loading" && <p className="access-request-queue__state" role="status">Loading requests…</p>}
        {result.kind === "ready" && items.length === 0 && <p className="access-request-queue__state">No requests match these filters.</p>}
        {items.length > 0 && (
          <div className="access-request-queue__records">
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Applicant</span><span>Status</span><span>Submitted</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Access requests">
              {items.map((item) => (
                <li className="access-request-queue__row" key={item.id}>
                  <div className="access-request-queue__organization">
                    <strong>{item.organization_name}</strong><span>{item.reference}</span>
                    <small>{formatStatus(item.request_type)} · {formatStatus(item.requested_role ?? "owner")}</small>
                  </div>
                  <div className="access-request-queue__person">
                    <strong>{item.full_name}</strong><span>{item.email}</span>
                  </div>
                  <div className="access-request-queue__status">
                    <StatusBadge value={item.status} />
                    <small>{item.assigned_reviewer ? `Reviewer: ${item.assigned_reviewer}` : "Unassigned"}</small>
                    {item.possible_duplicate && <span className="access-request-queue__duplicate">Possible duplicate</span>}
                  </div>
                  <time dateTime={item.created_at}>{formatTimestamp(item.created_at)}</time>
                  <button type="button" id={`access-queue-view-${item.id}`} className="button button--secondary access-request-queue__view"
                    aria-haspopup="dialog" aria-label={`View ${item.organization_name}, request ${item.reference}`}
                    onClick={(event) => viewRequest(item, event.currentTarget)}>
                    <Eye size={16} aria-hidden="true" /> View
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {result.kind === "ready" && total > 0 && (
          <div className="access-request-queue__pagination table-footer">
            <span>{items.length ? `${offset + 1}–${offset + items.length} of ${total}` : `0 shown of ${total}`}</span>
            <div className="pagination">
              <button type="button" aria-label="Previous request page" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next request page" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}><ChevronRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>
      {selection && (
        <AccessRequestDialog key={selection.id} request={selection} onClose={closeRequest}>
          {(!detail || detail.kind === "loading") && <p className="access-request-dialog__state" role="status">Loading request details…</p>}
          {detail?.kind === "error" && (
            <div className="access-request-dialog__state">
              <p className="inline-error" role="alert">{detail.message}</p>
              <button type="button" className="button button--secondary" onClick={() => setDetailRetry((value) => value + 1)}>Reload details</button>
            </div>
          )}
          {detailItem && (
            <RequestDetailPanel
              key={detailItem.id}
              item={detailItem}
              token={token}
              reviewers={result.kind === "ready" ? result.data.reviewers : []}
              onNavigate={onNavigate}
              activeTab={detailTab}
              onTabChange={setDetailTab}
              onChanged={() => {
                setDetailRetry((value) => value + 1);
                setRetry((value) => value + 1);
              }}
            />
          )}
        </AccessRequestDialog>
      )}
    </div>
  );
}

export function AccessRequestsOverviewPage({
  token,
  onNavigate,
  refreshKey,
}: {
  token: string;
  onNavigate: (page: AdminPage) => void;
  refreshKey: number;
}) {
  const [result, setResult] = useState<AsyncState<AccessRequestOverview>>({ kind: "loading" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(
      "/api/v1/auth/onboarding/admin/assisted-requests/overview",
      token,
      controller.signal,
    ).then(parseAccessRequestOverview)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ kind: "ready", data });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          const message = failure instanceof AdminApiError && (failure.status === 0 || failure.status >= 500)
            ? "The onboarding overview is temporarily unavailable. Try refreshing in a moment."
            : readFailure(failure);
          setResult({ kind: "error", message });
        }
      });
    return () => controller.abort();
  }, [refreshKey, retry, token]);

  const overview = result.kind === "ready" ? result.data : null;
  const refresh = () => setRetry((value) => value + 1);
  const count = (value: number) => value.toLocaleString("en-KE");
  const reviewers = overview ? [...overview.review_workload.reviewers].sort(
    (a, b) => b.open_requests - a.open_requests || a.name.localeCompare(b.name),
  ) : [];
  const extraCounts = overview ? Object.entries(overview.status_counts).filter(
    ([status]) => !accessRequestStatuses.includes(status),
  ) : [];

  return (
    <div className="access-overview">
      <header className="access-overview__header">
        <div>
          <p className="eyebrow">Onboarding management</p>
          <h1>Access request overview</h1>
          <p>See what needs attention, who is handling it, and what changed recently.</p>
        </div>
        <div className="access-overview__actions">
          <button type="button" className="button button--secondary" onClick={refresh} disabled={result.kind === "loading"}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
          <a className="button button--primary" href={ACCESS_REQUESTS_PATH}>
            Open request queue <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </header>
      <WorkspaceTabs current="overview" onNavigate={onNavigate} />
      <div className="access-overview__content" aria-busy={result.kind === "loading"}>
        {result.kind === "loading" && (
          <p className="access-overview__state" role="status">Loading onboarding overview…</p>
        )}
        {result.kind === "error" && (
          <section className="access-overview__state" aria-labelledby="access-overview-error">
            <AlertTriangle size={22} aria-hidden="true" />
            <h2 id="access-overview-error">Couldn’t load the overview</h2>
            <p role="alert">{result.message}</p>
            <button type="button" className="button button--secondary" onClick={refresh}>Try again</button>
          </section>
        )}
        {overview && (
          <>
            <section aria-labelledby="access-overview-work">
              <div className="access-overview__section-heading">
                <h2 id="access-overview-work">At a glance</h2>
                <p>Counts across all public onboarding requests.</p>
              </div>
              <dl className="access-overview__metrics">
                {[
                  { label: "Actionable", value: overview.actionable, hint: "Open or awaiting follow-up", icon: ClipboardList, attention: true },
                  { label: "Newly submitted", value: overview.status_counts.RECEIVED ?? 0, hint: "Received and not yet progressed", icon: Inbox },
                  { label: "Unassigned", value: overview.review_workload.unassigned, hint: "Open requests without a reviewer", icon: Users },
                  { label: "Total requests", value: overview.total, hint: "All requests, across every status", icon: Layers3 },
                ].map(({ label, value, hint, icon: Icon, attention }) => (
                  <div className={attention ? "access-overview__metric access-overview__metric--primary" : "access-overview__metric"} key={label}>
                    <dt><span className="access-overview__icon"><Icon size={18} aria-hidden="true" /></span>{label}</dt>
                    <dd><strong>{count(value)}</strong><span>{hint}</span></dd>
                  </div>
                ))}
              </dl>
            </section>

            <div className="access-overview__columns">
              <div className="access-overview__stack">
                <section className="access-overview__card" aria-labelledby="access-overview-recent">
                  <div className="access-overview__card-heading">
                    <div><h2 id="access-overview-recent">Recent requests</h2><p>Latest submissions, newest first.</p></div>
                    {overview.recent_requests.length > 0 && <span className="access-overview__pill">{count(overview.recent_requests.length)} recent</span>}
                  </div>
                  {overview.recent_requests.length === 0
                    ? <p className="access-overview__empty">No access requests have been submitted.</p>
                    : <ul className="access-overview__list">
                      {overview.recent_requests.map((item) => (
                        <li key={item.id}>
                          <a className="access-overview__request" href={accessRequestHref("reference", item.reference)} aria-label={`Open ${item.organization_name}, request ${item.reference}`}>
                            <div className="access-overview__request-main">
                              <strong>{item.organization_name}</strong>
                              <span>{item.reference} · {item.full_name}</span>
                              <span>{formatStatus(item.request_type)} · {formatStatus(item.requested_role)}</span>
                            </div>
                            <div className="access-overview__request-meta">
                              <StatusBadge value={item.status} />
                              <time dateTime={item.created_at}>{formatTimestamp(item.created_at)}</time>
                            </div>
                            <ChevronRight size={17} aria-hidden="true" className="access-overview__chevron" />
                          </a>
                        </li>
                      ))}
                    </ul>}
                </section>

                <section className="access-overview__card" aria-labelledby="access-overview-activity">
                  <div className="access-overview__card-heading">
                    <div><h2 id="access-overview-activity">Recent activity</h2><p>Latest recorded changes to onboarding requests.</p></div>
                    <span className="access-overview__icon"><Activity size={18} aria-hidden="true" /></span>
                  </div>
                  {overview.recent_activity.length === 0
                    ? <p className="access-overview__empty">No request activity has been recorded.</p>
                    : <ol className="access-overview__list access-overview__timeline">
                      {overview.recent_activity.map((event) => (
                        <li key={event.id}>
                          <span className="access-overview__dot" aria-hidden="true" />
                          <div>
                            <strong>{formatStatus(event.event_type)}</strong>
                            <span>
                              <a href={accessRequestHref("reference", event.reference)}>{event.reference}</a> · {event.actor_name}
                            </span>
                          </div>
                          <time dateTime={event.created_at}>{formatTimestamp(event.created_at)}</time>
                        </li>
                      ))}
                    </ol>}
                </section>

              </div>
              <div className="access-overview__stack">
                <section className="access-overview__card" aria-labelledby="access-overview-reviewers">
                  <div className="access-overview__card-heading">
                    <div><h2 id="access-overview-reviewers">Reviewer workload</h2><p>Open assignments by active reviewer.</p></div>
                    <span className="access-overview__icon"><Users size={18} aria-hidden="true" /></span>
                  </div>
                  <div className="access-overview__workload">
                    <span>Unassigned open requests</span>
                    <strong>{count(overview.review_workload.unassigned)}</strong>
                  </div>
                  {reviewers.length === 0
                    ? <p className="access-overview__empty">No active reviewer assignments.</p>
                    : <ul className="access-overview__list">
                      {reviewers.map((reviewer) => (
                        <li className="access-overview__reviewer" key={reviewer.id}>
                          <div><strong>{reviewer.name}</strong><span>{reviewer.email}</span></div>
                          <span className="access-overview__pill">{count(reviewer.open_requests)} open</span>
                        </li>
                      ))}
                    </ul>}
                </section>

                <section className="access-overview__card" aria-labelledby="access-overview-status">
                  <div className="access-overview__card-heading">
                    <div><h2 id="access-overview-status">Requests by status</h2><p>Select a status to filter the request queue.</p></div>
                    <span className="access-overview__icon"><Layers3 size={18} aria-hidden="true" /></span>
                  </div>
                  {accessRequestStatusGroups.map((group, index) => {
                    const list = (
                      <ul className="access-overview__list">
                        {group.statuses.map(([status, label]) => (
                          <li key={status}>
                            <a href={accessRequestHref("status", status)}>
                              <span>{label}</span><strong>{count(overview.status_counts[status] ?? 0)}</strong>
                            </a>
                          </li>
                        ))}
                      </ul>
                    );
                    return index === 0 ? (
                      <div className="access-overview__status-group" key={group.title}>
                        <h3>{group.title}</h3>
                        {list}
                      </div>
                    ) : (
                      <details className="access-overview__status-group" key={group.title}>
                        <summary>
                          {group.title}
                          <span>
                            <strong>{count(group.statuses.reduce((sum, [status]) => sum + (overview.status_counts[status] ?? 0), 0))}</strong>
                            <ChevronDown size={15} aria-hidden="true" />
                          </span>
                        </summary>
                        {list}
                      </details>
                    );
                  })}
                  {extraCounts.length > 0 && (
                    <div className="access-overview__status-group">
                      <h3>Other statuses</h3>
                      <ul className="access-overview__list">
                        {extraCounts.map(([status, value]) => <li className="access-overview__other" key={status}><span>{formatStatus(status)}</span><strong>{count(value)}</strong></li>)}
                      </ul>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function OnboardingInvitationsPage({
  token,
  refreshKey,
  onNavigate,
}: {
  token: string;
  refreshKey: number;
  onNavigate: (page: AdminPage) => void;
}) {
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<AsyncState<{
    summary: Record<string, number>;
    items: ManagedInvitation[];
    total: number;
  }>>({ kind: "loading" });
  const pageSize = 25;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
    if (status) params.set("status", status);
    setResult({ kind: "loading" });
    void Promise.all([
      adminRequest<unknown>(
        "/api/v1/auth/onboarding/admin/invitations/summary",
        token,
        controller.signal,
      ).then(parseInvitationSummary),
      adminRequest<unknown>(
        `/api/v1/auth/onboarding/admin/invitations?${params}`,
        token,
        controller.signal,
      ).then(parseManagedInvitations),
    ]).then(([summary, list]) => {
      if (controller.signal.aborted) return;
      setResult({ kind: "ready", data: { summary, ...list } });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setResult({ kind: "error", message: readFailure(failure) });
    });
    return () => controller.abort();
  }, [offset, retry, status, token, refreshKey]);

  const data = result.kind === "ready" ? result.data : null;
  const invitation = data?.items.find((item) => item.id === selectedId);
  const count = (value: number) => value.toLocaleString("en-KE");
  const date = (value?: string | null) => value
    ? formatTimestamp(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`)
    : "Not recorded";
  const delivery = (item: ManagedInvitation) => item.provider_status === "accepted" ? "Provider accepted" : formatStatus(item.provider_status ?? "not reported");
  const metrics = [
    ["total", "Total invitations"], ["pending_acceptance", "Awaiting acceptance"],
    ["accepted", "Accepted"], ["expiring_soon", "Expiring soon"],
  ];
  const secondaryMetrics = [
    ["expired", "Expired"], ["revoked", "Revoked"],
    ["email_provider_accepted", "Accepted by email provider"], ["email_delivery_failed", "Email delivery failed"],
  ];
  const metricGroup = (values: string[][], summary: Record<string, number>) => (
    <dl className="onboarding-queue-metrics">
      {values.filter(([key]) => summary[key] !== undefined).map(([key, label]) => (
        <div key={key}><dt>{label}</dt><dd>{count(summary[key])}</dd></div>
      ))}
    </dl>
  );

  return (
    <div className="access-request-queue invitation-queue">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Onboarding management</p>
          <h1>Organization invitations</h1>
          <p>Track invitations from sending through acceptance, expiry, or revocation.</p>
        </div>
        <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={() => setRetry((value) => value + 1)}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </header>
      <WorkspaceTabs current="invitations" onNavigate={onNavigate} />
      {data && (
        <section className="invitation-queue__summary" aria-label="Invitation totals across all statuses">
          {metricGroup(metrics, data.summary)}
          <details className="access-request-queue__advanced">
            <summary>More invitation totals <ChevronDown size={16} aria-hidden="true" /></summary>
            {metricGroup(secondaryMetrics, data.summary)}
          </details>
        </section>
      )}
      <section className="access-request-queue__card" aria-labelledby="invitation-queue-title">
        <div className="access-request-queue__card-heading">
          <div><h2 id="invitation-queue-title">Invitation queue</h2><p>Open an invitation for its recipient, email status, and timeline.</p></div>
          {data && <span className="access-request-queue__count" role="status">{count(data.total)} {data.total === 1 ? "invitation" : "invitations"}</span>}
        </div>
        <div className="access-request-queue__filters">
          <div className="access-request-queue__quick-filters access-request-queue__quick-filters--compact">
            <label className="filter-field">
              <span>Invitation status</span>
              <select aria-label="Invitation status" value={status} onChange={(event) => { setSelectedId(null); setStatus(event.target.value); setOffset(0); }}>
                <option value="">All statuses</option>
                <option value="pending">Pending</option>
                <option value="accepted">Accepted</option>
                <option value="expired">Expired</option>
                <option value="revoked">Revoked</option>
              </select>
            </label>
          </div>
        </div>
        {result.kind === "error" && (
          <div className="access-request-queue__state">
            <p className="inline-error" role="alert">{result.message}</p>
            <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button>
          </div>
        )}
        {result.kind === "loading" && <p className="access-request-queue__state" role="status">Loading organization invitations…</p>}
        {data?.items.length === 0 && <p className="access-request-queue__state">No invitations match this status.</p>}
        {data && data.items.length > 0 && (
          <>
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Invitee</span><span>Status</span><span>Expires</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Organization invitations">
              {data.items.map((item) => (
                <li className="access-request-queue__row" key={item.id}>
                  <div className="access-request-queue__organization">
                    <strong>{item.organization_name}</strong><span>{item.application_reference ?? item.organization_id}</span>
                  </div>
                  <div className="access-request-queue__person"><strong>{item.email}</strong><span>{formatStatus(item.role)}</span></div>
                  <div className="access-request-queue__status"><StatusBadge value={item.status} /><small>Email: {delivery(item)}</small></div>
                  <time dateTime={item.expires_at}>{date(item.expires_at)}</time>
                  <button type="button" className="button button--secondary access-request-queue__view" aria-haspopup="dialog"
                    aria-label={`View invitation for ${item.email} at ${item.organization_name}`} onClick={() => setSelectedId(item.id)}>
                    <Eye size={16} aria-hidden="true" /> View
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {data && data.total > 0 && (
          <div className="access-request-queue__pagination table-footer">
            <span>{data.items.length ? `${count(offset + 1)}–${count(offset + data.items.length)} of ${count(data.total)}` : `0 shown of ${count(data.total)}`}</span>
            <div className="pagination">
              <button type="button" aria-label="Previous invitation page" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next invitation page" disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}><ChevronRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>
      {invitation && (
        <AccessRequestDialog key={invitation.id} title={invitation.organization_name} eyebrow="Invitation details"
          metadata={invitation.application_reference ?? `Invitation ${invitation.id}`} closeLabel="Close invitation details" onClose={() => setSelectedId(null)}>
          <div className="onboarding-detail access-request-detail">
            <div className="access-request-detail__context"><StatusBadge value={invitation.status} /></div>
            <div className="access-request-detail__tab-panel">
              <section className="onboarding-subsection">
                <h3>Recipient and access</h3>
                <dl className="onboarding-information">
                  <div><dt>Invitee</dt><dd>{invitation.email}</dd></div>
                  <div><dt>Role</dt><dd>{formatStatus(invitation.role)}</dd></div>
                  <div><dt>Invitation ID</dt><dd>{invitation.id}</dd></div>
                  {invitation.application_reference && <div><dt>Application reference</dt><dd>{invitation.application_reference}</dd></div>}
                  {invitation.created_by_user_id && <div><dt>Invited by user</dt><dd>{invitation.created_by_user_id}</dd></div>}
                </dl>
              </section>
              <section className="onboarding-subsection">
                <h3>Email delivery</h3>
                <p><StatusBadge value={delivery(invitation)} /></p>
                <p className="onboarding-help">Provider acceptance does not confirm inbox delivery or invitee acceptance.</p>
              </section>
              <section className="onboarding-subsection">
                <h3>Invitation timeline</h3>
                <dl className="onboarding-information">
                  <div><dt>Created</dt><dd>{date(invitation.created_at)}</dd></div>
                  <div><dt>Expires</dt><dd>{date(invitation.expires_at)}</dd></div>
                  <div><dt>Accepted</dt><dd>{date(invitation.accepted_at)}</dd></div>
                  {invitation.accepted_by_user_id && <div><dt>Accepted by user</dt><dd>{invitation.accepted_by_user_id}</dd></div>}
                  {invitation.revoked_at && <div><dt>Revoked</dt><dd>{date(invitation.revoked_at)}</dd></div>}
                </dl>
              </section>
            </div>
          </div>
        </AccessRequestDialog>
      )}
    </div>
  );
}

const informationSections = [
  "business_information",
  "organization_details",
  "ownership_contacts",
  "documents",
  "mpesa",
  "security_access",
  "review",
];

const verificationDocumentTypes = [
  "certificate_of_incorporation",
  "memorandum_articles",
  "beneficial_ownership_disclosure",
  "kra_pin_certificate",
  "authorized_signatory_id",
  "authorization_letter",
  "mpesa_account_proof",
  "bank_settlement_proof",
  "regulatory_license",
];

export function OnboardingApplicationsPage({
  token,
  onNavigate,
  refreshKey,
  initialStatus = "",
  statusGroup = "",
  title = "Organization applications",
}: {
  token: string;
  onNavigate: (page: AdminPage) => void;
  refreshKey: number;
  initialStatus?: string;
  statusGroup?: "" | "approved";
  title?: string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [method, setMethod] = useState("");
  const [draftStatus, setDraftStatus] = useState(initialStatus);
  const [draftMethod, setDraftMethod] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<AsyncState<{ items: Application[]; total: number }>>({ kind: "loading" });
  const [detail, setDetail] = useState<AsyncState<ApplicationDetail> | null>(null);
  const [provisioningResult, setProvisioningResult] = useState<AsyncState<ProvisioningDetail> | null>(null);
  const [linkedReference, setLinkedReference] = useState(() => title === "Organization applications"
    ? new URLSearchParams(window.location.search).get("reference")?.trim() ?? ""
    : "");
  const [selectedApplication, setSelectedApplication] = useState<Application | null>(null);
  const linkedToOpen = useRef(linkedReference);
  const applicationTrigger = useRef<HTMLButtonElement | null>(null);
  const queueTitle = useRef<HTMLHeadingElement>(null);
  const selectedReference = selectedApplication?.application_reference ?? "";
  const selectedTenantId = selectedApplication?.tenant_id;
  const selectedOrganizationId = selectedApplication?.organization_id;
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [informationSection, setInformationSection] = useState(informationSections[0]);
  const [evidenceRequired, setEvidenceRequired] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { notifyError, notifySuccess } = useToast();
  const pageSize = 25;
  const items = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const selected = items.find((item) => item.application_reference === selectedReference) ?? null;
  const detailReady = selected && detail?.kind === "ready"
    && detail.data.reference === selected.application_reference
    && detail.data.tenantId === selected.tenant_id
    && detail.data.organizationId === selected.organization_id
    && detail.data.status === selected.status;
  const provisioning = selected && provisioningResult?.kind === "ready"
    && provisioningResult.data.applicationReference === selected.application_reference
    ? provisioningResult.data : null;

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
    if (linkedReference) params.set("reference", linkedReference);
    if (status) params.set("status", status);
    if (method) params.set("method", method);
    if (statusGroup) params.set("status_group", statusGroup);
    return params.toString();
  }, [linkedReference, method, offset, status, statusGroup]);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/applications?${query}`,
      token,
      controller.signal,
    ).then(parseApplications)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (linkedReference && (data.items.length > 1
          || data.items.some((item) => item.application_reference !== linkedReference))) {
          throw new Error("The API did not return the linked application. No other application was opened.");
        }
        setResult({ kind: "ready", data });
        if (linkedToOpen.current && linkedToOpen.current === linkedReference) {
          linkedToOpen.current = "";
          if (data.items.length === 1) setSelectedApplication(data.items[0]);
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResult({ kind: "error", message: readFailure(failure) });
      });
    return () => controller.abort();
  }, [linkedReference, query, refreshKey, retry, token]);

  useEffect(() => {
    if (!selectedReference) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setDetail({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/applications/${encodeURIComponent(selectedReference)}`,
      token,
      controller.signal,
    ).then(parseApplicationDetail)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.reference !== selectedReference || data.tenantId !== selectedTenantId || data.organizationId !== selectedOrganizationId) {
          setDetail({ kind: "error", message: "The API returned a different application. No details or actions were opened." });
          return;
        }
        setDetail({ kind: "ready", data });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setDetail({ kind: "error", message: readFailure(failure) });
      });
    return () => controller.abort();
  }, [refreshKey, retry, selectedReference, selectedTenantId, selectedOrganizationId, token]);

  useEffect(() => {
    if (!selected?.organization_id) {
      setProvisioningResult(null);
      return;
    }
    const reference = selected.application_reference;
    const controller = new AbortController();
    setProvisioningResult({ kind: "loading" });
    adminRequest<unknown>(
      `/api/v1/auth/onboarding/admin/organizations/${encodeURIComponent(selected.organization_id)}/provisioning?reference=${encodeURIComponent(reference)}`,
      token,
      controller.signal,
    ).then((value) => parseProvisioningDetail(value, reference))
      .then((data) => {
        if (!controller.signal.aborted) setProvisioningResult({ kind: "ready", data });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setProvisioningResult({ kind: "error", message: readFailure(failure) });
        }
      });
    return () => controller.abort();
  }, [refreshKey, retry, selected?.application_reference, selected?.organization_id, token]);

  useEffect(() => {
    setDecision("");
    setReason("");
    setReopenReason("");
    setEvidenceRequired([]);
    setError("");
  }, [selectedReference]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus(draftStatus);
    setMethod(draftMethod);
    setOffset(0);
    setRetry((value) => value + 1);
  };

  const viewApplication = (item: Application, trigger: HTMLButtonElement) => {
    applicationTrigger.current = trigger;
    setDetail(null);
    setProvisioningResult(null);
    setSelectedApplication(item);
  };

  const closeApplication = () => {
    const trigger = applicationTrigger.current;
    applicationTrigger.current = null;
    const reference = selectedReference;
    setSelectedApplication(null);
    setDetail(null);
    setProvisioningResult(null);
    window.requestAnimationFrame(() =>
      (trigger?.isConnected ? trigger : document.getElementById(`application-view-${reference}`) ?? queueTitle.current)?.focus({ preventScroll: true }),
    );
  };

  const decisions = selected
    ? selected.status === "SUBMITTED"
      ? ["start_review", "approve", "reject", "request_information", "request_verification"]
      : ["UNDER_REVIEW", "ACTION_REQUIRED"].includes(selected.status)
        ? ["approve", "reject", "request_information", "request_verification"]
        : []
    : [];
  const canRetryProvisioning = selected?.status === "APPROVED"
    && provisioning?.status === "PROVISIONING_FAILED" && provisioning.job?.status === "failed";

  const submitDecision = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!selected || !detailReady || detail?.kind !== "ready" || !decisions.includes(decision) || !reason.trim() || busy) {
      setError("Choose a review decision and provide its customer-visible reason.");
      return;
    }
    if (decision === "request_verification" && evidenceRequired.length === 0) {
      setError("Select at least one evidence type for the applicant to provide.");
      return;
    }
    const informationRequests = decision === "request_information"
      ? [{
        section: informationSection,
        requested_information: reason.trim(),
        responsible_party: "applicant",
      }]
      : [];
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/applications/${encodeURIComponent(selected.application_reference)}/review`,
        token,
        {
          decision,
          reason: reason.trim(),
          information_requests: informationRequests,
          expected_application_status: detail.data.status,
          ...(detail.data.revision ? { expected_revision_number: detail.data.revision.number } : {}),
          ...(decision === "request_verification" ? { evidence_required: evidenceRequired } : {}),
        },
      );
      if (typeof response.status !== "string") {
        throw new Error("The review response did not contain an application status.");
      }
      notifySuccess(`Application review saved. Status: ${formatStatus(response.status)}.`);
      setDecision("");
      setReason("");
      setRetry((value) => value + 1);
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const retryProvisioning = async () => {
    if (!selected || !canRetryProvisioning || busy) return;
    setError("");
    if (!window.confirm(`Retry workspace provisioning for ${selected.organization_name}?`)) return;
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/organizations/${encodeURIComponent(selected.organization_id)}/provisioning/retry?reference=${encodeURIComponent(selected.application_reference)}`,
        token,
        {},
      );
      if (typeof response.provisioning_status !== "string") {
        throw new Error("The provisioning response did not contain a current status.");
      }
      notifySuccess(`Provisioning retry recorded. Status: ${formatStatus(response.provisioning_status)}.`);
      setRetry((value) => value + 1);
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const retryActivationEmail = async () => {
    if (!selected || selected.status !== "ACTIVE" || !provisioning?.email.retryable || busy) return;
    setError("");
    if (!window.confirm(`Queue or retry the activation email for ${selected.organization_name}?`)) return;
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/organizations/${encodeURIComponent(selected.organization_id)}/activation-email/retry?reference=${encodeURIComponent(selected.application_reference)}`,
        token,
        {},
      );
      if (typeof response.status !== "string") {
        throw new Error("The activation-email response did not contain a current status.");
      }
      notifySuccess(`Activation email retry recorded. Status: ${formatStatus(response.status)}.`);
      setRetry((value) => value + 1);
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const reopenApplication = async () => {
    if (!selected || !detailReady || selected.status !== "WITHDRAWN" || !reopenReason.trim() || busy) return;
    if (!window.confirm(
      "Reopen this application for review? Its unused restart draft will be closed, and this action will be recorded with your reason.",
    )) return;
    setBusy(true);
    try {
      const response = await adminMutation<Record<string, unknown>>(
        `/api/v1/auth/onboarding/admin/applications/${encodeURIComponent(selected.application_reference)}/reopen`,
        token,
        { reason: reopenReason.trim() },
      );
      if (response.status !== "UNDER_REVIEW") {
        throw new Error("The reopen response did not confirm the review status.");
      }
      notifySuccess("Application reopened for review. The action and reason were audited.");
      setReopenReason("");
      setRetry((value) => value + 1);
    } catch (failure) {
      notifyError(readFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="access-request-queue application-queue">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Onboarding management</p>
          <h1>{title}</h1>
          <p>Review submitted applications, request corrections, and check workspace activation.</p>
        </div>
        <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={() => setRetry((value) => value + 1)}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </header>
      <WorkspaceTabs current="applications" onNavigate={onNavigate} />
      <section className="access-request-queue__card" aria-labelledby="application-queue-title">
        <div className="access-request-queue__card-heading">
          <div><h2 id="application-queue-title" tabIndex={-1} ref={queueTitle}>Application queue</h2><p>Open an application to see its submitted revision, review decisions, and provisioning.</p></div>
          {result.kind === "ready" && <span className="access-request-queue__count" role="status">{total.toLocaleString("en-KE")} {total === 1 ? "application" : "applications"}</span>}
        </div>
        {linkedReference && <p className="access-request-queue__state onboarding-help">
          Reviewing linked application <strong>{linkedReference}</strong>.{" "}
          <button type="button" className="button button--secondary" onClick={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete("reference");
            window.history.replaceState(window.history.state, "", url);
            setLinkedReference("");
            linkedToOpen.current = "";
            closeApplication();
            setOffset(0);
          }}>Show all applications</button>
        </p>}
        <form className="access-request-queue__filters" onSubmit={applyFilters}>
          <div className="access-request-queue__quick-filters access-request-queue__quick-filters--compact">
          <label className="filter-field">
            <span>Application status</span>
            <select value={draftStatus} onChange={(event) => setDraftStatus(event.target.value)}>
              <option value="">{statusGroup ? "All approved statuses" : "All statuses"}</option>
              {(statusGroup ? ["APPROVED", "PROVISIONING", "PROVISIONING_FAILED", "ACTIVE"] : ["SUBMITTED", "UNDER_REVIEW", "ACTION_REQUIRED", "APPROVED", "PROVISIONING", "PROVISIONING_FAILED", "ACTIVE", "REJECTED", "EXPIRED", "WITHDRAWN"]).map((value) => <option value={value} key={value}>{formatStatus(value)}</option>)}
            </select>
          </label>
          <label className="filter-field">
            <span>Onboarding method</span>
            <select value={draftMethod} onChange={(event) => setDraftMethod(event.target.value)}>
              <option value="">All methods</option><option value="SELF_SERVICE">Self-service</option><option value="ASSISTED">Assisted</option>
            </select>
          </label>
          <button type="submit" className="button button--primary filter-submit"><Search size={15} aria-hidden="true" /> Apply filters</button>
          </div>
        </form>
        {result.kind === "error" && (
          <div className="access-request-queue__state">
            <p className="inline-error" role="alert">{result.message}</p>
            <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button>
          </div>
        )}
        {result.kind === "loading" && <p className="access-request-queue__state" role="status">Loading applications…</p>}
        {result.kind === "ready" && items.length === 0 && <p className="access-request-queue__state">{linkedReference ? "The linked application is not available for formal review." : "No submitted applications match these filters."}</p>}
        {items.length > 0 && (
          <>
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Onboarding method</span><span>Status</span><span>Submitted</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Organization applications">
              {items.map((item) => (
                <li className="access-request-queue__row" key={item.application_reference}>
                  <div className="access-request-queue__organization"><strong>{item.organization_name}</strong><span>{item.application_reference}</span></div>
                  <div className="access-request-queue__person"><strong>{formatStatus(item.method)}</strong></div>
                  <div className="access-request-queue__status"><StatusBadge value={item.status} /><small>{formatStatus(item.provisioning_status)}</small></div>
                  <time dateTime={item.submitted_at ?? item.created_at}>{formatTimestamp(item.submitted_at ?? item.created_at)}</time>
                  <button type="button" id={`application-view-${item.application_reference}`}
                    className="button button--secondary access-request-queue__view" aria-haspopup="dialog"
                    aria-label={`View ${item.organization_name}, application ${item.application_reference}`}
                    onClick={(event) => viewApplication(item, event.currentTarget)}>
                    <Eye size={16} aria-hidden="true" /> View
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {result.kind === "ready" && total > 0 && (
          <div className="access-request-queue__pagination table-footer">
            <span>{items.length ? `${offset + 1}–${offset + items.length} of ${total}` : `0 shown of ${total}`}</span>
            <div className="pagination">
              <button type="button" aria-label="Previous application page" disabled={offset <= 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next application page" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)}><ChevronRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>
      {selectedApplication && (
        <AccessRequestDialog key={selectedReference} title={selectedApplication.organization_name} eyebrow="Organization application"
          metadata={`${selectedReference} · Tenant ${selectedApplication.tenant_id}`} closeLabel="Close application details" onClose={closeApplication}>
          {!selected ? (
            <p className="access-request-dialog__state" role="status">{result.kind === "loading" ? "Refreshing the application…" : "This application is no longer in the current queue."}</p>
          ) : (
            <section className="onboarding-detail access-request-detail" aria-label="Selected application">
              <div className="access-request-detail__context"><span>{formatStatus(selected.method)}</span><StatusBadge value={selected.status} /></div>
              <nav className="access-request-detail__tabs access-request-detail__jump" aria-label="Application detail sections">
                {[
                  ["application-profile", "Submitted profile"],
                  ["application-review", "Review decision"],
                  ["application-provisioning", "Provisioning & email"],
                ].map(([id, label]) => (
                  <button key={id} type="button" onClick={(event) => {
                    event.currentTarget.closest("dialog")?.querySelector(`#${id}`)?.scrollIntoView({ block: "start" });
                  }}>{label}</button>
                ))}
              </nav>
              <div className="access-request-detail__tab-panel">
                  <dl className="onboarding-contact-grid">
                    <div><dt>Organization ID</dt><dd>{selected.organization_id}</dd></div>
                    <div><dt>Submitted</dt><dd>{formatTimestamp(selected.submitted_at)}</dd></div>
                    <div><dt>Provisioning</dt><dd><StatusBadge value={selected.provisioning_status} /></dd></div>
                    <div><dt>Information requests</dt><dd>{selected.information_requests.length}</dd></div>
                  </dl>
                  {selected.status === "WITHDRAWN" && (
                    <section className="onboarding-withdrawal" aria-labelledby="withdrawal-details-title">
                      <h3 id="withdrawal-details-title">Application withdrawn</h3>
                      <p>Review and provisioning are stopped. The original submission and documents remain preserved.</p>
                      <dl className="onboarding-contact-grid">
                        <div><dt>Previous status</dt><dd>{detail?.kind === "ready" && detail.data.withdrawal?.previous_status
                          ? formatStatus(detail.data.withdrawal.previous_status)
                          : "Unavailable"}</dd></div>
                        <div><dt>Withdrawn</dt><dd>{detail?.kind === "ready" && detail.data.withdrawal
                          ? formatTimestamp(detail.data.withdrawal.withdrawn_at)
                          : "Unavailable"}</dd></div>
                        <div><dt>Initiated by</dt><dd>{detail?.kind === "ready" && detail.data.withdrawal?.actor_user_id
                          ? detail.data.withdrawal.actor_user_id
                          : "Unavailable"}</dd></div>
                        <div><dt>Applicant reason</dt><dd>{detail?.kind === "ready"
                          ? detail.data.withdrawal?.reason || "No reason provided"
                          : "Loading…"}</dd></div>
                      </dl>
                      <h4>Application history</h4>
                      {detail?.kind === "ready"
                        ? <ol className="onboarding-withdrawal__history">
                          {detail.data.history.map((event, index) => (
                            <li key={`${event.event_type}-${event.created_at}-${index}`}>
                              <strong>{formatStatus(event.event_type)}</strong>
                              <span>{formatTimestamp(event.created_at)}</span>
                              {event.from_status && event.to_status
                                && <span>{formatStatus(event.from_status)} → {formatStatus(event.to_status)}</span>}
                              {typeof event.details.reason === "string" && <p>{event.details.reason}</p>}
                            </li>
                          ))}
                        </ol>
                        : <p className="onboarding-help">Loading application history…</p>}
                      <label className="onboarding-reopen-reason">
                        <span>Reason for authorized reopening (required)</span>
                        <textarea
                          value={reopenReason}
                          maxLength={1000}
                          rows={3}
                          onChange={(event) => setReopenReason(event.target.value)}
                        />
                      </label>
                      <p className="onboarding-help">
                        Reopening returns the original application to review and closes its unused restart draft. This action is recorded in the audit history.
                      </p>
                      <button
                        type="button"
                        className="button button--secondary"
                        disabled={busy || !reopenReason.trim() || !detailReady}
                        onClick={() => void reopenApplication()}
                      >
                        Reopen for review
                      </button>
                    </section>
                  )}
                  <section id="application-profile" className="onboarding-subsection">
                    <h3>Submitted business profile</h3>
                    {detail?.kind === "loading" && <p className="empty-inline">Loading submitted application details…</p>}
                    {detail?.kind === "error" && (
                      <div className="onboarding-list-error">
                        <p className="inline-error" role="alert">{detail.message}</p>
                        <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Retry details</button>
                      </div>
                    )}
                    {detail?.kind === "ready" && !detailReady && (
                      <p className="inline-error" role="alert">The current application details do not match this queue record. Refresh before reviewing.</p>
                    )}
                    {detailReady && detail?.kind === "ready" && !detail.data.revision && (
                      <p className="empty-inline">No submitted application revision is available yet.</p>
                    )}
                    {detailReady && detail?.kind === "ready" && detail.data.revision && (
                      <>
                        <p className="onboarding-help">
                          Revision {detail.data.revision.number} · {formatStatus(detail.data.revision.status)} · Submitted {formatTimestamp(detail.data.revision.submitted_at)}
                        </p>
                        {Object.entries(detail.data.revision.profile).length > 0 ? (
                          <dl className="onboarding-contact-grid">
                            {Object.entries(detail.data.revision.profile).map(([key, value]) => (
                              <div key={key}>
                                <dt>{formatStatus(key)}</dt>
                                <dd>{formatReviewValue(value)}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : <p className="empty-inline">This revision contains no reviewable business profile fields.</p>}
                        {detail.data.revision.documents.length > 0 && (
                          <div>
                            <h4>Submitted evidence</h4>
                            <ul>
                              {detail.data.revision.documents.map((document, index) => (
                                <li key={typeof document.id === "string" ? document.id : index}>
                                  {formatStatus(String(document.document_type ?? "document"))}
                                  {typeof document.file_name === "string" ? ` · ${document.file_name}` : ""}
                                  {typeof document.verification_status === "string" ? ` · ${formatStatus(document.verification_status)}` : ""}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {Object.keys(detail.data.revision.agreement_versions).length > 0 && (
                          <p className="onboarding-help">
                            Accepted agreements: {Object.entries(detail.data.revision.agreement_versions)
                              .map(([agreement, version]) => `${formatStatus(agreement)} v${version}`)
                              .join(", ")}
                          </p>
                        )}
                      </>
                    )}
                  </section>
                  <div id="application-review" className="access-request-detail__tab-panel">
                  {selected.method === "ASSISTED" && (
                    <p className="onboarding-warning onboarding-warning--plain">
                      <AlertTriangle size={17} aria-hidden="true" />
                      Assisted applications enforce separation of duties: the reviewer cannot be the case preparer or assignee.
                    </p>
                  )}
                  {decisions.length === 0 && <p className="onboarding-help">No review decisions are available at this status.</p>}
                  {decisions.length > 0 && !detailReady && <p className="onboarding-help" role="status">
                    Review decisions unlock after the current submitted details are confirmed.
                  </p>}
                  {decisions.length > 0 && detailReady && (
                    <section className="onboarding-subsection">
                      <h3>Review decision</h3>
                      <form className="onboarding-action-form" onSubmit={(event) => void submitDecision(event)}>
                        <label>
                          <span>Decision</span>
                          <select aria-label="Decision" value={decision} onChange={(event) => setDecision(event.target.value)}>
                            <option value="">Choose a decision</option>
                            {decisions.map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}
                          </select>
                        </label>
                        {decision === "request_information" && (
                          <label>
                            <span>Application section</span>
                            <select value={informationSection} onChange={(event) => setInformationSection(event.target.value)}>
                              {informationSections.map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}
                            </select>
                          </label>
                        )}
                        <label>
                          <span>Reason shown to the applicant (required)</span>
                          <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} />
                        </label>
                        {decision === "request_information" && <p className="onboarding-help">This message becomes the applicant's information request. They can respond in the tenant app and resubmit.</p>}
                        {decision === "request_verification" && (
                          <fieldset className="onboarding-evidence-requirements">
                            <legend>Evidence the applicant must provide</legend>
                            {verificationDocumentTypes.map((type) => (
                              <label key={type}>
                                <input
                                  type="checkbox"
                                  checked={evidenceRequired.includes(type)}
                                  onChange={(event) => setEvidenceRequired((current) => (
                                    event.target.checked
                                      ? [...current, type]
                                      : current.filter((value) => value !== type)
                                  ))}
                                />
                                <span>{formatStatus(type)}</span>
                              </label>
                            ))}
                          </fieldset>
                        )}
                        {decision === "request_verification" && <p className="onboarding-help">The applicant can submit this request after uploading every selected evidence type. Review those files in Evidence review.</p>}
                        <button
                          type="submit"
                          className={`button ${decision === "reject" ? "button--danger" : "button--primary"}`}
                          disabled={busy || !decision || !reason.trim() || (decision === "request_verification" && evidenceRequired.length === 0)}
                        >
                          <FileCheck2 size={15} aria-hidden="true" /> Save review decision
                        </button>
                      </form>
                    </section>
                  )}
                  </div>
                  <div id="application-provisioning" className="access-request-detail__tab-panel">
                  {canRetryProvisioning && (
                    <section className="onboarding-subsection">
                      <h3>Provisioning recovery</h3>
                      <p className="onboarding-help">Retry follows the API's activation checks. A failed retry remains visible and does not grant dashboard access.</p>
                      <button type="button" className="button button--secondary" disabled={busy} onClick={() => void retryProvisioning()}>
                        <RefreshCw size={15} aria-hidden="true" /> Retry provisioning
                      </button>
                    </section>
                  )}
                  <section className="onboarding-subsection" aria-labelledby="provisioning-outcome-title">
                    <h3 id="provisioning-outcome-title">Provisioning outcome</h3>
                    {provisioningResult?.kind === "loading" && <p className="onboarding-help" role="status">Loading provisioning status…</p>}
                    {provisioningResult?.kind === "error" && (
                      <div className="onboarding-list-error">
                        <p className="inline-error" role="alert">{provisioningResult.message}</p>
                        <button type="button" className="button button--secondary" onClick={() => setRetry((value) => value + 1)}>Retry provisioning status</button>
                      </div>
                    )}
                    {provisioning && !provisioning.job && <p className="empty-inline">No provisioning job is recorded for this application.</p>}
                    {provisioning?.job && (
                      <>
                        <dl className="onboarding-contact-grid">
                          <div><dt>Job</dt><dd><StatusBadge value={provisioning.job.status} /></dd></div>
                          <div><dt>Cycle and attempts</dt><dd>{provisioning.job.cycle} · {provisioning.job.attemptCount}</dd></div>
                          {provisioning.job.completedAt && <div><dt>Completed</dt><dd>{formatTimestamp(provisioning.job.completedAt)}</dd></div>}
                          {provisioning.job.failureCode && <div><dt>Last error</dt><dd>{formatStatus(provisioning.job.failureCode)}</dd></div>}
                        </dl>
                        {provisioning.steps.length > 0 && <ul aria-label="Provisioning steps">
                          {provisioning.steps.map((step, index) => <li key={`${step.attempt}:${step.order}:${step.key}:${index}`}>
                            Attempt {step.attempt} · {formatStatus(step.key)} · <StatusBadge value={step.status} />
                            {step.failureCode ? ` · ${formatStatus(step.failureCode)}` : ""}
                          </li>)}
                        </ul>}
                      </>
                    )}
                  </section>
                  <section className="onboarding-subsection" aria-labelledby="activation-email-title">
                    <h3 id="activation-email-title">Activation email</h3>
                    {provisioning && (
                      <>
                        <dl className="onboarding-contact-grid">
                          <div><dt>Notification</dt><dd><StatusBadge value={provisioning.email.status} /></dd></div>
                          <div><dt>Outbox</dt><dd>{provisioning.email.outbox_status ? <StatusBadge value={provisioning.email.outbox_status} /> : "—"}</dd></div>
                          <div><dt>Attempts</dt><dd>{provisioning.email.max_attempts > 0 ? `${provisioning.email.attempt_count} of ${provisioning.email.max_attempts}` : "—"}</dd></div>
                        </dl>
                        {provisioning.email.status === "accepted" && (
                          <p className="onboarding-help">The provider accepted the email; this does not confirm delivery to the recipient.</p>
                        )}
                        {provisioning.email.failure_code && (
                          <p className="onboarding-warning onboarding-warning--plain">Delivery needs attention ({formatStatus(provisioning.email.failure_code)}). Raw provider details are not shown.</p>
                        )}
                        {provisioning.email.reason === "owner_email_not_verified" && (
                          <p className="onboarding-warning onboarding-warning--plain">The owner must verify their email before workspace activation can complete. Retry provisioning after verification.</p>
                        )}
                        {provisioning.email.reason === "owner_email_missing" && (
                          <p className="onboarding-warning onboarding-warning--plain">The owner account has no email address. Resolve the account record before retrying provisioning.</p>
                        )}
                        {provisioning.email.retryable && (
                          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void retryActivationEmail()}>
                            <RefreshCw size={15} aria-hidden="true" /> Queue or retry activation email
                          </button>
                        )}
                      </>
                    )}
                  </section>
                  {selected.status === "ACTIVE" && (
                    <p className="onboarding-success"><CheckCircle2 size={16} aria-hidden="true" /> Application is active. The tenant app remains the authority for dashboard access.</p>
                  )}
                  </div>

                {error && <p className="inline-error onboarding-feedback" role="alert">{error}</p>}
              </div>
            </section>
          )}
        </AccessRequestDialog>
      )}
    </div>
  );
}
