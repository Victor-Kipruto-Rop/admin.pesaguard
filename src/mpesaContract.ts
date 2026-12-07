export interface MpesaService {
  code: string; enabled: boolean; configuration_status: string; authorization_status: string;
  verification_status: string; operational_status: string; last_verified_at: string | null; last_callback_at: string | null;
}
export interface MpesaConnection {
  id: string; tenant_id: string; organization_id: string; organization_name: string;
  environment: "sandbox" | "production"; account_type: string; shortcode_masked: string;
  status: string; credential_version: number; credentials: Record<string, boolean>;
  connection_status: string; connection_checked_at: string | null; health_status: string; updated_at: string | null;
  services: MpesaService[];
  callbacks: Array<{ id: string; service_code: string; callback_type: string; status: string; last_received_at: string | null }>;
}
export interface MpesaPage { items: MpesaConnection[]; total: number; limit: number; offset: number }
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function date(value: unknown): boolean { return value === null || typeof value === "string" && Number.isFinite(Date.parse(value)); }
function strings(value: Record<string, unknown>, keys: string[]): boolean { return keys.every(key => typeof value[key] === "string"); }
function count(value: unknown): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0; }
export function parseMpesaPage(raw: unknown): MpesaPage {
  if (!object(raw) || !Array.isArray(raw.items) || !count(raw.total) || !count(raw.limit) || raw.limit < 1 || !count(raw.offset)
    || raw.items.length > raw.limit || raw.items.length > raw.total || !raw.items.every(row => object(row)
      && strings(row, ["id", "tenant_id", "organization_id", "organization_name", "account_type", "shortcode_masked", "status", "connection_status", "health_status"])
      && ["sandbox", "production"].includes(String(row.environment)) && count(row.credential_version)
      && date(row.updated_at) && date(row.connection_checked_at) && object(row.credentials)
      && ["consumer_key", "consumer_secret", "callback_secret"].every(key => typeof (row.credentials as Record<string, unknown>)[key] === "boolean")
      && Array.isArray(row.services) && row.services.every(service => object(service)
        && strings(service, ["code", "configuration_status", "authorization_status", "verification_status", "operational_status"])
        && typeof service.enabled === "boolean" && date(service.last_verified_at) && date(service.last_callback_at))
      && Array.isArray(row.callbacks) && row.callbacks.every(callback => object(callback)
        && strings(callback, ["id", "service_code", "callback_type", "status"]) && date(callback.last_received_at)))) {
    throw new Error("Invalid M-Pesa inventory response");
  }
  return raw as unknown as MpesaPage;
}
