export type OutcomeRow = {
  notification_id: string;
  notification_type: string | null;
  recipient: string;
  tenant_id: string;
  created_at: string;
  attempt_count: number;
  provider_outcome: string;
  provider_status: string;
  provider_message_id: string | null;
  reconciliation_status: string;
  age_seconds: number;
};

export function parseOutcomes(raw: unknown): OutcomeRow[] {
  if (!raw || typeof raw !== "object" || !("items" in raw) || !Array.isArray(raw.items)) throw new Error("Invalid notification response");
  return raw.items.map((item: unknown) => {
    if (!item || typeof item !== "object") throw new Error("Invalid notification record");
    const row = item as Record<string, unknown>;
    for (const key of ["notification_id", "recipient", "tenant_id", "created_at", "provider_outcome", "provider_status", "reconciliation_status"]) {
      if (typeof row[key] !== "string") throw new Error("Invalid notification field");
    }
    for (const key of ["notification_type", "provider_message_id"]) {
      if (row[key] !== null && typeof row[key] !== "string") throw new Error("Invalid notification field");
    }
    for (const key of ["attempt_count", "age_seconds"]) {
      if (!Number.isSafeInteger(row[key]) || (row[key] as number) < 0) throw new Error("Invalid notification count");
    }
    return row as OutcomeRow;
  });
}
