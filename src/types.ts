export type AdminPage =
  | "developer-operations"
  | "overview"
  | "performance"
  | "mpesa-connections"
  | "mpesa-credentials"
  | "mpesa-health"
  | "mpesa-callbacks"
  | "activity"
  | "organizations"
  | "active-tenants"
  | "pending-tenants"
  | "suspended-tenants"
  | "approved-businesses"
  | "rejected-applications"
  | "verification-history"
  | "users"
  | "administrators"
  | "roles"
  | "onboarding-overview"
  | "onboarding-invitations"
  | "onboarding"
  | "onboarding-evidence"
  | "assisted-requests"
  | "assisted-onboarding"
  | "contact-inbox"
  | "transactions"
  | "transactions-c2b"
  | "transactions-b2c"
  | "transactions-b2b"
  | "transactions-stk"
  | "transactions-failed"
  | "transactions-reversals"
  | "reconciliation"
  | "exceptions"
  | "risk"
  | "ingestion"
  | "services"
  | "database-health"
  | "api-health"
  | "broker-connectivity"
  | "email-studio"
  | "email-template-previews"
  | "notification-outcomes";

export interface AdminIdentity {
  id: string;
  username: string;
  role: "super-admin" | "development-preview";
  session_id?: string;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface OrganizationRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  status: string;
  onboarding_method: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface TransactionRow {
  id: string;
  reference: string;
  provider_reference: string;
  tenant_id: string;
  source: string;
  amount: string;
  currency: string;
  transaction_date: string;
  ingested_at: string | null;
  status: string;
}

export interface ActivityRow {
  id: string;
  tenant_id: string;
  event_type: string;
  resource_type: string;
  resource_id: string;
  actor: string;
  created_at: string | null;
}

export interface Overview {
  as_of: string;
  data_source?: "development_preview_samples";
  organizations: { total: number; active: number; pending_onboarding: number };
  transactions: {
    total: number;
    today: number;
    recent_30_days?: number;
    successful_total?: number;
    failed_total?: number;
    amount_by_currency?: Record<string, string>;
    trend?: Array<{ timestamp: string; successful: number; failed: number; pending: number }>;
    payment_methods?: Record<string, number>;
  };
  reconciliation: { runs: number };
  exceptions: { open: number };
  risk: { high_or_critical_assessments: number };
  ingestion: { failed_jobs: number };
}

export interface OnboardingRow {
  id: string;
  reference: string;
  organization_id: string;
  organization_name: string;
  tenant_id: string;
  submitted_at: string | null;
  updated_at: string | null;
  method: string;
  status: string;
  verification_status: string;
  assigned_reviewer_id: string | null;
}

export interface ReconciliationRow {
  id: string;
  tenant_id: string;
  transaction_id: string;
  status: string;
  match_score: string;
  processing_latency_ms: string;
  created_at: string | null;
}

export interface ExceptionRow {
  id: string;
  tenant_id: string;
  transaction_reference: string;
  category: string;
  status: string;
  severity: string;
  resolved: boolean;
  detected_at: string | null;
  assignee: string | null;
}

export interface RiskRow {
  id: string;
  tenant_id: string;
  transaction_id: string;
  risk_score: string;
  risk_level: string;
  action: string;
  reason_codes: string[];
  created_at: string | null;
}

export interface IngestionRow {
  id: string;
  tenant_id: string;
  source: string;
  file_format: string;
  status: string;
  records_received: number;
  records_valid: number;
  records_failed: number;
  created_at: string | null;
  completed_at: string | null;
}

export interface ServiceHealth {
  status: string;
  release?: string;
  [key: string]: unknown;
}

export interface SearchGroup {
  type: string;
  items: Array<{ id: string; title: string; subtitle: string }>;
}
