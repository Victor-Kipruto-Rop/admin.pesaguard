import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/adminNavigation.ts", import.meta.url), "utf8");
const moduleText = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { meetingLinkForAdmin } = await import(`data:text/javascript;base64,${Buffer.from(moduleText).toString("base64")}`);

test("meeting links do not expose sibling PesaGuard sites or untrusted schemes", () => {
  for (const link of [
    null, "", "https://app.pesaguard.co.ke/onboarding", "https://www.pesaguard.co.ke/contact",
    "https://developers.pesaguard.co.ke/", "https://docs.pesaguard.co.ke/", "https://staging-app.pesaguard.co.ke/",
    "https://pesaguard.co.ke/", "https://APP.PESAGUARD.CO.KE./", "http://meet.example.test/abc",
    "https://user:secret@meet.example.test/", "javascript:void(0)", "/relative/",
  ]) assert.equal(meetingLinkForAdmin(link), null);
  assert.equal(meetingLinkForAdmin("https://meet.example.test/verified"), "https://meet.example.test/verified");
  assert.equal(meetingLinkForAdmin("https://admin.pesaguard.co.ke/onboarding"), "https://admin.pesaguard.co.ke/onboarding");
});
