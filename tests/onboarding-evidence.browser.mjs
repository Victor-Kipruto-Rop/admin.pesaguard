// Local Admin evidence queue. All organizations, files, sessions, and decisions are synthetic.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const modulePath = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const prefix = "/api/v1/auth/onboarding/admin";
const stamp = "2026-12-18T12:45:00Z";
const file = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/jFcAAAAASUVORK5CYII=", "base64");
const first = {
  id: "doc-a", tenant_id: "tenant-a", organization_id: "org-a", organization_name: "Acacia Trading",
  uploaded_by_user_id: "user-a", document_type: "incorporation_certificate", version: 1, file_name: "acacia.png",
  content_type: "image/png", size_bytes: file.length, content_sha256: "b".repeat(64),
  verification_status: "SUBMITTED", rejection_reason: null, uploaded_at: stamp,
};
const second = {
  ...first, id: "doc-b", tenant_id: "tenant-b", organization_id: "org-b", organization_name: "Baobab Traders",
  file_name: "baobab.png", verification_status: "REUPLOAD_REQUIRED",
};
const verification = {
  id: "review-a", tenant_id: "tenant-a", organization_id: "org-a", submission_id: "sub-a",
  status: "SUBMITTED", requirements: [first.document_type], customer_message: "Provide an updated certificate.",
  requested_at: stamp, submitted_at: stamp, reviewed_at: null, reviewer_user_id: null,
  application_reference: "APP-EVIDENCE-001", application_status: "UNDER_REVIEW",
  organization_name: first.organization_name, onboarding_method: "assisted_onboarding",
};
const waitForFocus = (page, id) => page.waitForFunction((value) => document.activeElement?.id === value, id);
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
    const errors = [], downloaded = [], decisions = [];
    let verified = false, wantedOffset = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request();
      const target = new URL(request.url());
      if (target.protocol === "blob:") return route.continue();
      if (target.origin !== origin && target.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!target.pathname.startsWith("/api/")) return target.origin === origin ? route.continue() : route.abort();
      const path = target.pathname;
      let status = 200, data = {};
      if (path.endsWith("/auth/refresh")) data = { access_token: "fixture", session_id: "session" };
      else if (path.endsWith("/admin/session")) data = { id: "op", username: "Test operator", role: "super-admin" };
      else if (path === prefix + "/document-reviews") {
        wantedOffset = Number(target.searchParams.get("offset"));
        data = { items: wantedOffset === 0 ? [first, second] : [second], total: 26, limit: 25, offset: wantedOffset };
      } else if (path === prefix + "/verification-requests") {
        data = { items: [{ ...verification, documents: [{ ...first, verification_status: verified ? "VERIFIED" : "SUBMITTED" }] }], total: 1, limit: 25, offset: 0 };
      } else if (path === prefix + "/organizations/org-a/documents/doc-a/download") {
        assert.equal(request.headers().authorization, "Bearer fixture");
        downloaded.push(path);
        return route.fulfill({ status: 200, headers: { "Content-Type": "image/png", "Cache-Control": "no-store" }, body: file });
      } else if (path === prefix + "/documents/doc-a/review") {
        assert.equal(request.method(), "POST");
        assert.ok(request.headers()["idempotency-key"]);
        decisions.push(request.postDataJSON());
        verified = true;
        data = { status: "VERIFIED" };
      } else if (path === prefix + "/verification-requests/review-a/review") {
        decisions.push(request.postDataJSON());
        data = { status: "SATISFIED" };
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    });
    await page.goto(origin + "/onboarding/evidence");
    const firstView = page.getByRole("button", { name: /View evidence acacia\.png/ });
    const secondView = page.getByRole("button", { name: /View evidence baobab\.png/ });
    await firstView.waitFor();
    assert.equal(await page.getByRole("list", { name: "Submitted evidence" }).getByRole("listitem").count(), 2);
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const screenshotDir = process.env.PESAGUARD_EVIDENCE_SCREENSHOT_DIR;
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/evidence-queue-${width}.png` });
    await firstView.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: first.file_name }).waitFor();
    assert.ok(await dialog.evaluate((node) => node.querySelector(".access-request-dialog__scroll").scrollWidth <= node.clientWidth));
    assert.equal(await dialog.evaluate((node) => getComputedStyle(node).animationName), width === 320 ? "none" : "request-dialog-enter");
    const saveDocument = dialog.getByRole("button", { name: "Save document decision" });
    await dialog.getByLabel(/Reason shown to the applicant/).fill("The verified record matches.");
    assert.ok(await saveDocument.isDisabled());
    assert.deepEqual(downloaded, []);
    await dialog.getByRole("button", { name: "Load secure preview" }).click();
    await dialog.getByRole("img", { name: "Preview of acacia.png" }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll("dialog button")].some((button) => button.textContent.includes("Save document decision") && !button.disabled));
    assert.equal(downloaded.length, 1);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/evidence-detail-${width}.png`, animations: "disabled" });
    if (width === 1440) {
      await saveDocument.click();
      await dialog.waitFor({ state: "detached" });
      assert.deepEqual(decisions[0], { decision: "verify", reason: "The verified record matches." });
    } else {
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await waitForFocus(page, "evidence-view-doc-a");
    }

    await secondView.click();
    await dialog.getByRole("heading", { name: second.file_name }).waitFor();
    assert.equal(await dialog.getByRole("img", { name: /Preview/ }).count(), 0);
    assert.equal(await dialog.getByRole("button", { name: "Save document decision" }).count(), 0);
    await dialog.getByRole("button", { name: "Close evidence details" }).click();
    await page.getByRole("button", { name: "Next review page" }).click();
    await secondView.waitFor();
    assert.equal(wantedOffset, 25);
    await page.getByRole("button", { name: "Previous review page" }).click();
    await firstView.waitFor();
    assert.equal(wantedOffset, 0);

    await page.getByRole("button", { name: "Further verification", exact: true }).click();
    const requestView = page.getByRole("button", { name: /View verification APP-EVIDENCE-001/ });
    await requestView.click();
    await dialog.getByRole("heading", { name: first.organization_name }).waitFor();
    await dialog.getByText(verification.customer_message).waitFor();
    await dialog.getByRole("combobox").selectOption("satisfied");
    await dialog.getByLabel(/Reason shown to the applicant/).fill("All required evidence was reviewed.");
    const saveReview = dialog.getByRole("button", { name: "Save verification decision" });
    if (verified) {
      assert.ok(await saveReview.isEnabled());
      await saveReview.click();
      await dialog.waitFor({ state: "detached" });
      assert.deepEqual(decisions[1], { decision: "satisfied", reason: "All required evidence was reviewed." });
    } else {
      assert.ok(await saveReview.isDisabled());
      assert.deepEqual(decisions, []);
      await page.keyboard.press("Escape");
      await waitForFocus(page, "verification-view-review-a");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Evidence queues: 320/768/1440 px, drawers, focus, pagination, secure preview, review checks and scoped synthetic decisions passed.");
} finally {
  await browser.close();
}
