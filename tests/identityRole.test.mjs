import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/identityRole.ts", import.meta.url), "utf8");
const module = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace('from "./api"', 'from "data:text/javascript,export class AdminApiError extends Error { constructor(message, status) { super(message); this.status = status; } }"');
const identityRole = await import(`data:text/javascript;base64,${Buffer.from(module).toString("base64")}`);

test("Control Centre accepts only the canonical Super Admin role from API identity", () => {
  assert.deepEqual(identityRole.parseControlCentreIdentity({
    id: "platform-user",
    username: "operator@pesaguard.co.ke",
    role: "super-admin",
  }), {
    id: "platform-user",
    username: "operator@pesaguard.co.ke",
    role: "super-admin",
  });

  for (const role of ["owner", "analyst", "auditor", "platform-admin", "admin"]) {
    assert.throws(() => identityRole.parseControlCentreIdentity({
      id: "tenant-user",
      username: "user@example.invalid",
      role,
    }), { status: 403 });
  }
});
