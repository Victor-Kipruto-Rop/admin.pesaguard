import {
  Activity,
  Bell,
  BriefcaseBusiness,
  Building2,
  Cable,
  CalendarClock,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Code2,
  Command,
  CreditCard,
  Database,
  Eye,
  FileCheck2,
  FileSearch,
  FileText,
  GitCompareArrows,
  HeartPulse,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Layers3,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  TriangleAlert,
  UsersRound,
  WalletCards,
  Webhook,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  AdminApiError,
  DEVELOPMENT_PREVIEW_ACCESS_TOKEN,
  DEVELOPMENT_PREVIEW_ENABLED,
  adminRequest,
  emailTemplatePreviewPath,
  endAdminSession,
  restoreAdminSession,
} from "./api";
import { formatMoney, formatStatus, formatTimestamp } from "./format";
import { parseOptionalAmounts } from "./moneyContract";
const TransactionManagement = lazy(() => import("./TransactionManagement"));
const PerformancePage = lazy(() => import("./PerformancePage"));
const MpesaManagement = lazy(() => import("./MpesaManagement"));
import { RolesPage, UserManagement } from "./UserManagement";
import OrganizationActions from "./OrganizationActions";
import AccessRequestDialog from "./AccessRequestDialog";
import { assertOrganizationDirectory, parseOrganizationDetail } from "./organizationContract";
import { AdminSignInScreen, isAdminRecoveryLocation } from "./AdminSignInForm";
import { parseControlCentreIdentity } from "./identityRole";
import {
  ACCESS_REQUESTS_PATH,
  AccessRequestsOverviewPage,
  AssistedRequestsPage,
  OnboardingApplicationsPage,
  OnboardingInvitationsPage,
} from "./OnboardingOperations";
import { OnboardingReviewsPage } from "./OnboardingReviews";
import OverviewDashboard from "./OverviewDashboard";
import { EmailStudio } from "./EmailStudio";
import { EmailTemplatePreviewCenter } from "./EmailTemplatePreviewCenter";
import { PublicContactInbox } from "./PublicContactInbox";
import { NotificationOutcomes } from "./NotificationOutcomes";
import {
  createAdminDevelopmentPreviewActivity,
  createAdminDevelopmentPreviewOrganization,
  createAdminDevelopmentPreviewOverview,
  createAdminDevelopmentPreviewPage,
  searchAdminDevelopmentPreview,
} from "./developmentPreview";
import { useToast } from "./ToastNotifications";
import type {
  AdminIdentity,
  AdminPage,
  Overview,
  PageResult,
  SearchGroup,
  ServiceHealth,
} from "./types";

type AdminSession = {
  accessToken: string;
  sessionId: string;
  identity: AdminIdentity;
};

const DEV_PREVIEW_SESSION: AdminSession = {
  accessToken: DEVELOPMENT_PREVIEW_ACCESS_TOKEN,
  sessionId: "local-dev-preview",
  identity: {
    id: "local-dev-preview",
    username: "Developer preview",
    role: "development-preview",
  },
};

type PageState<T> =
  | { kind: "loading" }
  | { kind: "ready"; data: T }
  | { kind: "error"; message: string; status: number };

type HealthPage = "services" | "database-health" | "api-health" | "broker-connectivity";

function isHealthPage(page: string): page is HealthPage {
  return page === "services" || page === "database-health" || page === "api-health" || page === "broker-connectivity";
}

type NavItem = {
  label: string;
  page?: AdminPage;
  href?: string;
};

type NavSection = {
  title: string;
  icon: LucideIcon;
  items: NavItem[];
};

const navigation: NavSection[] = [
  {
    title: "Dashboard",
    icon: LayoutDashboard,
    items: [
      { page: "overview", label: "Platform Overview" },
      { page: "performance", label: "Performance Metrics" },
    ],
  },
  {
    title: "Onboarding Management",
    icon: Workflow,
    items: [
      { page: "onboarding-overview", label: "Overview" },
      { page: "assisted-requests", label: "Access Requests" },
      { page: "onboarding-invitations", label: "Invitations" },
      { page: "onboarding", label: "Organization Applications" },
      { page: "assisted-onboarding", label: "Assisted Onboarding" },
      { page: "onboarding-evidence", label: "Evidence Review" },
    ],
  },
  {
    title: "Tenants",
    icon: Building2,
    items: [
      { page: "organizations", label: "All Tenants" },
      { page: "active-tenants", label: "Active Tenants" },
      { page: "pending-tenants", label: "Pending Tenants" },
      { page: "suspended-tenants", label: "Suspended Tenants" },
    ],
  },
  {
    title: "User Management",
    icon: UsersRound,
    items: [
      { page: "users", label: "All Users" },
      { page: "administrators", label: "Administrators" },
      { page: "roles", label: "Roles & Permissions" },
    ],
  },
  {
    title: "Business Verification",
    icon: FileCheck2,
    items: [
      { page: "approved-businesses", label: "Approved Businesses" },
      { page: "rejected-applications", label: "Rejected Applications" },
      { page: "verification-history", label: "Verification History" },
    ],
  },
  {
    title: "M-Pesa Integrations",
    icon: Cable,
    items: [
      { page: "mpesa-connections", label: "Daraja Connections" },
      { page: "mpesa-credentials", label: "API Credentials" },
      { page: "mpesa-health", label: "Integration Health" },
      { page: "mpesa-callbacks", label: "Callback Configuration" },
    ],
  },
  {
    title: "Transactions",
    icon: Activity,
    items: [
      { page: "transactions", label: "All Transactions" },
      { page: "transactions-c2b", label: "C2B Transactions" },
      { page: "transactions-b2c", label: "B2C Transactions" },
      { page: "transactions-b2b", label: "B2B Transactions" },
      { page: "transactions-stk", label: "STK Push" },
      { page: "transactions-failed", label: "Failed Transactions" },
      { page: "transactions-reversals", label: "Reversals" },
    ],
  },
  {
    title: "Fraud & Risk",
    icon: ShieldAlert,
    items: [
      { page: "risk", label: "Fraud Monitoring" },
      { label: "Suspicious Transactions" },
      { label: "Risk Rules" },
      { label: "Blocklists" },
      { label: "Investigation Cases" },
    ],
  },
  {
    title: "Reconciliation",
    icon: GitCompareArrows,
    items: [
      { page: "reconciliation", label: "Reconciliation Overview" },
      { label: "Unmatched Transactions" },
      { page: "exceptions", label: "Discrepancies" },
      { label: "Reconciliation Reports" },
    ],
  },
  {
    title: "Analytics",
    icon: ChartNoAxesCombined,
    items: [
      { label: "Platform Analytics" },
      { label: "Transaction Analytics" },
      { label: "Tenant Analytics" },
      { label: "Revenue Analytics" },
    ],
  },
  {
    title: "Reports",
    icon: FileText,
    items: [
      { label: "Financial Reports" },
      { label: "Transaction Reports" },
      { label: "Fraud Reports" },
      { label: "Tenant Reports" },
    ],
  },
  {
    title: "Alerts & Notifications",
    icon: Bell,
    items: [
      { label: "Security Alerts" },
      { label: "Transaction Alerts" },
      { label: "System Notifications" },
    ],
  },
  {
    title: "Communications",
    icon: Inbox,
    items: [
      { page: "contact-inbox", label: "Public Contact Inbox" },
      { page: "email-studio", label: "Email Studio" },
      { page: "email-template-previews", label: "Email Template Previews" },
      { page: "notification-outcomes", label: "Notification Outcomes" },
    ],
  },
  {
    title: "Audit Logs",
    icon: ScrollText,
    items: [
      { label: "User Activities" },
      { label: "Admin Activities" },
      { label: "Security Events" },
      { label: "API Activity" },
      { page: "activity", label: "All Activity (current audit view)" },
    ],
  },
  {
    title: "System Health",
    icon: HeartPulse,
    items: [
      { page: "services", label: "Service Status" },
      { page: "database-health", label: "Database Health" },
      { page: "broker-connectivity", label: "Broker Connectivity" },
      { page: "api-health", label: "API Health" },
      { label: "Queue Monitoring" },
      { label: "Worker Health" },
    ],
  },
  {
    title: "Background Jobs",
    icon: CalendarClock,
    items: [
      { label: "Job Monitoring" },
      { label: "Failed Jobs" },
      { label: "Retry Queue" },
      { label: "Scheduled Tasks" },
      { page: "ingestion", label: "Import Jobs (current view)" },
    ],
  },
  {
    title: "Webhooks",
    icon: Webhook,
    items: [
      { label: "Callback Events" },
      { label: "Delivery Attempts" },
      { label: "Failed Deliveries" },
      { label: "Webhook Logs" },
    ],
  },
  {
    title: "API Management",
    icon: Code2,
    items: [
      { label: "API Keys" },
      { label: "API Usage" },
      { label: "Rate Limits" },
      { label: "API Logs" },
    ],
  },
  {
    title: "Billing & Subscriptions",
    icon: CreditCard,
    items: [
      { label: "Subscription Plans" },
      { label: "Tenant Subscriptions" },
      { label: "Invoices" },
      { label: "Payment History" },
    ],
  },
  {
    title: "Revenue Management",
    icon: WalletCards,
    items: [
      { label: "Platform Revenue" },
      { label: "Transaction Fees" },
      { label: "Revenue Analytics" },
    ],
  },
  {
    title: "Usage Management",
    icon: BriefcaseBusiness,
    items: [
      { label: "API Consumption" },
      { label: "Transaction Limits" },
      { label: "Storage Usage" },
    ],
  },
  {
    title: "Pricing & Plans",
    icon: SlidersHorizontal,
    items: [
      { label: "Create Plans" },
      { label: "Edit Plans" },
      { label: "Feature Limits" },
      { label: "Pricing Rules" },
    ],
  },
  {
    title: "Platform Settings",
    icon: SlidersHorizontal,
    items: [
      { label: "General Settings" },
      { label: "Branding" },
      { label: "Localization" },
      { label: "Timezone" },
    ],
  },
  {
    title: "Security Settings",
    icon: KeyRound,
    items: [
      { label: "Authentication" },
      { label: "MFA Policies" },
      { label: "Session Management" },
      { label: "IP Restrictions" },
    ],
  },
  {
    title: "Notification Settings",
    icon: Mail,
    items: [
      { label: "Email Configuration" },
      { label: "SMS Configuration" },
      { label: "Alert Templates" },
    ],
  },
  {
    title: "Infrastructure Settings",
    icon: Database,
    items: [
      { label: "Database Configuration" },
      { label: "Queue Configuration" },
      { label: "Storage Configuration" },
    ],
  },
  {
    title: "Feature Management",
    icon: Workflow,
    items: [
      { label: "Feature Flags" },
      { label: "Module Access" },
      { label: "Beta Features" },
    ],
  },
  {
    title: "Maintenance",
    icon: Layers3,
    items: [
      { label: "Maintenance Mode" },
      { label: "System Backups" },
      { label: "Data Retention" },
    ],
  },
  {
    title: "Support Center",
    icon: LifeBuoy,
    items: [
      { label: "Support Tickets" },
      { label: "Open Tickets" },
      { label: "Resolved Tickets" },
    ],
  },
  {
    title: "Announcements",
    icon: Mail,
    items: [
      { label: "Platform Announcements" },
      { label: "Maintenance Notices" },
    ],
  },
  {
    title: "Documentation",
    icon: FileSearch,
    items: [
      { label: "API Documentation", href: "https://docs.pesaguard.co.ke" },
      { label: "Integration Guides" },
    ],
  },
  {
    title: "Super Admin Profile",
    icon: UsersRound,
    items: [
      { label: "My Profile" },
      { label: "Change Password" },
      { label: "MFA" },
      { label: "Active Sessions" },
    ],
  },
];

