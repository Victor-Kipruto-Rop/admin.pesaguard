const pendingStatuses = new Set(["pending", "pending_verification", "pending_approval", "pending_provisioning"]);

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function isOrganizationRow(value: unknown): value is Record<string, unknown> {
  return record(value)
    && [value.id, value.tenant_id, value.name, value.status].every((field) => typeof field === "string" && field.trim().length > 0);
}

export function assertOrganizationDirectory(value: unknown, status?: string): void {
  if (!record(value) || !Array.isArray(value.items) || !value.items.every(isOrganizationRow)) {
    throw new Error("The API returned an invalid organization directory.");
  }
  if (status === "pending" && value.status_filter !== "pending") {
    throw new Error("This API release does not support the Pending Tenants view. Deploy the matching Core API update and try again.");
  }
  if (status && value.items.some((item) => {
    const actual = String(item.status).trim().toLowerCase();
    return status === "pending" ? !pendingStatuses.has(actual) : actual !== status;
  })) {
    throw new Error("The API returned an organization outside the requested status filter.");
  }
}

export function parseOrganizationDetail(value: unknown, expectedId: string): Record<string, unknown> {
  if (!isOrganizationRow(value) || value.id !== expectedId || !record(value.activity)
    || !Object.values(value.activity).every((count) => typeof count === "number" && Number.isSafeInteger(count) && count >= 0)) {
    throw new Error("The API returned an invalid organization response.");
  }
  return value;
}
