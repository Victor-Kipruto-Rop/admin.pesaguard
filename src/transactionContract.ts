export interface TransactionRecord {
  id: string; reference: string; provider_reference: string; tenant_id: string; source: string;
  channel: string; amount: string; currency: string; status: string; ingested_at: string | null;
}
export interface TransactionDetail extends TransactionRecord {
  organization_id: string; lifecycle_stage: string; version: number; history_limit: number;
  events: Array<{ id: string; event_type: string; from_state: string | null; to_state: string; created_at: string | null }>;
}
export interface TransactionPage { items: TransactionRecord[]; total: number; limit: number; offset: number }
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function date(value: unknown): boolean { return value === null || typeof value === "string" && Number.isFinite(Date.parse(value)); }
function count(value: unknown): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0; }
function record(value: unknown): boolean {
  return object(value) && ["id", "reference", "provider_reference", "tenant_id", "source", "channel", "status"].every(key => typeof value[key] === "string")
    && typeof value.amount === "string" && /^\d+\.\d{2}$/.test(value.amount)
    && typeof value.currency === "string" && /^[A-Z]{3}$/.test(value.currency) && date(value.ingested_at);
}
export function parseTransactions(raw: unknown): TransactionPage {
  if (!object(raw) || !Array.isArray(raw.items) || !raw.items.every(record) || !count(raw.total) || !count(raw.limit) || raw.limit < 1 || !count(raw.offset)
    || raw.items.length > raw.limit || raw.items.length > raw.total) throw new Error("Invalid transaction register");
  return raw as unknown as TransactionPage;
}
export function parseTransaction(raw: unknown): TransactionDetail {
  if (!record(raw) || !object(raw) || typeof raw.organization_id !== "string" || typeof raw.lifecycle_stage !== "string"
    || !count(raw.version) || !count(raw.history_limit) || !Array.isArray(raw.events)
    || !raw.events.every(event => object(event) && ["id", "event_type", "to_state"].every(key => typeof event[key] === "string")
      && (event.from_state === null || typeof event.from_state === "string") && date(event.created_at))) throw new Error("Invalid transaction detail");
  return raw as unknown as TransactionDetail;
}