const pagePaths: Record<AdminPage, string> = {
  overview: "/",
  performance: "/performance",
  "mpesa-connections": "/integrations/mpesa/connections",
  "mpesa-credentials": "/integrations/mpesa/credentials",
  "mpesa-health": "/integrations/mpesa/health",
  "mpesa-callbacks": "/integrations/mpesa/callbacks",

  activity: "/activity",
  organizations: "/organizations",
  "active-tenants": "/tenants/active",
  "pending-tenants": "/tenants/pending",
  "suspended-tenants": "/tenants/suspended",
  "approved-businesses": "/verification/approved",
  "rejected-applications": "/verification/rejected",
  "verification-history": "/verification/history",
  users: "/users",
  administrators: "/users/administrators",
  roles: "/users/roles",
  "onboarding-overview": "/onboarding/overview",
  "onboarding-invitations": "/onboarding/invitations",
  onboarding: "/onboarding",
  "onboarding-evidence": "/onboarding/evidence",
  "assisted-requests": ACCESS_REQUESTS_PATH,
  "assisted-onboarding": "/onboarding/assisted",
  "contact-inbox": "/contact-inbox",
  transactions: "/transactions",
  "transactions-c2b": "/transactions/c2b",
  "transactions-b2c": "/transactions/b2c",
  "transactions-b2b": "/transactions/b2b",
  "transactions-stk": "/transactions/stk",
  "transactions-failed": "/transactions/failed",
  "transactions-reversals": "/transactions/reversals",

  reconciliation: "/reconciliation",
  exceptions: "/exceptions",
  risk: "/risk",
  ingestion: "/ingestion",
  services: "/services",
  "database-health": "/services/database",
  "api-health": "/services/api",
  "broker-connectivity": "/services/brokers",
  "email-studio": "/email-studio",
  "email-template-previews": "/communications/email-templates",
  "notification-outcomes": "/notification-outcomes",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parsePageResult(value: unknown): PageResult<Record<string, unknown>> {
  if (
    !isRecord(value)
    || !Array.isArray(value.items)
    || typeof value.total !== "number"
    || typeof value.limit !== "number"
    || typeof value.offset !== "number"
    || !value.items.every(isRecord)
  ) {
    throw new Error("The API returned an invalid paginated response.");
  }
  return {
    items: value.items.filter(isRecord),
    total: value.total,
    limit: value.limit,
    offset: value.offset,
  };
}

function parseOptionalCount(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`The API returned an invalid ${field} count.`);
  }
  return value;
}

function parseOptionalCountMap(value: unknown, field: string): Record<string, number> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`The API returned an invalid ${field} breakdown.`);
  const entries = Object.entries(value);
  if (!entries.every(([, count]) => typeof count === "number" && Number.isSafeInteger(count) && count >= 0)) {
    throw new Error(`The API returned an invalid ${field} breakdown.`);
  }
  return Object.fromEntries(entries) as Record<string, number>;
}

function parseOptionalTrend(value: unknown): Overview["transactions"]["trend"] {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("The API returned an invalid transaction trend.");
  return value.map((point) => {
    if (
      !isRecord(point)
      || typeof point.timestamp !== "string"
      || !Number.isFinite(Date.parse(point.timestamp))
    ) {
      throw new Error("The API returned an invalid transaction trend point.");
    }
    const successful = parseOptionalCount(point.successful, "successful transaction");
    const failed = parseOptionalCount(point.failed, "failed transaction");
    const pending = parseOptionalCount(point.pending, "pending transaction");
    if (successful === undefined || failed === undefined || pending === undefined) {
      throw new Error("The API returned an incomplete transaction trend point.");
    }
    return { timestamp: point.timestamp, successful, failed, pending };
  });
}

function parseOverview(value: unknown): Overview {
  if (!isRecord(value) || typeof value.as_of !== "string") {
    throw new Error("The API returned an invalid overview response.");
  }
  const sections = ["organizations", "transactions", "reconciliation", "exceptions", "risk", "ingestion"];
  if (!sections.every((key) => isRecord(value[key]))) {
    throw new Error("The API returned an incomplete overview response.");
  }
  const organizations = value.organizations as Record<string, unknown>;
  const transactions = value.transactions as Record<string, unknown>;
  const reconciliation = value.reconciliation as Record<string, unknown>;
  const exceptions = value.exceptions as Record<string, unknown>;
  const risk = value.risk as Record<string, unknown>;
  const ingestion = value.ingestion as Record<string, unknown>;
  const counts = [
    organizations.total, organizations.active, organizations.pending_onboarding,
    transactions.total, transactions.today, reconciliation.runs, exceptions.open,
    risk.high_or_critical_assessments, ingestion.failed_jobs,
  ];
  if (!counts.every((count) => typeof count === "number" && Number.isFinite(count) && count >= 0)) {
    throw new Error("The API returned invalid overview counts.");
  }
  return {
    as_of: value.as_of,
    ...(value.data_source === "development_preview_samples"
      ? { data_source: "development_preview_samples" as const }
      : {}),
    organizations: {
      total: organizations.total as number,
      active: organizations.active as number,
      pending_onboarding: organizations.pending_onboarding as number,
    },
    transactions: {
      total: transactions.total as number,
      today: transactions.today as number,
      ...(parseOptionalCount(transactions.recent_30_days, "recent 30-day transaction") !== undefined
        ? { recent_30_days: parseOptionalCount(transactions.recent_30_days, "recent 30-day transaction") }
        : {}),
      ...(parseOptionalCount(transactions.successful_total, "successful transaction") !== undefined
        ? { successful_total: parseOptionalCount(transactions.successful_total, "successful transaction") }
        : {}),
      ...(parseOptionalCount(transactions.failed_total, "failed transaction") !== undefined
        ? { failed_total: parseOptionalCount(transactions.failed_total, "failed transaction") }
        : {}),
      ...(transactions.amount_by_currency !== undefined
        ? { amount_by_currency: parseOptionalAmounts(transactions.amount_by_currency) }
        : {}),
      ...(transactions.trend !== undefined ? { trend: parseOptionalTrend(transactions.trend) } : {}),
      ...(transactions.payment_methods !== undefined
        ? { payment_methods: parseOptionalCountMap(transactions.payment_methods, "payment-method") }
        : {}),
    },
    reconciliation: { runs: reconciliation.runs as number },
    exceptions: { open: exceptions.open as number },
    risk: { high_or_critical_assessments: risk.high_or_critical_assessments as number },
    ingestion: { failed_jobs: ingestion.failed_jobs as number },
  };
}

function parseIdentity(value: unknown): AdminIdentity {
  return parseControlCentreIdentity(value);
}

function parseHealth(value: unknown): ServiceHealth {
  if (!isRecord(value) || typeof value.status !== "string") {
    throw new Error("The health API returned an invalid response.");
  }
  const checks = isRecord(value.checks) ? value.checks : {};
  const release = typeof value.release === "string" && /^[a-zA-Z0-9._-]{1,80}$/.test(value.release) ? value.release : undefined;
  return { ...checks, status: value.status, release };
}

function routeFromPath(path: string): {
  page: AdminPage | "organization-detail";
  organizationId?: string;
  emailTemplateKey?: string;
} {
  const emailTemplateBasePath = "/communications/email-templates";
  const emailTemplatePreviewPrefix = `${emailTemplateBasePath}/preview/`;
  if (path === emailTemplateBasePath) return { page: "email-template-previews" };
  if (path.startsWith(emailTemplatePreviewPrefix)) {
    const encodedKey = path.slice(emailTemplatePreviewPrefix.length);
    if (encodedKey && !encodedKey.includes("/")) {
      let emailTemplateKey = encodedKey;
      try {
        emailTemplateKey = decodeURIComponent(encodedKey);
      } catch (error) {
        if (!(error instanceof URIError)) throw error;
      }
      if (emailTemplateKey && !emailTemplateKey.includes("/")) {
        return { page: "email-template-previews", emailTemplateKey };
      }
    }
  }
  if (path.startsWith("/organizations/")) {
    const id = decodeURIComponent(path.slice("/organizations/".length));
    if (id && !id.includes("/")) return { page: "organization-detail", organizationId: id };
  }
  if (path === "/audit") return { page: "activity" };
  const entry = Object.entries(pagePaths).find(([, route]) => route === path);
  return { page: (entry?.[0] as AdminPage | undefined) ?? "overview" };
}

