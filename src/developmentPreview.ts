import type { Overview, PageResult } from "./types";

type PreviewFilters = {
  search: string;
  status: string;
  tenant: string;
  severity: string;
};

const previewTenantId = "default";
const previewOrganizationId = "demo-organization-local-development";
const previewGeneratedAt = "2026-11-26T12:00:00.000Z";
const pageSize = 25;

const previewTransactions = [
  {
    id: "demo-txn-001",
    reference: "PG-DEMO-2026-0001",
    source: "Sample M-Pesa channel",
    amount: "48200",
    currency: "KES",
    status: "MATCHED",
    createdAt: "2026-11-26T10:42:00.000Z",
  },
  {
    id: "demo-txn-002",
    reference: "PG-DEMO-2026-0002",
    source: "Sample M-Pesa channel",
    amount: "12600",
    currency: "KES",
    status: "PENDING",
    createdAt: "2026-11-26T09:18:00.000Z",
  },
  {
    id: "demo-txn-003",
    reference: "PG-DEMO-2026-0003",
    source: "Sample bank statement",
    amount: "97500",
    currency: "KES",
    status: "UNMATCHED",
    createdAt: "2026-11-25T16:05:00.000Z",
  },
];

const previewResources: Record<string, Record<string, unknown>[]> = {
  reconciliation: [
    { id: "demo-match-001", transaction_id: "demo-txn-001", status: "MATCHED", created_at: previewGeneratedAt },
    { id: "demo-match-002", transaction_id: "demo-txn-003", status: "UNMATCHED", created_at: previewGeneratedAt },
  ],
  discrepancies: [
    {
      id: "demo-discrepancy-003",
      reference: "PG-DEMO-2026-0003",
      type: "AMOUNT_MISMATCH",
      status: "OPEN",
      severity: "HIGH",
      created_at: previewGeneratedAt,
    },
  ],
  risk: [
    { id: "demo-risk-001", transaction_id: "demo-txn-003", risk_level: "HIGH", created_at: previewGeneratedAt },
  ],
  imports: [
    {
      id: "demo-import-001",
      name: "sample-mpesa-november.csv",
      status: "COMPLETED",
      rows_total: 120,
      rows_processed: 118,
      rows_failed: 2,
      created_at: previewGeneratedAt,
    },
  ],
  audit: [
    {
      id: "demo-audit-001",
      action: "transaction.reviewed",
      actor: "sample-admin",
      created_at: previewGeneratedAt,
    },
  ],
};

const previewTrend = Array.from({ length: 30 }, (_, index) => ({
  timestamp: new Date(Date.parse("2026-10-28T00:00:00.000Z") + index * 86_400_000).toISOString(),
  successful: index % 4 === 0 ? 8 : 10,
  failed: index % 7 === 0 ? 1 : 0,
  pending: index % 5 === 0 ? 1 : 0,
}));

function resourceItems(page: string): Record<string, unknown>[] {
  return previewResources[page] ?? [];
}

function previewRows(page: string): Record<string, unknown>[] {
  if (page === "organizations") {
    return [{
      id: previewOrganizationId,
      tenant_id: previewTenantId,
      name: "Local development",
      slug: "local-development",
      status: "active",
      onboarding_method: "development-preview",
      created_at: previewGeneratedAt,
      updated_at: previewGeneratedAt,
    }];
  }

  if (page === "transactions") {
    return previewTransactions.map((transaction) => ({
      id: transaction.id,
      reference: transaction.reference,
      provider_reference: transaction.reference,
      tenant_id: previewTenantId,
      source: transaction.source,
      amount: transaction.amount,
      currency: transaction.currency,
      transaction_date: transaction.createdAt,
      ingested_at: transaction.createdAt,
      status: transaction.status,
    }));
  }

  if (page === "reconciliation") {
    return resourceItems("reconciliation").map((row) => ({
      id: row.id,
      tenant_id: previewTenantId,
      transaction_id: row.transaction_id,
      status: row.status,
      match_score: row.status === "MATCHED" ? "100" : "—",
      processing_latency_ms: "—",
      created_at: row.created_at,
    }));
  }

  if (page === "exceptions") {
    return resourceItems("discrepancies").map((row) => ({
      id: row.id,
      tenant_id: previewTenantId,
      transaction_reference: row.reference,
      category: row.type,
      status: row.status,
      severity: typeof row.severity === "string" ? row.severity.toLowerCase() : "unknown",
      detected_at: row.created_at,
    }));
  }

  if (page === "risk") {
    return resourceItems("risk").map((row) => ({
      id: row.id,
      tenant_id: previewTenantId,
      transaction_id: row.transaction_id,
      risk_score: "—",
      risk_level: row.risk_level,
      action: "Review",
      created_at: row.created_at,
    }));
  }

  if (page === "ingestion") {
    return resourceItems("imports").map((row) => ({
      id: row.id,
      tenant_id: previewTenantId,
      source: row.name,
      file_format: "CSV",
      status: row.status,
      records_received: row.rows_total,
      records_valid: row.rows_processed,
      records_failed: row.rows_failed,
      created_at: row.created_at,
      completed_at: null,
    }));
  }

  return resourceItems("audit").map((row) => ({
    id: row.id,
    tenant_id: previewTenantId,
    event_type: row.action,
    resource_type: typeof row.action === "string" ? row.action.split(".")[0] : "sample",
    resource_id: row.id,
    actor: row.actor,
    created_at: row.created_at,
  }));
}

