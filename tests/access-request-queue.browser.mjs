// Local Admin UI regression. No production network or customer information is used.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const modulePath = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const api = "/api/v1/auth/onboarding/admin/assisted-requests";
const url = origin + "/onboarding/access-requests";
const stamp = "2026-12-18T12:45:00Z";
const first = {
  id: "fixture-a", reference: "PG-ASSIST-2026-AAAA111111", full_name: "Test Applicant",
  email: "first@example.test", phone: "+254700000000", organization_name: "Acacia Trading",
  request_type: "access_application", possible_duplicate: true, duplicate_reference: "PG-ASSIST-2026-CCCC333333",
  duplicate_match_reasons: ["organization_name"], status: "RECEIVED", created_at: stamp, updated_at: stamp,
  converted: false, requested_role: "owner", assigned_reviewer: null,
};
const second = {
  ...first, id: "fixture-b", reference: "PG-ASSIST-2026-BBBB222222", email: "second@example.test",
  full_name: "Second Applicant", organization_name: "Baobab Traders", status: "APPROVED",
  request_type: "assisted_onboarding", possible_duplicate: false, duplicate_reference: null, duplicate_match_reasons: [],
};
const detail = (item) => ({
  request: {
    ...item, allowed_transitions: ["IN_PROGRESS", "APPROVED"], customer_visible_update: null,
    details: item.id === first.id
      ? { county: "Nairobi", intake_version: "unified_v1", certificate: { file_name: "registration.pdf", review_status: "pending_review" } }
      : { county: "Nakuru" },
    notifications: [], notification_warnings: [], case: null, organization: null,
  },
  events: [{ id: "event-1", event_type: "request_submitted", details: {}, actor_user_id: null, created_at: stamp }],
});
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
    const requests = [], detailRequests = [], errors = [];
    let mismatch = false, updates = 0, failDetail = false;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request();
      const target = new URL(request.url());
      if (target.origin !== origin && target.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!target.pathname.startsWith("/api/")) return target.origin === origin ? route.continue() : route.abort();
      let data = {}, status = 200;
      const path = target.pathname;
      if (path.endsWith("/auth/refresh")) data = { access_token: "fixture", session_id: "session" };
      else if (path.endsWith("/admin/session")) data = { id: "op", username: "Test operator", role: "super-admin" };
      else if (path === api) {
        const query = target.searchParams;
        requests.push(query);
        const ref = query.get("reference");
        const items = ref ? [first, second].filter((item) => item.reference === ref)
          : query.get("request_type") === "assisted_onboarding" || query.get("offset") === "25" ? [second] : [first, second];
        data = { items, total: ref ? items.length : 26, reviewers: [], status_counts: {} };
      } else if (path === api + "/" + first.id || path === api + "/" + second.id) {
        assert.equal(request.headers().authorization, "Bearer fixture");
        if (request.method() === "PATCH") {
          assert.equal(path, api + "/" + first.id);
          assert.ok(request.headers()["idempotency-key"]);
          assert.deepEqual(request.postDataJSON(), { status: "IN_PROGRESS" });
          updates++;
          data = { notification_queued: true };
        } else {
          detailRequests.push(path);
          if (failDetail) status = 503;
          else data = detail(mismatch ? first : path.endsWith(first.id) ? first : second);
        }
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    });

    await page.goto(url);
    const a = page.getByRole("button", { name: /View Acacia Trading/ });
    const b = page.getByRole("button", { name: /View Baobab Traders/ });
    await a.waitFor();
    assert.equal(await page.getByRole("list", { name: "Access requests" }).getByRole("listitem").count(), 2);
    assert.deepEqual(detailRequests, [], "detail must not load on plain list visits");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const screenshotDir = process.env.PESAGUARD_QUEUE_SCREENSHOT_DIR;
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/access-queue-${width}.png` });

    await a.focus();
    await a.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: first.organization_name }).waitFor();
    await dialog.getByRole("heading", { name: "Registration certificate" }).waitFor();
    assert.deepEqual(detailRequests, [api + "/" + first.id]);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Close request details");
    assert.equal(await dialog.evaluate((node) => getComputedStyle(node).animationName), width === 320 ? "none" : "request-dialog-enter");
    assert.ok(await dialog.evaluate((node) => node.querySelector(".access-request-dialog__scroll").scrollWidth <= node.clientWidth));
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/access-request-dialog-${width}.png`, animations: "disabled" });

    await dialog.getByRole("button", { name: "Activity & notes" }).click();
    await dialog.getByLabel("Private administrative note").waitFor();
    assert.equal(await dialog.getByRole("heading", { name: "Registration certificate" }).count(), 0);
    await dialog.getByRole("button", { name: "Review & decisions" }).click();
    await dialog.getByLabel("Change request status").waitFor();

    if (width === 1440) {
      await dialog.getByLabel("Change request status").selectOption("IN_PROGRESS");
      await dialog.getByRole("button", { name: "Save request update" }).click();
      await dialog.getByRole("list", { name: "Notifications" }).getByText(/final delivery is not confirmed/).waitFor();
      await dialog.getByLabel("Change request status").waitFor();
      assert.equal(updates, 1);
    }

    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("View Acacia Trading"));
    assert.equal(await dialog.count(), 0);
    await b.click();
    await dialog.getByRole("heading", { name: second.organization_name }).waitFor();
    await dialog.getByText("Nakuru", { exact: true }).waitFor();
    assert.equal(await dialog.getByRole("heading", { name: "Registration certificate" }).count(), 0);
    await dialog.getByRole("button", { name: "Workspace", exact: true }).click();
    await dialog.getByRole("button", { name: "Convert approved request" }).waitFor();
    await dialog.getByRole("button", { name: "Close request details" }).click();

    if (width === 1440) {
      mismatch = true;
      await b.click();
      await dialog.getByRole("alert").filter({ hasText: "different request" }).waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Review & decisions" }).count(), 0);
      mismatch = false;
      await dialog.getByRole("button", { name: "Reload details" }).click();
      await dialog.getByText("Nakuru", { exact: true }).waitFor();
      await dialog.getByRole("button", { name: "Close request details" }).click();

      failDetail = true;
      await a.click();
      await dialog.getByRole("button", { name: "Reload details" }).waitFor();
      failDetail = false;
      await dialog.getByRole("button", { name: "Reload details" }).click();
      await dialog.getByRole("heading", { name: "Registration certificate" }).waitFor();
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Next request page" }).click();
      await page.getByText("26–26 of 26", { exact: true }).waitFor();
      assert.ok(requests.some((query) => query.get("offset") === "25"));
      await page.getByRole("button", { name: "Previous request page" }).click();
      await a.waitFor();

      const advanced = page.locator(".access-request-queue__advanced");
      await advanced.locator("summary").click();
      assert.ok(await advanced.evaluate((element) => element.open));
      await advanced.locator("label").filter({ hasText: "Requested role" }).locator("select").selectOption("owner");
      await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).searchParams.get("requested_role") === "owner"),
        advanced.getByRole("button", { name: "Apply advanced filters" }).click(),
      ]);
      await page.locator("summary").filter({ hasText: "1 active" }).waitFor();
      assert.ok(requests.some((query) => query.get("requested_role") === "owner"));
      await page.getByRole("button", { name: "Clear filters" }).click();
      await a.waitFor();

      await page.goto(origin + "/onboarding/assisted");
      await page.getByRole("heading", { name: "Assisted request queue" }).waitFor();
      await b.waitFor();
      assert.ok(requests.some((query) => query.get("request_type") === "assisted_onboarding"));
      await page.locator(".access-request-queue__advanced summary").click();
      assert.equal(await page.getByLabel("Request type", { exact: true }).count(), 0);
      await b.click();
      await dialog.getByRole("heading", { name: second.organization_name }).waitFor();
      await dialog.getByText("Nakuru", { exact: true }).waitFor();
      await dialog.getByRole("button", { name: "Close request details" }).click();

      await page.goto(`${url}?reference=${first.reference}`);
      await dialog.getByRole("heading", { name: first.organization_name }).waitFor();
      await dialog.getByRole("heading", { name: "Registration certificate" }).waitFor();
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Access Requests: 320/768/1440 px, keyboard and reduced motion, scoped details, tabs, in-dialog toast, exact link, retries, filters, pages passed.");
} finally {
  await browser.close();
}