function statusTone(value: unknown): string {
  const status = typeof value === "string" ? value.toLowerCase() : "";
  if (["active", "ok", "healthy", "reconciled", "matched", "completed", "verified", "resolved"].includes(status)) return "good";
  if (["pending", "queued", "submitted", "under_review", "degraded", "warning", "medium", "needs_review"].includes(status)) return "warning";
  if (["failed", "unhealthy", "critical", "high", "rejected", "suspended", "escalated"].includes(status)) return "danger";
  return "neutral";
}

function friendlyError(error: unknown): { message: string; status: number } {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return { message: "Your PesaGuard session has expired. Sign in again to continue.", status: 401 };
    if (error.status === 403 && error.message.includes("mfa")) {
      return {
        message: "A verified multi-factor administrator session is required. Sign in with MFA or contact another Super Admin to enable it.",
        status: 403,
      };
    }
    if (error.status === 403) return { message: "Your account is not authorized to use the Super Admin Control Centre.", status: 403 };
    if (error.status === 0 || error.status >= 500) return { message: "The PesaGuard API is unavailable. No sample data is being shown.", status: error.status };
    return { message: error.message, status: error.status };
  }
  return {
    message: error instanceof Error ? error.message : "The request could not be completed.",
    status: 0,
  };
}

class PageErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidUpdate(previous: Readonly<{ resetKey: string }>): void {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <section className="state-card state-card--error" role="alert">
          <TriangleAlert size={20} aria-hidden="true" />
          <div>
            <h2>This workspace could not be displayed</h2>
            <p>Reload this page section to try again.</p>
            <button type="button" className="button button--secondary" onClick={() => this.setState({ failed: false })}>
              Try again
            </button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

function LoadingState({ label = "Loading platform data…" }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function StateMessage({
  title,
  message,
  onRetry,
  tone = "error",
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  tone?: "error" | "neutral";
}) {
  return (
    <section className={`state-card state-card--${tone}`} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <TriangleAlert size={20} aria-hidden="true" /> : <FileSearch size={20} aria-hidden="true" />}
      <div>
        <h2>{title}</h2>
        <p>{message}</p>
        {onRetry && (
          <button type="button" className="button button--secondary" onClick={onRetry}>
            <RefreshCw size={15} aria-hidden="true" /> Try again
          </button>
        )}
      </div>
    </section>
  );
}

function StatusBadge({ value }: { value: unknown }) {
  return <span className={`status-badge status-badge--${statusTone(value)}`}>{formatStatus(value)}</span>;
}

function useAdminSession() {
  const isDevelopmentPreview = DEVELOPMENT_PREVIEW_ENABLED;
  const [session, setSession] = useState<AdminSession | null>(() =>
    isDevelopmentPreview ? DEV_PREVIEW_SESSION : null
  );
  const [state, setState] = useState<"checking" | "signed-in" | "signed-out" | "forbidden" | "error">(
    isDevelopmentPreview ? "signed-in" : "checking"
  );
  const [errorMessage, setErrorMessage] = useState("");

  const restore = useCallback(async () => {
    if (isDevelopmentPreview) {
      setSession(DEV_PREVIEW_SESSION);
      setState("signed-in");
      setErrorMessage("");
      return;
    }
    setState("checking");
    setErrorMessage("");
    try {
      const restored = await restoreAdminSession();
      const rawIdentity = await adminRequest<unknown>("/api/v1/admin/session", restored.accessToken);
      const identity = parseIdentity(rawIdentity);
      setSession({ ...restored, identity });
      setState("signed-in");
    } catch (error) {
      setSession(null);
      const failure = friendlyError(error);
      if (failure.status === 401) {
        setState("signed-out");
      } else if (failure.status === 403) {
        setErrorMessage(failure.message);
        setState("forbidden");
      } else {
        setErrorMessage(failure.message);
        setState("error");
      }
    }
  }, [isDevelopmentPreview]);

  useEffect(() => {
    void restore();
  }, [restore]);

  const signOut = useCallback(async (): Promise<string | null> => {
    if (!session) return null;
    if (isDevelopmentPreview && session.accessToken === DEVELOPMENT_PREVIEW_ACCESS_TOKEN) {
      setSession(null);
      setState("signed-out");
      setErrorMessage("");
      return null;
    }
    try {
      await endAdminSession(session.accessToken, session.sessionId);
      setSession(null);
      setState("signed-out");
      setErrorMessage("");
      return null;
    } catch (error) {
      const message = friendlyError(error).message;
      setErrorMessage(message);
      return message;
    }
  }, [isDevelopmentPreview, session]);

  return { session, state, errorMessage, restore, signOut, isDevelopmentPreview };
}

function OverviewPage({
  overview,
  activity,
  services,
  onNavigate,
  onRetry,
}: {
  overview: PageState<Overview>;
  activity: PageState<PageResult<Record<string, unknown>>>;
  services: PageState<ServiceHealth>;
  onNavigate: (page: AdminPage) => void;
  onRetry: () => void;
}) {
  if (overview.kind === "loading") return <LoadingState />;
  if (overview.kind === "error") {
    return <StateMessage title="Platform overview is unavailable" message={overview.message} onRetry={onRetry} />;
  }

  return (
    <OverviewDashboard
      data={overview.data}
      activity={activity.kind === "ready" ? activity.data : null}
      activityLoading={activity.kind === "loading"}
      activityError={activity.kind === "error" ? activity.message : undefined}
      services={services.kind === "ready" ? services.data : null}
      onNavigate={onNavigate}
      onRefresh={onRetry}
    />
  );
}

function healthLabel(status: string): string {
  if (status === "ok" || status === "healthy") return "All checked dependencies operational";
  if (status === "degraded") return "Degraded performance";
  if (status === "failed" || status === "unhealthy") return "Service disruption";
  return "Status unknown";
}

function ServiceChecks({ health, compact = false }: { health: ServiceHealth; compact?: boolean }) {
  const items = Object.entries(health)
    .filter(([key, value]) => key !== "status" && isRecord(value) && typeof value.status === "string")
    .map(([name, value]) => ({ name, status: (value as { status: string }).status }));
  if (!items.length) {
    return <p className="empty-inline">The API did not report individual dependency states.</p>;
  }
  return (
    <div className={`service-checks${compact ? " service-checks--compact" : ""}`}>
      {items.map(({ name, status }) => (
        <div className="service-check" key={name}>
          <span className={`service-check__dot service-check__dot--${statusTone(status)}`} />
          <span>{formatStatus(name)}</span>
          <StatusBadge value={status} />
        </div>
      ))}
    </div>
  );
}

type ListPageKey = "organizations" | "transactions" | "reconciliation" | "exceptions" | "risk" | "ingestion" | "activity";

type Column = { key: string; label: string; kind?: "status" | "date" | "amount" };

const listPages: Partial<Record<ListPageKey, {
  title: string;
  description: string;
  endpoint: string;
  columns: Column[];
  searchLabel: string;
  statusLabel?: string;
}>> = {
  organizations: {
    title: "All organizations",
    description: "Cross-tenant organization register. Account state is read-only in this workspace.",
    endpoint: "/api/v1/admin/organizations",
    searchLabel: "Search organizations",
    statusLabel: "Organization status",
    columns: [
      { key: "name", label: "Organization" },
      { key: "tenant_id", label: "Tenant" },
      { key: "status", label: "Account status", kind: "status" },
      { key: "onboarding_method", label: "Onboarding" },
      { key: "created_at", label: "Registered", kind: "date" },
      { key: "actions", label: "" },
    ],
  },
  transactions: {
    title: "Global transactions",
    description: "Paginated cross-tenant payment register. Personal payment details and provider payloads are intentionally excluded.",
    endpoint: "/api/v1/admin/transactions",
    searchLabel: "Search transaction reference",
    statusLabel: "Processing status",
    columns: [
      { key: "reference", label: "Transaction reference" },
      { key: "tenant_id", label: "Tenant" },
      { key: "source", label: "Source" },
      { key: "amount", label: "Amount", kind: "amount" },
      { key: "transaction_date", label: "Transaction date" },
      { key: "status", label: "Status", kind: "status" },
    ],
  },
  reconciliation: {
    title: "Reconciliation monitor",
    description: "Persisted reconciliation match records. Run-level orchestration and safe retry APIs are not yet exposed globally.",
    endpoint: "/api/v1/admin/reconciliation",
    searchLabel: "Filter by tenant ID",
    statusLabel: "Match status",
    columns: [
      { key: "id", label: "Match record" },
      { key: "tenant_id", label: "Tenant" },
      { key: "transaction_id", label: "Transaction" },
      { key: "status", label: "Result", kind: "status" },
      { key: "match_score", label: "Match score" },
      { key: "created_at", label: "Recorded", kind: "date" },
    ],
  },
  exceptions: {
    title: "Exceptions & failures",
    description: "Global discrepancy records with status and severity. Administrative assignment and resolution actions are not enabled here.",
    endpoint: "/api/v1/admin/exceptions",
    searchLabel: "Filter by tenant ID",
    statusLabel: "Resolution status",
    columns: [
      { key: "id", label: "Exception" },
      { key: "tenant_id", label: "Tenant" },
      { key: "transaction_reference", label: "Transaction" },
      { key: "category", label: "Category" },
      { key: "severity", label: "Severity", kind: "status" },
      { key: "status", label: "Status", kind: "status" },
      { key: "detected_at", label: "Detected", kind: "date" },
    ],
  },
  risk: {
    title: "Global risk monitoring",
    description: "Persisted explainable risk assessments. A risk score is not a determination of fraud.",
    endpoint: "/api/v1/admin/risk",
    searchLabel: "Filter by tenant ID",
    statusLabel: "Risk level",
    columns: [
      { key: "tenant_id", label: "Tenant" },
      { key: "transaction_id", label: "Transaction" },
      { key: "risk_score", label: "Score" },
      { key: "risk_level", label: "Assessment", kind: "status" },
      { key: "action", label: "System action" },
      { key: "created_at", label: "Detected", kind: "date" },
    ],
  },
  ingestion: {
    title: "Import jobs",
    description: "Recorded import jobs and aggregate row counts. Error payloads and file contents are never returned.",
    endpoint: "/api/v1/admin/ingestion",
    searchLabel: "Filter by tenant ID",
    statusLabel: "Job status",
    columns: [
      { key: "id", label: "Job" },
      { key: "tenant_id", label: "Tenant" },
      { key: "source", label: "Source" },
      { key: "status", label: "Status", kind: "status" },
      { key: "records_received", label: "Received" },
      { key: "records_valid", label: "Valid" },
      { key: "records_failed", label: "Failed" },
      { key: "created_at", label: "Created", kind: "date" },
    ],
  },
  activity: {
    title: "Activity & audit",
    description: "Read-only history from the action and business audit ledgers, including recorded intervention reasons. Refreshes every minute while this page is visible.",
    endpoint: "/api/v1/admin/activity",
    searchLabel: "Audit events",
    columns: [
      { key: "event_type", label: "Action" },
      { key: "actor", label: "Actor" },
      { key: "tenant_id", label: "Tenant context" },
      { key: "resource_type", label: "Resource type" },
      { key: "resource_id", label: "Resource reference" },
      { key: "reason", label: "Reason" },
      { key: "outcome", label: "Outcome", kind: "status" },
      { key: "created_at", label: "Time", kind: "date" },
    ],
  },
};

function queryForList(page: ListPageKey, search: string, status: string, tenant: string, severity: string, offset: number): string {
  const params = new URLSearchParams({ limit: "25", offset: String(offset) });
  if (page === "organizations") {
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
  } else if (page === "transactions") {
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (tenant.trim()) params.set("tenant_id", tenant.trim());
  } else if (page === "exceptions") {
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (severity) params.set("severity", severity);
    if (tenant.trim()) params.set("tenant_id", tenant.trim());
  } else if (page === "risk") {
    if (status) params.set("risk_level", status);
    if (tenant.trim()) params.set("tenant_id", tenant.trim());
  } else if (page === "reconciliation" || page === "ingestion") {
    if (status) params.set("status", status);
    if (tenant.trim()) params.set("tenant_id", tenant.trim());
  }
  return `${listPages[page]?.endpoint}?${params.toString()}`;
}

function DataTable({
  page,
  rows,
  total,
  offset,
  busy,
  onPage,
  onOpenOrganization,
}: {
  page: ListPageKey;
  rows: Array<Record<string, unknown>>;
  total: number;
  offset: number;
  busy: boolean;
  onPage: (offset: number) => void;
  onOpenOrganization: (id: string) => void;
}) {
  const columns = listPages[page]?.columns ?? [];
  const formatCell = (column: Column, row: Record<string, unknown>) => {
    if (column.key === "actions" && page === "organizations") {
      return (
        <button type="button" className="row-link" onClick={() => onOpenOrganization(String(row.id))}>
          Inspect <ChevronRight size={14} aria-hidden="true" />
        </button>
      );
    }
    if (column.key === "reason") {
      const details = row.details;
      return isRecord(details) && typeof details.reason === "string" && details.reason
        ? details.reason
        : "—";
    }
    const value = row[column.key];
    if (column.kind === "status") return <StatusBadge value={value} />;
    if (column.kind === "date") return formatTimestamp(value);
    if (column.kind === "amount") return <span className="amount-cell">{typeof value === "string" && typeof row.currency === "string" ? formatMoney(value, row.currency) : "Unavailable"}</span>;
    if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    return value === null || value === undefined || value === "" ? "—" : String(value);
  };
  const pageSize = 25;
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + pageSize, total);