export function createAdminDevelopmentPreviewOverview(): Overview {
  const successfulTotal = 1034;
  const failedTotal = 84;
  return {
    as_of: previewGeneratedAt,
    data_source: "development_preview_samples",
    organizations: { total: 1, active: 1, pending_onboarding: 0 },
    transactions: {
      total: 1284,
      today: 0,
      recent_30_days: 314,
      successful_total: successfulTotal,
      failed_total: failedTotal,
      amount_by_currency: { KES: "48512640.00", USD: "1950.00" },
      trend: previewTrend,
      payment_methods: { "M-Pesa": 1040, "Bank transfer": 244 },
    },
    reconciliation: { runs: 962 },
    exceptions: { open: 18 },
    risk: { high_or_critical_assessments: 18 },
    ingestion: { failed_jobs: 2 },
  };
}

export function createAdminDevelopmentPreviewPage(
  page: string,
  filters: PreviewFilters,
  offset: number,
): PageResult<Record<string, unknown>> {
  const search = filters.search.trim().toLowerCase();
  const tenant = filters.tenant.trim().toLowerCase();
  const status = filters.status.trim().toLowerCase();
  const severity = filters.severity.trim().toLowerCase();
  const filtered = previewRows(page).filter((row) => {
    if (tenant && String(row.tenant_id ?? "").toLowerCase() !== tenant) return false;
    if (status && String(row.status ?? row.risk_level ?? "").toLowerCase() !== status) return false;
    if (severity && String(row.severity ?? "").toLowerCase() !== severity) return false;
    if (search && !Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(search))) return false;
    return true;
  });

  return {
    items: filtered.slice(offset, offset + pageSize),
    total: filtered.length,
    limit: pageSize,
    offset,
  };
}

export function createAdminDevelopmentPreviewActivity(): PageResult<Record<string, unknown>> {
  return createAdminDevelopmentPreviewPage("activity", { search: "", status: "", tenant: "", severity: "" }, 0);
}

export function createAdminDevelopmentPreviewOrganization(id: string): Record<string, unknown> | null {
  if (id !== previewOrganizationId) return null;
  return {
    id: previewOrganizationId,
    tenant_id: previewTenantId,
    name: "Local development",
    slug: "local-development",
    status: "active",
    onboarding_method: "development-preview",
    created_at: previewGeneratedAt,
    updated_at: previewGeneratedAt,
    activity: {
      transactions: 1284,
      reconciliation_eligible: 962,
      open_discrepancies: 18,
      high_or_critical_risk: 18,
    },
  };
}

export function searchAdminDevelopmentPreview(query: string) {
  const normalized = query.trim().toLowerCase();
  const matches = (page: string) => previewRows(page)
    .filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(normalized)));
  const organizations = matches("organizations").map((row) => ({
    id: String(row.id),
    title: String(row.name),
    subtitle: `Tenant ${String(row.tenant_id)}`,
  }));
  const transactions = matches("transactions").map((row) => ({
    id: String(row.id),
    title: String(row.reference),
    subtitle: `${String(row.amount)} ${String(row.currency)} · ${String(row.status)}`,
  }));
  const exceptions = matches("exceptions").map((row) => ({
    id: String(row.id),
    title: String(row.transaction_reference),
    subtitle: `${String(row.category)} · ${String(row.status)}`,
  }));

  return [
    { type: "organizations", items: organizations },
    { type: "transactions", items: transactions },
    { type: "exceptions", items: exceptions },
  ].filter((group) => group.items.length > 0);
}
