import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function contract(name) {
  const source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

test("processing metrics preserve exact latency strings and reject malformed counts", async () => {
  const { parsePerformance } = await contract("performanceContract");
  const sample = { as_of: "2026-12-07T12:00:00Z", window_start: "2026-12-01T00:00:00Z", days: 7,
    reconciliation: { records: 1, average_ms: "0.100", maximum_ms: "0.100", outcomes: { MATCHED: 1 } }, imports: {} };
  assert.equal(parsePerformance(sample).reconciliation.average_ms, "0.100");
  assert.throws(() => parsePerformance({ ...sample, days: 0 }));
  assert.throws(() => parsePerformance({ ...sample, imports: { failed: -1 } }));
  assert.throws(() => parsePerformance({ ...sample, reconciliation: { ...sample.reconciliation, average_ms: 0.1 } }));
});

test("user directory rejects missing verification flags and invalid pagination", async () => {
  const { parseUserDirectory } = await contract("userManagementContract");
  const sample = { items: [{ id: "u", tenant_id: "t", username: "User", email: null, status: "active", roles: ["owner"],
    email_verified: true, onboarding_completed: false, mfa_enabled: false, created_at: "2026-12-07T12:00:00Z" }], total: 1, limit: 25, offset: 0 };
  assert.equal(parseUserDirectory(sample).items[0].onboarding_completed, false);
  assert.throws(() => parseUserDirectory({ ...sample, total: "1" }));
  assert.throws(() => parseUserDirectory({ ...sample, items: [{ ...sample.items[0], email_verified: undefined }] }));
});

test("overview amounts preserve large decimals exactly and reject numeric provider amounts", async () => {
  const { parseOptionalAmounts } = await contract("moneyContract");
  assert.deepEqual(parseOptionalAmounts({ KES: "9007199254740993.01", USD: "0.10" }), { KES: "9007199254740993.01", USD: "0.10" });
  assert.throws(() => parseOptionalAmounts({ KES: 0.1 }));
  assert.throws(() => parseOptionalAmounts({ invalid: "1.00" }));
});

test("M-Pesa inventory rejects malformed credential flags and service states", async () => {
  const { parseMpesaPage } = await contract("mpesaContract");
  const item = { id: "i", tenant_id: "t", organization_id: "o", organization_name: "Business", environment: "sandbox", account_type: "PAYBILL", shortcode_masked: "••••56", status: "configured", credential_version: 1,
    credentials: { consumer_key: true, consumer_secret: false, callback_secret: false }, connection_status: "unknown", connection_checked_at: null, health_status: "unknown", updated_at: null, services: [], callbacks: [] };
  const page = { items: [item], total: 1, limit: 25, offset: 0 };
  assert.equal(parseMpesaPage(page).items[0].credentials.consumer_key, true);
  assert.throws(() => parseMpesaPage({ ...page, items: [{ ...item, credentials: { consumer_key: "secret" } }] }));
  assert.throws(() => parseMpesaPage({ ...page, items: [{ ...item, services: [{ code: "C2B", enabled: "false" }] }] }));
  assert.throws(() => parseMpesaPage({ ...page, items: [{ ...item, connection_checked_at: "yesterday" }] }));
});

test("notification outcomes reject malformed records instead of displaying an empty success", async () => {
  const { parseOutcomes } = await contract("notificationContract");
  const row = { notification_id: "n", notification_type: null, recipient: "m***@example.test", tenant_id: "t", created_at: "2026-12-07T12:00:00Z", attempt_count: 2, provider_outcome: "outcome_unknown", provider_status: "pending", provider_message_id: null, reconciliation_status: "unresolved", age_seconds: 300 };
  assert.deepEqual(parseOutcomes({ items: [row] }), [row]);
  assert.deepEqual(parseOutcomes({ items: [] }), []);
  assert.throws(() => parseOutcomes({}));
  assert.throws(() => parseOutcomes({ items: [{ ...row, attempt_count: -1 }] }));
  assert.throws(() => parseOutcomes({ items: [{ ...row, recipient: {} }] }));
});
