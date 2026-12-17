import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function contract(name) {
  const source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const row = { id: "o", tenant_id: "t", name: "Workspace", status: "pending_approval" };
const user = { id: "u", tenant_id: "t", username: "Operator", roles: ["owner"], status: "active" };

test("Pending Tenants validates all Core stages and rejects legacy or mismatched filters", async () => {
  const { assertOrganizationDirectory } = await contract("organizationContract");
  for (const status of ["pending", "pending_verification", "pending_approval", "pending_provisioning"]) {
    assert.doesNotThrow(() => assertOrganizationDirectory({ items: [{ ...row, status }], status_filter: "pending" }, "pending"));
  }
  assert.doesNotThrow(() => assertOrganizationDirectory({ items: [], status_filter: "pending" }, "pending"));
  assert.throws(() => assertOrganizationDirectory({ items: [] }, "pending"), /API release/);
  assert.throws(() => assertOrganizationDirectory({ items: [{ ...row, status: "active" }], status_filter: "pending" }, "pending"), /outside/);
  assert.throws(() => assertOrganizationDirectory({ items: [row] }, "active"), /outside/);
});

test("organization detail only accepts the requested persisted organization and valid counts", async () => {
  const { parseOrganizationDetail } = await contract("organizationContract");
  const detail = { ...row, activity: { transactions: 2 } };
  assert.equal(parseOrganizationDetail(detail, "o"), detail);
  assert.throws(() => parseOrganizationDetail(detail, "different-organization"));
  assert.throws(() => parseOrganizationDetail({ ...detail, tenant_id: "" }, "o"));
  assert.throws(() => parseOrganizationDetail({ ...detail, activity: { transactions: "2" } }, "o"));
});

test("account actions match existing Core transitions and protect operator accounts in the UI", async () => {
  const { availableAccountActions } = await contract("userManagementContract");
  assert.deepEqual(availableAccountActions(user, "another"), ["suspend", "disable"]);
  assert.deepEqual(availableAccountActions({ ...user, status: "deletion_pending" }, "another"), ["restore"]);
  for (const status of ["deleted", "pending_verification", "unknown"]) {
    assert.deepEqual(availableAccountActions({ ...user, status }, "another"), []);
  }
  assert.deepEqual(availableAccountActions({ ...user, roles: ["super-admin"] }, "another"), []);
  assert.deepEqual(availableAccountActions(user, "u"), []);
});

test("account receipt must match Core's nested envelope, target and resulting status", async () => {
  const { assertAccountTransitionReceipt } = await contract("userManagementContract");
  const result = { status: "success", data: { status: "disabled", user_id: "u", email_status: "queued" } };
  assert.doesNotThrow(() => assertAccountTransitionReceipt(result, user, "disable"));
  assert.throws(() => assertAccountTransitionReceipt({ status: "success" }, user, "disable"));
  assert.throws(() => assertAccountTransitionReceipt(result, user, "restore"));
  assert.throws(() => assertAccountTransitionReceipt(result, { ...user, id: "other" }, "disable"));
});