  return (
    <>
      <div className={`table-wrap${busy ? " table-wrap--busy" : ""}`}>
        <table className="data-table">
          <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
          <tbody>
            {!busy && rows.length === 0 && (
              <tr><td className="table-empty" colSpan={columns.length}>No records match this query.</td></tr>
            )}
            {rows.map((row, index) => (
              <tr key={String(row.id ?? `${page}-${index}`)}>
                {columns.map((column) => (
                  <td key={column.key}>{formatCell(column, row)}</td>
                ))}
              </tr>
            ))}
            {busy && rows.length === 0 && (
              <tr><td className="table-empty" colSpan={columns.length}><LoadingState label="Loading records…" /></td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>{total ? `${start.toLocaleString("en-KE")}–${end.toLocaleString("en-KE")} of ${total.toLocaleString("en-KE")}` : "0 records"}</span>
        <div className="pagination">
          <button type="button" aria-label="Previous page" disabled={offset <= 0 || busy} onClick={() => onPage(Math.max(0, offset - pageSize))}>
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next page" disabled={offset + pageSize >= total || busy} onClick={() => onPage(offset + pageSize)}>
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
}

const tenantDirectoryViews = [
  { page: "organizations", status: "", tab: "All Tenants", title: "All tenant organizations", description: "Browse organizations across the platform and open an exact tenant record." },
  { page: "active-tenants", status: "active", tab: "Active Tenants", title: "Active tenant organizations", description: "Review organizations with active workspace access." },
  { page: "pending-tenants", status: "pending", tab: "Pending Tenants", title: "Pending tenant organizations", description: "Review organizations awaiting verification, approval, or provisioning." },
  { page: "suspended-tenants", status: "suspended", tab: "Suspended Tenants", title: "Suspended tenant organizations", description: "Review organizations with temporarily restricted workspace access." },
] as const;

type TenantView = (typeof tenantDirectoryViews)[number];

function TenantDirectory({
  view, formSearch, setFormSearch, formStatus, setFormStatus, applyFilters, result, offset, onPage, onRefresh,
  onOpenOrganization, token, isDevelopmentPreview, refreshKey, onNavigate,
}: {
  view: TenantView;
  formSearch: string;
  setFormSearch: (value: string) => void;
  formStatus: string;
  setFormStatus: (value: string) => void;
  applyFilters: (event: FormEvent<HTMLFormElement>) => void;
  result: PageState<PageResult<Record<string, unknown>>>;
  offset: number;
  onPage: (offset: number) => void;
  onRefresh: () => void;
  onOpenOrganization: (id: string) => void;
  token: string;
  isDevelopmentPreview: boolean;
  refreshKey: number;
  onNavigate: (page: AdminPage) => void;
}) {
  const [selected, setSelected] = useState<{ id: string; tenantId: string; name: string } | null>(null);
  const queueTitle = useRef<HTMLHeadingElement>(null);
  const rows = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const count = (n: number) => n.toLocaleString("en-KE");

  const closeDetails = () => {
    const id = selected?.id;
    setSelected(null);
    window.requestAnimationFrame(() => {
      (id ? document.getElementById(`tenant-view-${id}`) ?? queueTitle.current : queueTitle.current)?.focus({ preventScroll: true });
    });
  };

  return (
    <div className="access-request-queue tenant-directory">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Tenant management</p>
          <h1>{view.title}</h1>
          <p>{isDevelopmentPreview ? "Local sample data. Tenant changes are not available in preview." : view.description}</p>
        </div>
        <button type="button" className="button button--secondary" disabled={result.kind === "loading"} onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </header>
      <nav className="onboarding-tabs" aria-label="Tenant directory views">
        {tenantDirectoryViews.map((tab) => (
          <button type="button" key={tab.page} aria-current={view.page === tab.page ? "page" : undefined}
            className={view.page === tab.page ? "onboarding-tabs__active" : ""} onClick={() => onNavigate(tab.page)}>
            {tab.tab}
          </button>
        ))}
      </nav>
      <section className="access-request-queue__card" aria-labelledby="tenant-directory-title">
        <div className="access-request-queue__card-heading">
          <div>
            <h2 id="tenant-directory-title" ref={queueTitle} tabIndex={-1}>Tenant directory</h2>
            <p>Open a tenant to see its organization profile, activity, and access controls.</p>
          </div>
          {result.kind === "ready" && <span className="access-request-queue__count" role="status">{count(total)} {total === 1 ? "tenant" : "tenants"}</span>}
        </div>
        <form className="access-request-queue__filters" onSubmit={applyFilters}>
          <div className="access-request-queue__quick-filters tenant-directory__filters">
            <label className="filter-field">
              <span>Search organizations</span>
              <input value={formSearch} onChange={(event) => setFormSearch(event.target.value)} maxLength={100} autoComplete="off" placeholder="Organization name or slug" />
            </label>
            {!view.status && <label className="filter-field">
              <span>Organization status</span>
              <input value={formStatus} onChange={(event) => setFormStatus(event.target.value)} maxLength={32}
                placeholder="All statuses" list="tenant-directory-status-options" />
              <datalist id="tenant-directory-status-options">
                {["active", "pending", "pending_verification", "pending_approval", "pending_provisioning", "suspended", "deactivated", "terminated"].map((status) =>
                  <option value={status} key={status}>{formatStatus(status)}</option>
                )}
              </datalist>
            </label>}
            <button type="submit" className="button button--primary"><Search size={15} aria-hidden="true" /> Apply filters</button>
          </div>
        </form>
        {result.kind === "error" && (
          <div className="access-request-queue__state">
            <p className="inline-error" role="alert">{result.message}</p>
            <button type="button" className="button button--secondary" onClick={onRefresh}>Try again</button>
          </div>
        )}
        {result.kind === "loading" && <p className="access-request-queue__state" role="status">Loading tenants…</p>}
        {result.kind === "ready" && rows.length === 0 && <p className="access-request-queue__state">No tenants match this view.</p>}
        {rows.length > 0 && (
          <>
            <div className="access-request-queue__columns" aria-hidden="true">
              <span>Organization</span><span>Tenant</span><span>Account status</span><span>Registered</span><span>Action</span>
            </div>
            <ul className="access-request-queue__list" aria-label="Tenant organizations">
              {rows.map((row) => {
                const id = String(row.id), tenantId = String(row.tenant_id), name = String(row.name);
                return (
                  <li className="access-request-queue__row" key={id}>
                    <div className="access-request-queue__organization">
                      <strong>{name}</strong><small>{formatStatus(row.onboarding_method)}</small>
                    </div>
                    <div className="access-request-queue__person"><span>{tenantId}</span></div>
                    <div className="access-request-queue__status"><StatusBadge value={row.status} /></div>
                    <time dateTime={typeof row.created_at === "string" ? row.created_at : undefined}>{formatTimestamp(row.created_at)}</time>
                    <button id={`tenant-view-${id}`} type="button" className="button button--secondary access-request-queue__view"
                      aria-haspopup="dialog" aria-label={`View ${name}, tenant ${tenantId}`}
                      onClick={() => setSelected({ id, tenantId, name })}>
                      <Eye size={16} aria-hidden="true" /> View
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {result.kind === "ready" && total > 0 && (
          <div className="table-footer access-request-queue__pagination">
            <span>{rows.length ? `${count(offset + 1)}–${count(offset + rows.length)} of ${count(total)}` : `0 shown of ${count(total)}`}</span>
            <div className="pagination">
              <button type="button" aria-label="Previous tenant page" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - 25))}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next tenant page" disabled={offset + 25 >= total} onClick={() => onPage(offset + 25)}><ChevronRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        )}
      </section>
      {selected && (
        <AccessRequestDialog key={selected.id} title={selected.name} eyebrow="Tenant details"
          metadata={`Tenant ${selected.tenantId} · Organization ${selected.id}`} closeLabel="Close tenant details" onClose={closeDetails}>
          <OrganizationDetailPage organizationId={selected.id} expectedTenantId={selected.tenantId} token={token}
            isDevelopmentPreview={isDevelopmentPreview} refreshKey={refreshKey} inDrawer onChanged={onRefresh}
            onOpenFullPage={() => onOpenOrganization(selected.id)} />
        </AccessRequestDialog>
      )}
    </div>
  );
}

function ListWorkspace({
  page,
  token,
  isDevelopmentPreview,
  searchTarget,
  refreshKey,
  onOpenOrganization,
  tenantView,
  onTenantNavigate,
}: {
  page: ListPageKey;
  token: string;
  isDevelopmentPreview: boolean;
  searchTarget: { query: string; nonce: number } | null;
  refreshKey: number;
  onOpenOrganization: (id: string) => void;
  tenantView?: TenantView;
  onTenantNavigate?: (page: AdminPage) => void;
}) {
  const config = listPages[page]!;
  const fixedStatus = tenantView?.status ?? "";
  const [formSearch, setFormSearch] = useState("");
  const [formStatus, setFormStatus] = useState<string>(fixedStatus);
  const [formTenant, setFormTenant] = useState("");
  const [formSeverity, setFormSeverity] = useState("");
  const [filters, setFilters] = useState<{ search: string; status: string; tenant: string; severity: string }>({ search: "", status: fixedStatus, tenant: "", severity: "" });
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<PageState<PageResult<Record<string, unknown>>>>({ kind: "loading" });

  const url = useMemo(
    () => queryForList(page, filters.search, filters.status, filters.tenant, filters.severity, offset),
    [page, filters, offset],
  );

  useEffect(() => {
    if (isDevelopmentPreview) {
      setResult({
        kind: "ready",
        data: createAdminDevelopmentPreviewPage(page, filters, offset),
      });
      return;
    }
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(url, token, controller.signal)
      .then((raw) => {
        const data = parsePageResult(raw);
        if (page === "organizations") assertOrganizationDirectory(raw, filters.status?.trim().toLowerCase());
        if (!controller.signal.aborted) setResult({ kind: "ready", data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const failure = friendlyError(error);
        setResult({ kind: "error", ...failure });
      });
    return () => controller.abort();
  }, [filters, isDevelopmentPreview, offset, page, refreshKey, retry, token, url]);

  useEffect(() => {
    if (!searchTarget) return;
    setFormSearch(searchTarget.query);
    setFilters((current) => ({ ...current, search: searchTarget.query }));
    setOffset(0);
  }, [searchTarget]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilters({ search: formSearch, status: page === "organizations" ? formStatus.trim().toLowerCase() : formStatus, tenant: formTenant, severity: formSeverity });
    setOffset(0);
  };
  const items = result.kind === "ready" ? result.data.items : [];
  const total = result.kind === "ready" ? result.data.total : 0;
  const message = result.kind === "error" ? result.message : "";

  if (tenantView && onTenantNavigate) {
    return <TenantDirectory view={tenantView} formSearch={formSearch} setFormSearch={setFormSearch}
      formStatus={formStatus} setFormStatus={setFormStatus} applyFilters={applyFilters} result={result}
      offset={offset} onPage={setOffset} onRefresh={() => setRetry((value) => value + 1)}
      token={token} isDevelopmentPreview={isDevelopmentPreview} refreshKey={refreshKey}
      onOpenOrganization={onOpenOrganization} onNavigate={onTenantNavigate} />;
  }

  return (
    <>
      <section className="page-intro">
        <div>
          <p className="eyebrow">Platform workspace</p>
          <h1>{config.title}</h1>
          <p>{isDevelopmentPreview
            ? "Local tenant-app sample records. Filters work against the shared synthetic dataset; changes are not persisted."
            : config.description}</p>
        </div>
        <span className="read-only-label"><ShieldCheck size={14} aria-hidden="true" /> {isDevelopmentPreview ? "Sample data" : "Read-only"}</span>
      </section>
      <section className="panel table-panel">
        <form className="filter-bar" onSubmit={applyFilters}>
          {page !== "activity" ? (
            <label className="filter-field filter-field--search">
              <span>{config.searchLabel}</span>
              <span className="filter-input-wrap"><Search size={16} aria-hidden="true" /><input value={formSearch} onChange={(event) => setFormSearch(event.target.value)} maxLength={page === "organizations" ? 100 : 120} /></span>
            </label>
          ) : null}
          {config.statusLabel && !fixedStatus ? (
            <label className="filter-field">
              <span>{config.statusLabel}</span>
              {page === "risk" ? (
                <select value={formStatus} onChange={(event) => setFormStatus(event.target.value)}>
                  <option value="">All levels</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
                </select>
              ) : page === "exceptions" ? (
                <select value={formStatus} onChange={(event) => setFormStatus(event.target.value)}>
                  <option value="">All statuses</option><option value="needs_review">Needs review</option><option value="reviewed">Reviewed</option><option value="resolved">Resolved</option><option value="escalated">Escalated</option>
                </select>
              ) : (
                <input value={formStatus} onChange={(event) => setFormStatus(event.target.value)} maxLength={32} placeholder="All statuses" />
              )}
            </label>
          ) : null}
          {(page === "transactions" || page === "reconciliation" || page === "exceptions" || page === "risk" || page === "ingestion") && (
            <label className="filter-field">
              <span>Tenant ID</span>
              <input value={formTenant} onChange={(event) => setFormTenant(event.target.value)} maxLength={128} />
            </label>
          )}
          {page === "exceptions" && (
            <label className="filter-field">
              <span>Severity</span>
              <select value={formSeverity} onChange={(event) => setFormSeverity(event.target.value)}>
                <option value="">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option><option value="info">Info</option>
              </select>
            </label>
          )}
          <button type="submit" className="button button--primary filter-submit"><Search size={15} aria-hidden="true" /> Apply filters</button>
          <span className="records-count">{result.kind === "ready" ? `${total.toLocaleString("en-KE")} records` : " "}</span>
        </form>
        {result.kind === "error" ? (
          <StateMessage title="Records could not be loaded" message={message} onRetry={() => setRetry((value) => value + 1)} />
        ) : (
          <DataTable
            page={page}
            rows={items}
            total={total}
            offset={offset}
            busy={result.kind === "loading"}
            onPage={setOffset}
            onOpenOrganization={onOpenOrganization}
          />
        )}
      </section>
    </>
  );
}

function OrganizationDetailPage({
  token, organizationId, isDevelopmentPreview, refreshKey, expectedTenantId, inDrawer = false, onChanged, onOpenFullPage,
}: {
  token: string;
  organizationId: string;
  refreshKey: number;
  isDevelopmentPreview: boolean;
  expectedTenantId?: string;
  inDrawer?: boolean;
  onChanged?: () => void;
  onOpenFullPage?: () => void;
}) {
  const [result, setResult] = useState<PageState<Record<string, unknown>>>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (isDevelopmentPreview) {
      const sample = createAdminDevelopmentPreviewOrganization(organizationId);
      setResult(sample
        ? { kind: "ready", data: sample }
        : { kind: "error", message: "This sample organization does not exist.", status: 404 });
      return;
    }
    const controller = new AbortController();
    setResult({ kind: "loading" });
    adminRequest<unknown>(`/api/v1/admin/organizations/${encodeURIComponent(organizationId)}`, token, controller.signal)
      .then((data) => {
        const organization = parseOrganizationDetail(data, organizationId);
        if (expectedTenantId && organization.tenant_id !== expectedTenantId) {
          throw new Error("The API returned details for a different tenant. No access actions were opened.");
        }
        if (!controller.signal.aborted) setResult({ kind: "ready", data: organization });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ kind: "error", ...friendlyError(error) });
      });
    return () => controller.abort();
  }, [expectedTenantId, isDevelopmentPreview, organizationId, retry, token, refreshKey]);

  const data = result.kind === "ready" && result.data.id === organizationId
    && (!expectedTenantId || result.data.tenant_id === expectedTenantId) ? result.data : null;
  const details = (
    <>
      {result.kind === "loading" && <LoadingState label="Loading tenant details…" />}
      {result.kind === "error" && <StateMessage title="Organization details unavailable" message={result.message} onRetry={() => setRetry((value) => value + 1)} />}
      {data && (
        <>
          {inDrawer && <div className="tenant-detail__toolbar">
            <StatusBadge value={data.status} />
            <button type="button" className="button button--text" onClick={onOpenFullPage}>Open full page <ChevronRight size={16} aria-hidden="true" /></button>
          </div>}
          <section className="onboarding-subsection tenant-detail__section">
            <h2>Organization profile</h2>
            <dl className="onboarding-contact-grid">
              <div><dt>Organization ID</dt><dd>{String(data.id)}</dd></div>
              <div><dt>Tenant ID</dt><dd>{String(data.tenant_id)}</dd></div>
              <div><dt>Slug</dt><dd>{typeof data.slug === "string" && data.slug ? data.slug : "Not recorded"}</dd></div>
              <div><dt>Onboarding method</dt><dd>{formatStatus(data.onboarding_method)}</dd></div>
              <div><dt>Registered</dt><dd>{formatTimestamp(data.created_at)}</dd></div>
              <div><dt>Last updated</dt><dd>{formatTimestamp(data.updated_at)}</dd></div>
            </dl>
          </section>
          <section className="onboarding-subsection tenant-detail__section">
            <h2>Tenant activity</h2>
            {Object.keys(isRecord(data.activity) ? data.activity : {}).length > 0 ? (
              <dl className="onboarding-queue-metrics tenant-detail__metrics">
                {Object.entries(isRecord(data.activity) ? data.activity : {}).map(([label, value]) => (
                  <div key={label}><dt>{formatStatus(label)}</dt><dd>{Number(value).toLocaleString("en-KE")}</dd></div>
                ))}
              </dl>
            ) : <p className="onboarding-help">No activity counts were reported.</p>}
          </section>
          <OrganizationActions key={`${organizationId}-${data.status}`} token={token} organizationId={organizationId}
            status={String(data.status)} disabled={isDevelopmentPreview} onChanged={() => { setRetry((value) => value + 1); onChanged?.(); }} />
        </>
      )}
    </>
  );

  if (inDrawer) return <div className="onboarding-detail access-request-detail tenant-detail">{details}</div>;

  return (
    <section className="access-request-queue tenant-detail">
      <header className="access-request-queue__header">
        <div>
          <p className="eyebrow">Tenant management</p>
          <h1>{data ? String(data.name) : "Organization details"}</h1>
          <p>{isDevelopmentPreview ? "Local sample data. Tenant changes are not available in preview." : "Organization profile, recorded activity, and access controls."}</p>
        </div>
        {data && <StatusBadge value={data.status} />}
      </header>
      <div className="tenant-detail__content">{details}</div>
    </section>
  );
}

function ServicesPage({
  view,
  result,
  isDevelopmentPreview,
  onRetry,
}: {
  view: HealthPage;
  result: PageState<ServiceHealth>;
  isDevelopmentPreview: boolean;
  onRetry: () => void;
}) {
  const focusedChecks = view === "database-health" ? ["database"] : view === "broker-connectivity" ? ["redis", "kafka"] : null;
  const heading = view === "database-health" ? "Database health" : view === "broker-connectivity" ? "Broker connectivity" : view === "api-health" ? "API health" : "Service health";
  const focusedHealth: ServiceHealth | null = focusedChecks && result.kind === "ready"
    ? { status: "unknown", ...Object.fromEntries(focusedChecks.map((name) => {
      const check = result.data[name];
      return [name, { status: isRecord(check) && typeof check.status === "string" ? check.status : "unknown" }];
    })) }
    : null;
  return (
    <>
      <section className="page-intro">
        <div>
          <p className="eyebrow">Integrations & infrastructure</p>
          <h1>{heading}</h1>
          <p>{isDevelopmentPreview
            ? "No live dependency probe is run in developer preview; service health remains unknown."
            : view === "database-health" ? "Database connectivity reported by the Core API readiness probe."
              : view === "broker-connectivity" ? "Redis and Kafka connectivity reported by the Core API readiness probe."
              : view === "api-health" ? "Aggregate readiness and deployed release reported by the Core API."
              : "Dependency status from the API readiness probe. An unavailable report is shown as unknown, never healthy."}</p>
        </div>
        <span className="read-only-label"><HeartPulse size={14} aria-hidden="true" /> {isDevelopmentPreview ? "Not checked" : "Live check"}</span>
      </section>
      <section className="panel service-panel">
        {result.kind === "loading" && <LoadingState label="Checking API dependencies…" />}
        {result.kind === "error" && <StateMessage title="Service health is unknown" message={result.message} onRetry={onRetry} />}
        {result.kind === "ready" && (
          <>
            <div className={`health-banner health-banner--${focusedHealth ? "neutral" : statusTone(result.data.status)}`}>
              <div className="health-banner__icon"><HeartPulse size={23} aria-hidden="true" /></div>
              <div>
                <p className="eyebrow">{isDevelopmentPreview ? "Developer preview" : "API readiness"}</p>
                <h2>{focusedHealth ? "Reported connectivity checks" : healthLabel(result.data.status)}</h2>
                {isDevelopmentPreview ? <p>No live health probe was run.</p> : !focusedHealth && <p>Reported state: <strong>{formatStatus(result.data.status)}</strong></p>}
                {!isDevelopmentPreview && view === "api-health" && <p>Deployed revision: <strong>{result.data.release ?? "Unknown"}</strong></p>}
              </div>
              {!isDevelopmentPreview && (
                <button type="button" className="button button--secondary" onClick={onRetry}><RefreshCw size={15} aria-hidden="true" /> Refresh check</button>
              )}
            </div>
            <h3 className="subheading">Reported dependencies</h3>
            <ServiceChecks health={focusedHealth ?? result.data} />
            <p className="transparency-note transparency-note--plain">
              {view === "database-health" ? "A successful connection check does not verify capacity, replication, or backups."
                : view === "broker-connectivity" ? "Connectivity checks do not report queue depth, processing lag, or worker health."
                : view === "api-health" ? "Readiness is a point-in-time report, not evidence of uptime, latency, or route availability."
                : "This endpoint does not expose database size, worker heartbeats, queue depth, service-to-service latency, or backup verification."}
            </p>
          </>
        )}
      </section>
    </>
  );
}

function HeaderSearch({
  token,
  isDevelopmentPreview,
  onOpenOrganization,
  onSearchResult,
}: {
  token: string;
  isDevelopmentPreview: boolean;
  onOpenOrganization: (id: string) => void;
  onSearchResult: (page: ListPageKey, query: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchResults = groups.flatMap((group) => group.items.map((item) => ({ ...item, type: group.type })));

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    const normalized = query.trim();
    if (normalized.length < 2) {
      setGroups([]);
      setError("");
      setLoading(false);
      return;
    }
    if (isDevelopmentPreview) {
      setGroups(searchAdminDevelopmentPreview(normalized));
      setError("");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      adminRequest<unknown>(`/api/v1/admin/search?q=${encodeURIComponent(normalized)}`, token, controller.signal)
        .then((payload) => {
          if (!isRecord(payload) || !Array.isArray(payload.groups)) throw new Error("The search API returned an invalid response.");
          const parsed = payload.groups.filter(isRecord).map((group) => ({
            type: typeof group.type === "string" ? group.type : "records",
            items: Array.isArray(group.items)
              ? group.items.filter(isRecord).filter((item) => typeof item.id === "string" && typeof item.title === "string")
                  .map((item) => ({ id: String(item.id), title: String(item.title), subtitle: String(item.subtitle ?? "") }))
              : [],
          }));
          setGroups(parsed);
        })
        .catch((failure: unknown) => {
          if (controller.signal.aborted) return;
          setError(friendlyError(failure).message);
          setGroups([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isDevelopmentPreview, query, token]);

  const choose = (item: { id: string; title: string; type: string }) => {
    setRecent((previous) => [query.trim(), ...previous.filter((value) => value !== query.trim())].slice(0, 5));
    if (item.type === "organizations") onOpenOrganization(item.id);
    else if (item.type === "transactions") {
      onSearchResult("transactions", item.title);
    } else {
      onSearchResult("exceptions", item.title);
    }
    setOpen(false);
    setQuery("");
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && searchResults.length) {
      event.preventDefault();
      setActiveIndex((value) => (value + 1) % searchResults.length);
    } else if (event.key === "ArrowUp" && searchResults.length) {
      event.preventDefault();
      setActiveIndex((value) => (value - 1 + searchResults.length) % searchResults.length);
    } else if (event.key === "Enter" && searchResults[activeIndex]) {
      event.preventDefault();
      choose(searchResults[activeIndex]);
    }
  };

  return (
    <div className="global-search">
      <label className="global-search__control">
        <Search size={17} aria-hidden="true" />
        <span className="visually-hidden">Search organizations, transaction references, or exceptions</span>
        <input
          ref={inputRef}
          value={query}
          placeholder="Search platform records"
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setOpen(true); }}
          onKeyDown={onKeyDown}
          aria-expanded={open}
          aria-controls="global-search-results"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
        />
        <kbd><Command size={11} aria-hidden="true" /> K</kbd>
      </label>
      {open && (
        <>
          <button className="search-dismiss" aria-label="Close search" type="button" onClick={() => setOpen(false)} />
          <div className="search-popover" id="global-search-results" role="listbox" aria-label="Global search results">
            {loading && <div className="search-hint"><span className="spinner spinner--small" /> Searching authorized records…</div>}
            {error && <div className="search-hint search-hint--error">{error}</div>}
            {!loading && !error && query.trim().length < 2 && (
              <div className="search-hint">
                <span>Search organizations, transaction references, and exceptions.</span>
                {recent.length > 0 && <div className="recent-searches"><strong>Recent</strong>{recent.map((item) => <button key={item} type="button" onClick={() => setQuery(item)}>{item}</button>)}</div>}
              </div>
            )}
            {!loading && !error && query.trim().length >= 2 && searchResults.length === 0 && (
              <div className="search-hint">No matching records.</div>
            )}
            {groups.map((group) => group.items.length > 0 && (
              <div className="search-group" key={group.type}>
                <span className="search-group__title">{formatStatus(group.type)}</span>
                {group.items.map((item) => {
                  const index = searchResults.findIndex((result) => result.id === item.id && result.type === group.type);
                  return (
                    <button className={`search-result${activeIndex === index ? " search-result--active" : ""}`} type="button" role="option" aria-selected={activeIndex === index} key={`${group.type}-${item.id}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => choose({ ...item, type: group.type })}>
                      <span className="search-result__icon"><FileSearch size={16} aria-hidden="true" /></span>
                      <span><strong>{item.title}</strong><small>{item.subtitle}</small></span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function GlobalHealthIndicator({ result, onOpen }: { result: PageState<ServiceHealth>; onOpen: () => void }) {
  const status = result.kind === "ready" ? result.data.status : "unknown";
  return (
    <button className="health-indicator" type="button" onClick={onOpen} aria-label={`Platform status: ${healthLabel(status)}. Open service health.`}>
      <span className={`pulse-dot pulse-dot--${statusTone(status)}`} />
      <span>{result.kind === "loading" ? "Checking status" : healthLabel(status)}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </button>
  );
}

export default function App() {
  const auth = useAdminSession();
  const { notifyError } = useToast();
  const firstRoute = useRef(routeFromPath(window.location.pathname));
  const [page, setPage] = useState<AdminPage | "organization-detail">(firstRoute.current.page);
  const [emailTemplateKey, setEmailTemplateKey] = useState(firstRoute.current.emailTemplateKey ?? "");
  const [organizationId, setOrganizationId] = useState(firstRoute.current.organizationId ?? "");
  const [expandedSection, setExpandedSection] = useState(() => {
    const activePage = firstRoute.current.page;
    return navigation.find((section) => section.items.some((item) => item.page === activePage))?.title ?? "Dashboard";
  });
  const [collapsed, setCollapsed] = useState(false);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<PageState<Overview>>({ kind: "loading" });
  const [activity, setActivity] = useState<PageState<PageResult<Record<string, unknown>>>>({ kind: "loading" });
  const [services, setServices] = useState<PageState<ServiceHealth>>({ kind: "loading" });
  const [refresh, setRefresh] = useState(0);
  const [clock, setClock] = useState("");
  const [listSearch, setListSearch] = useState<{ page: ListPageKey; query: string; nonce: number } | null>(null);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const mobileSidebar = useRef<HTMLElement>(null);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
    mobileMenuButton.current?.focus();
  }, []);

  const signOut = useCallback(async () => {
    const failure = await auth.signOut();
    if (failure) notifyError(`Sign-out could not be confirmed. ${failure}`);
  }, [auth.signOut, notifyError]);

  useEffect(() => {
    const onPopState = () => {
      const route = routeFromPath(window.location.pathname);
      setPage(route.page);
      setEmailTemplateKey(route.emailTemplateKey ?? "");
      setOrganizationId(route.organizationId ?? "");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const activePage = page === "organization-detail" ? "organizations" : page;
    const activeSection = navigation.find((section) => section.items.some((item) => item.page === activePage));
    if (activeSection) setExpandedSection(activeSection.title);
  }, [page]);

  const navigate = useCallback((next: AdminPage) => {
    window.history.pushState({}, "", pagePaths[next]);
    setPage(next);
    setEmailTemplateKey("");
    setOrganizationId("");
    setMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openEmailTemplatePreview = useCallback((templateKey: string) => {
    window.history.pushState({}, "", emailTemplatePreviewPath(templateKey));
    setPage("email-template-previews");
    setEmailTemplateKey(templateKey);
    setOrganizationId("");
    setMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openEmailTemplateGallery = useCallback(() => {
    window.history.pushState({}, "", pagePaths["email-template-previews"]);
    setPage("email-template-previews");
    setEmailTemplateKey("");
    setOrganizationId("");
    setMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openOrganization = useCallback((id: string) => {
    setOrganizationId(id);
    setPage("organization-detail");
    window.history.pushState({}, "", `/organizations/${encodeURIComponent(id)}`);
    setMobileSidebarOpen(false);
  }, []);

  const searchList = useCallback((listPage: ListPageKey, query: string) => {
    setListSearch({ page: listPage, query, nonce: Date.now() });
    navigate(listPage);
  }, [navigate]);

  const loadOverview = useCallback(async (token: string) => {
    setOverview((current) => current.kind === "ready" ? current : { kind: "loading" });
    try {
      const raw = await adminRequest<unknown>("/api/v1/admin/overview", token);
      setOverview({ kind: "ready", data: parseOverview(raw) });
    } catch (error) {
      setOverview({ kind: "error", ...friendlyError(error) });
    }
  }, []);

  const loadActivity = useCallback(async (token: string) => {
    setActivity((current) => current.kind === "ready" ? current : { kind: "loading" });
    try {
      const raw = await adminRequest<unknown>("/api/v1/admin/activity?limit=8", token);
      setActivity({ kind: "ready", data: parsePageResult(raw) });
    } catch (error) {
      setActivity({ kind: "error", ...friendlyError(error) });
    }
  }, []);

  const loadServices = useCallback(async (token: string) => {
    setServices((current) => current.kind === "ready" ? current : { kind: "loading" });
    try {
      const raw = await adminRequest<unknown>("/api/v1/admin/services", token);
      setServices({ kind: "ready", data: parseHealth(raw) });
      setClock(new Date().toISOString());
    } catch (error) {
      setServices({ kind: "error", ...friendlyError(error) });
    }
  }, []);

  useEffect(() => {
    if (auth.state !== "signed-in" || !auth.session || auth.isDevelopmentPreview) return;
    void loadServices(auth.session.accessToken);
  }, [auth.state, auth.session, auth.isDevelopmentPreview, loadServices, refresh]);

  useEffect(() => {
    if (auth.state !== "signed-in" || !auth.session) return;
    const token = auth.session.accessToken;
    if (auth.isDevelopmentPreview) {
      setServices({ kind: "ready", data: { status: "unknown" } });
      if (page === "overview") {
        setOverview({ kind: "ready", data: createAdminDevelopmentPreviewOverview() });
        setActivity({ kind: "ready", data: createAdminDevelopmentPreviewActivity() });
      } else if (page === "activity") {
        setActivity({ kind: "ready", data: createAdminDevelopmentPreviewActivity() });
      }
      return;
    }
    if (page === "overview") {
      void loadOverview(token);
      void loadActivity(token);
    } else if (page === "activity") {
      void loadActivity(token);
    }
  }, [auth.isDevelopmentPreview, auth.session, auth.state, loadActivity, loadOverview, loadServices, page, refresh]);

  useEffect(() => {
    if (auth.state !== "signed-in" || !auth.session || !(isHealthPage(page) || page === "overview" || page === "activity")) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setRefresh((value) => value + 1);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [auth.session, auth.state, page]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem("pesaguard-admin-sidebar-collapsed") === "true");
    } catch {
      setCollapsed(false);
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("pesaguard-admin-sidebar-collapsed", String(collapsed));
    } catch {
      // The preference remains active for the current page view.
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileSidebar();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...(mobileSidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])]
        .filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!mobileSidebar.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };
    mobileSidebar.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
    };
  }, [closeMobileSidebar, mobileSidebarOpen]);

  const isRecovery = isAdminRecoveryLocation();
  if (auth.state !== "signed-in" || !auth.session || isRecovery) {
    return <AdminSignInScreen state={isRecovery ? "signed-out" : auth.state === "signed-in" ? "checking" : auth.state} errorMessage={auth.errorMessage} onRetry={() => { if (isAdminRecoveryLocation()) window.history.replaceState({}, "", "/"); void auth.restore(); }} />;
  }

  const session = auth.session;
  const compactSidebar = collapsed && !mobileSidebarOpen;
  const currentPage = page === "organization-detail" ? "organizations" : page;
  const currentSection = navigation.find(section => section.items.some(item => item.page === currentPage));
  const currentLabel = currentSection?.items.find(item => item.page === currentPage)?.label ?? "Workspace";
  const visibleNavigation = showUnavailable ? navigation : navigation
    .map(section => ({ ...section, items: section.items.filter(item => item.page || item.href) }))
    .filter(section => section.items.length > 0);
  const listPage = ["organizations", "transactions", "reconciliation", "exceptions", "risk", "ingestion", "activity"].includes(page)
    ? page as ListPageKey
    : null;

  const renderWorkspace = () => {
    if (page === "transactions" || page === "transactions-c2b" || page === "transactions-b2b" || page === "transactions-b2c" || page === "transactions-stk" || page === "transactions-failed" || page === "transactions-reversals") return <TransactionManagement key={page} view={page} token={session.accessToken} refreshKey={refresh} onNavigate={navigate} />;
    if (page === "users" || page === "administrators") return <UserManagement key={page} token={session.accessToken} refreshKey={refresh} currentUserId={session.identity.id} administrators={page === "administrators"} />;
    if (page === "roles") return <RolesPage token={session.accessToken} refreshKey={refresh} />;
    const tenantView = tenantDirectoryViews.find((view) => view.page === page);
    if (tenantView) return <ListWorkspace key={page} page="organizations" token={session.accessToken}
      tenantView={tenantView} onTenantNavigate={navigate} isDevelopmentPreview={auth.isDevelopmentPreview}
      searchTarget={page === "organizations" && listSearch?.page === "organizations" ? listSearch : null}
      refreshKey={refresh} onOpenOrganization={openOrganization} />;
    if (page === "approved-businesses" || page === "rejected-applications" || page === "verification-history") {
      return <OnboardingApplicationsPage key={page} token={session.accessToken} onNavigate={navigate} refreshKey={refresh}
        initialStatus={page === "rejected-applications" ? "REJECTED" : ""}
        statusGroup={page === "approved-businesses" ? "approved" : ""}
        title={page === "approved-businesses" ? "Approved businesses" : page === "rejected-applications" ? "Rejected applications" : "Verification history"} />;
    }
    if (page === "mpesa-connections" || page === "mpesa-credentials" || page === "mpesa-health" || page === "mpesa-callbacks") return <MpesaManagement key={page} view={page} token={session.accessToken} refreshKey={refresh} />;
    if (page === "performance") return <PerformancePage token={session.accessToken} refreshKey={refresh} isDevelopmentPreview={auth.isDevelopmentPreview} />;
    if (page === "overview") {
      return (
        <OverviewPage
          overview={overview}
          activity={activity}
          services={services}
          onNavigate={navigate}
          onRetry={() => setRefresh((value) => value + 1)}
        />
      );
    }
    if (isHealthPage(page)) {
      return (
        <ServicesPage
          view={page}
          result={services}
          isDevelopmentPreview={auth.isDevelopmentPreview}
          onRetry={() => { void loadServices(session.accessToken); }}
        />
      );
    }
    if (page === "email-studio") {
      return (
        <EmailStudio
          refreshKey={refresh}
          token={session.accessToken}
          isDevelopmentPreview={auth.isDevelopmentPreview}
        />
      );
    }
    if (page === "email-template-previews") {
      return (
        <EmailTemplatePreviewCenter
          refreshKey={refresh}
          token={session.accessToken}
          isDevelopmentPreview={auth.isDevelopmentPreview}
          selectedKey={emailTemplateKey}
          onOpenPreview={openEmailTemplatePreview}
          onReturnToGallery={openEmailTemplateGallery}
        />
      );
    }
    if (page === "notification-outcomes") {
      return (
        <NotificationOutcomes
          refreshKey={refresh}
          token={session.accessToken}
          isDevelopmentPreview={auth.isDevelopmentPreview}
        />
      );
    }
    if (page === "contact-inbox") {
      return (
        <PublicContactInbox
          token={session.accessToken}
          isDevelopmentPreview={auth.isDevelopmentPreview}
          refreshKey={refresh}
        />
      );
    }
    if (page === "organization-detail") {
      return (
        <OrganizationDetailPage
          refreshKey={refresh}
          token={session.accessToken}
          organizationId={organizationId}
          isDevelopmentPreview={auth.isDevelopmentPreview}
        />
      );
    }
    if (page === "onboarding") {
      return (
        <OnboardingApplicationsPage
          token={session.accessToken}
          onNavigate={navigate}
          refreshKey={refresh}
        />
      );
    }
    if (page === "onboarding-overview") {
      return (
        <AccessRequestsOverviewPage
          token={session.accessToken}
          onNavigate={navigate}
          refreshKey={refresh}
        />
      );
    }
    if (page === "onboarding-invitations") {
      return (
        <OnboardingInvitationsPage
          refreshKey={refresh}
          token={session.accessToken}
          onNavigate={navigate}
        />
      );
    }
    if (page === "onboarding-evidence") {
      return (
        <OnboardingReviewsPage
          token={session.accessToken}
          onNavigate={navigate}
          refreshKey={refresh}
        />
      );
    }
    if (page === "assisted-requests" || page === "assisted-onboarding") {
      return (
        <AssistedRequestsPage
          key={page}
          token={session.accessToken}
          onNavigate={navigate}
          refreshKey={refresh}
          initialRequestType={page === "assisted-onboarding" ? "assisted_onboarding" : ""}
        />
      );
    }
    if (listPage) {
      return (
        <ListWorkspace
          key={listPage}
          page={listPage}
          token={session.accessToken}
          isDevelopmentPreview={auth.isDevelopmentPreview}
          searchTarget={listSearch?.page === listPage ? listSearch : null}
          refreshKey={refresh}
          onOpenOrganization={openOrganization}
        />
      );
    }
    return null;
  };

  return (
    <div className={`admin-shell${compactSidebar ? " admin-shell--collapsed" : ""}`}>
      <a className="workspace-skip" href="#main-content">Skip to workspace</a>
      <aside
        ref={mobileSidebar}
        id="admin-sidebar"
        className={`sidebar${mobileSidebarOpen ? " sidebar--mobile-open" : ""}`}
        aria-label="Platform administration"
        role={mobileSidebarOpen ? "dialog" : undefined}
        aria-modal={mobileSidebarOpen || undefined}
      >
        <div className="sidebar-brand">
          <a href="/" className="brand-lockup" aria-label="PesaGuard Platform Control Centre" onClick={(event) => { event.preventDefault(); navigate("overview"); }}>
            <span className="brand-mark" aria-hidden="true"><img src="/pesaguard-brand-mark.svg" alt="" /></span>
            {!compactSidebar && <span className="brand-copy"><span className="brand-word"><span className="brand-word__pesa">Pesa</span><span className="brand-word__guard">Guard</span></span></span>}
          </a>
          <button className="mobile-sidebar-close icon-button" type="button" aria-label="Close navigation" onClick={closeMobileSidebar}>
            <X size={18} aria-hidden="true" />
          </button>
          <button className="collapse-button" type="button" aria-label={compactSidebar ? "Expand sidebar" : "Collapse sidebar"} aria-controls="admin-sidebar" aria-expanded={!compactSidebar} onClick={() => setCollapsed((value) => !value)}>
            {compactSidebar ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          </button>
        </div>
        <div className="sidebar-identity" role="group" aria-label="Admin workspace" title={compactSidebar ? session.identity.username : undefined}>
          <span className="avatar" aria-hidden="true">{session.identity.username.slice(0, 1).toUpperCase()}</span>
          {!compactSidebar && <>
            <span className="sidebar-identity__copy"><strong>{session.identity.username}</strong><small>{auth.isDevelopmentPreview ? "Developer preview" : "Platform administration"}</small></span>
            <span className={`sidebar-identity__dot${auth.isDevelopmentPreview ? "" : " sidebar-identity__dot--live"}`}
              role="img" aria-label={auth.isDevelopmentPreview ? "Preview workspace" : "Authenticated platform session"} />
          </>}
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {visibleNavigation.map((section, index) => {
            const sectionId = `sidebar-section-${index}`;
            const expanded = !compactSidebar && expandedSection === section.title;
            const SectionIcon = section.icon;
            const containsActivePage = section.items.some((item) => item.page === currentPage);
            return (
              <section className="nav-section" key={section.title}>
                <button
                  type="button"
                  className="nav-section-toggle"
                  data-active={containsActivePage || undefined}
                  aria-expanded={expanded}
                  aria-controls={sectionId}
                  title={compactSidebar ? section.title : undefined}
                  aria-label={compactSidebar ? section.title : undefined}
                  onClick={() => {
                    if (compactSidebar) {
                      setCollapsed(false);
                      setExpandedSection(section.title);
                      return;
                    }
                    setExpandedSection((current) => current === section.title ? "" : section.title);
                  }}
                >
                  <SectionIcon size={18} strokeWidth={1.8} aria-hidden="true" />
                  {!compactSidebar && <span className="nav-section-toggle__label">{section.title}</span>}
                  {!compactSidebar && <ChevronDown className="nav-section-chevron" size={14} aria-hidden="true" />}
                </button>
                <div className="nav-section-items" id={sectionId} hidden={!expanded}>
                  {section.items.map((item) => {
                    if (item.href) {
                      return (
                        <a
                          className="nav-item nav-item--external"
                          href={item.href}
                          key={item.label}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span className="nav-item__label">{item.label}</span>
                        </a>
                      );
                    }
                    if (item.page) {
                      const itemPage = item.page;
                      const active = currentPage === itemPage;
                      return (
                        <button
                          className={`nav-item${active ? " nav-item--active" : ""}`}
                          key={item.label}
                          type="button"
                          aria-current={active ? "page" : undefined}
                          onClick={() => navigate(itemPage)}
                        >
                          <span className="nav-item__label">{item.label}</span>
                        </button>
                      );
                    }
                    return (
                      <button
                        className="nav-item nav-item--unavailable"
                        key={item.label}
                        type="button"
                        disabled
                        title={`${item.label} is unavailable in the admin console.`}
                        aria-label={`${item.label}, unavailable`}
                      >
                        <span className="nav-item__label">{item.label}</span>
                        <span className="nav-item__availability">Unavailable</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          {!compactSidebar && <button type="button" className="navigation-availability" aria-pressed={showUnavailable} onClick={() => setShowUnavailable(value => !value)}>{showUnavailable ? "Hide unavailable modules" : "Show unavailable modules"}</button>}
          <button
            type="button"
            className="nav-item nav-item--logout"
            aria-label="Logout"
            title={compactSidebar ? "Logout" : undefined}
            onClick={() => void signOut()}
          >
            <LogOut size={17} aria-hidden="true" />
            {!compactSidebar && <span className="nav-item__label">Logout</span>}
          </button>
        </div>
      </aside>
      {mobileSidebarOpen && <button className="sidebar-backdrop" type="button" aria-label="Close navigation" onClick={closeMobileSidebar} />}
      <div className="admin-main">
        <header className="topbar">
          <div className="topbar__leading">
            <button ref={mobileMenuButton} type="button" className="icon-button mobile-menu-button" aria-label={mobileSidebarOpen ? "Close navigation" : "Open navigation"} aria-controls="admin-sidebar" aria-expanded={mobileSidebarOpen} onClick={() => mobileSidebarOpen ? closeMobileSidebar() : setMobileSidebarOpen(true)}><Menu size={19} aria-hidden="true" /></button>
            <div className="workspace-breadcrumb"><span>{currentSection?.title ?? "Platform"}</span><ChevronRight size={13} aria-hidden="true" /><strong>{currentLabel}</strong></div>
          </div>
          <div className="topbar__center">
            <HeaderSearch
              token={session.accessToken}
              isDevelopmentPreview={auth.isDevelopmentPreview}
              onOpenOrganization={openOrganization}
              onSearchResult={searchList}
            />
          </div>
          <div className="topbar__actions">
            <GlobalHealthIndicator result={services} onOpen={() => navigate("services")} />
            <a className="icon-button topbar-help" aria-label="Open documentation" href="https://docs.pesaguard.co.ke" target="_blank" rel="noreferrer"><CircleHelp size={18} aria-hidden="true" /></a>
            <details className="profile-menu">
              <summary aria-label="Administrator profile menu">
                <span className="avatar avatar--small">{session.identity.username.slice(0, 1).toUpperCase()}</span>
                <span className="profile-menu__name">{session.identity.username}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div className="profile-menu__panel">
                <strong>{session.identity.username}</strong>
                <span>{auth.isDevelopmentPreview ? "Local session" : "Platform Administrator"}</span>
                <button type="button" onClick={() => void signOut()}><LogOut size={15} aria-hidden="true" /> Sign out</button>
              </div>
            </details>
          </div>
        </header>
        <main className={`page-content${page === "overview" ? " page-content--overview" : ""}`} id="main-content" tabIndex={-1}>
          <div className={`page-content__toolbar${page === "overview" ? " page-content__toolbar--hidden" : ""}`}>
            <a className="skip-link" href="#main-content">Skip to content</a>
            <span><span className={`pulse-dot pulse-dot--${statusTone(services.kind === "ready" ? services.data.status : "unknown")}`} /> {clock ? `Health checked ${formatTimestamp(clock)}` : "Health not checked"}</span>
            <button type="button" className="icon-button" aria-label="Refresh current page data" onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={15} aria-hidden="true" /></button>
          </div>
          <PageErrorBoundary resetKey={page}>
            <Suspense fallback={<p role="status">Loading workspace…</p>}>{renderWorkspace()}</Suspense>
          </PageErrorBoundary>
          <footer className="page-footer">
            <span>{auth.isDevelopmentPreview
              ? "Local tenant-app samples · No API access"
              : "Data from PesaGuard API · Access controlled server-side"}</span>
            <span>Session: {session.sessionId.slice(0, 8)}…</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
