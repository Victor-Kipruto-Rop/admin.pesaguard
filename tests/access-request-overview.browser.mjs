// Run against a local Admin dev/preview server. Every API response is synthetic.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const playwright = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PESAGUARD_CHROMIUM,
  args: ["--no-sandbox"],
});

const overviewPath = "/onboarding/overview";
const queuePath = "/onboarding/access-requests";
const apiPath = "/api/v1/auth/onboarding/admin/assisted-requests";
const timestamp = "2026-12-18T13:32:00Z";
const item = {
  id: "request-1", reference: "PG-ASSIST-2026-0123456789", organization_name: "Acacia Trading",
  full_name: "Amina Test", email: "amina@example.test", request_type: "access_application",
  status: "RECEIVED", created_at: timestamp, updated_at: timestamp, requested_role: "owner",
  assigned_reviewer: null, possible_duplicate: false, duplicate_reference: null,
  duplicate_match_reasons: [], converted: false,
};
const wrong = { ...item, id: "request-2", reference: "PG-ASSIST-2026-9999999999", organization_name: "Wrong request" };
const sample = {
  total: 10, actionable: 7, status_counts: { RECEIVED: 2, CONTACT_PENDING: 1, CONTACTED: 1, IN_PROGRESS: 2, APPROVED: 1, REJECTED: 2, FULFILLED: 1 },
  recent_requests: [item],
  review_workload: {
    unassigned: 3,
    reviewers: [
      { id: "lo", name: "Low load reviewer", email: "low@example.test", open_requests: 1 },
      { id: "hi", name: "High load reviewer", email: "high@example.test", open_requests: 3 },
    ],
  },
  recent_activity: [{ id: "event-1", reference: item.reference, event_type: "request_submitted", actor_user_id: null, actor_name: "System", created_at: timestamp }],
};
const empty = {
  total: 0, actionable: 0, status_counts: {}, recent_requests: [], review_workload: { unassigned: 0, reviewers: [] }, recent_activity: [],
};
const openOverview = (page) => page.goto(origin + overviewPath);
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const queryLog = [];
    let mode = "sample";
    let overviewCalls = 0;
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin && url.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!url.pathname.startsWith("/api/")) {
        return url.origin === origin ? route.continue() : route.abort();
      }
      const path = url.pathname;
      let status = 200;
      let data = {};
      if (path.endsWith("/auth/refresh")) data = { access_token: "fixture", session_id: "session" };
      else if (path.endsWith("/admin/session")) data = { id: "op", username: "Operator", role: "super-admin" };
      else if (path === apiPath + "/overview") {
        assert.equal(route.request().headers().authorization, "Bearer fixture");
        ++overviewCalls;
        if (mode === "loading") await new Promise((resolve) => setTimeout(resolve, 550));
        if (mode === "error") { status = 503; data = { error: "private diagnostics" }; }
        else data = mode === "empty" ? empty : mode === "malformed" ? { ...sample, total: -1 } : sample;
      } else if (path === apiPath) {
        queryLog.push(url.searchParams);
        data = { total: 1, items: [mode === "wrong" ? wrong : item], reviewers: [], status_counts: {} };
      } else if (path === apiPath + "/" + item.id) {
        queryLog.push(path);
        data = { request: { ...item, allowed_transitions: [], details: {}, notifications: [], notification_warnings: [], case: null, organization: null }, events: [] };
      } else if (path.startsWith(apiPath + "/" + wrong.id)) {
        queryLog.push(path);
        status = 404;
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    });
    await openOverview(page);
    const main = page.locator(".access-overview");
    await main.getByRole("heading", { name: "Access request overview" }).waitFor();
    await main.getByRole("link", { name: /Open Acacia Trading/ }).waitFor();
    const openMetric = main.locator(".access-overview__metric").filter({ hasText: "Actionable" });
    assert.equal(await openMetric.locator("dd strong").textContent(), "7");
    assert.equal(await main.getByRole("region", { name: "Reviewer workload" }).locator("li strong").first().textContent(), "High load reviewer");
    assert.equal(await main.getByRole("link", { name: "Contact pending 1" }).count(), 1);
    const outcomes = main.locator("summary").filter({ hasText: "Closed outcomes" });
    assert.equal(await main.getByRole("link", { name: "Rejected 2" }).count(), 0);
    await outcomes.focus();
    await outcomes.press("Enter");
    await main.getByRole("link", { name: "Rejected 2" }).waitFor();
    await outcomes.press("Enter");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (process.env.PESAGUARD_OVERVIEW_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.PESAGUARD_OVERVIEW_SCREENSHOT_DIR}/access-overview-${width}.png`, fullPage: true });
    }

    const prior = overviewCalls;
    await main.getByRole("button", { name: "Refresh", exact: true }).click();
    await main.getByRole("link", { name: /Open Acacia Trading/ }).waitFor();
    assert.ok(overviewCalls > prior);

    await main.getByRole("link", { name: /Open Acacia Trading/ }).click();
    await page.waitForURL((url) => url.pathname === queuePath && url.searchParams.get("reference") === item.reference);
    await page.getByRole("heading", { name: item.organization_name, exact: true }).waitFor();
    assert.ok(queryLog.some((entry) => entry instanceof URLSearchParams && entry.get("reference") === item.reference));
    assert.ok(queryLog.includes(apiPath + "/" + item.id));

    await openOverview(page);
    await main.getByRole("link", { name: "Contact pending 1" }).click();
    await page.waitForURL((url) => url.pathname === queuePath && url.searchParams.get("status") === "CONTACT_PENDING");
    await page.getByRole("heading", { name: "Request queue" }).waitFor();
    assert.equal(await page.getByLabel("Request status").inputValue(), "CONTACT_PENDING");
    assert.ok(queryLog.some((entry) => entry instanceof URLSearchParams && entry.get("status") === "CONTACT_PENDING"));

    if (width === 1440) {
      mode = "wrong";
      await openOverview(page);
      await main.getByRole("region", { name: "Recent activity" }).getByRole("link", { name: item.reference }).click();
      await page.getByRole("alert").filter({ hasText: "No other request was opened" }).waitFor();
      assert.ok(!queryLog.includes(apiPath + "/" + wrong.id));

      mode = "loading";
      await openOverview(page);
      await main.getByRole("status").filter({ hasText: "Loading onboarding overview" }).waitFor();
      await main.getByRole("link", { name: /Open Acacia Trading/ }).waitFor();

      mode = "error";
      await openOverview(page);
      await main.getByRole("alert").filter({ hasText: "temporarily unavailable" }).waitFor();
      assert.equal(await main.getByText("At a glance").count(), 0);
      assert.equal(await main.getByText("private diagnostics").count(), 0);
      mode = "empty";
      await main.getByRole("button", { name: "Try again" }).click();
      await main.getByText("No access requests have been submitted.").waitFor();
      await main.getByText("No active reviewer assignments.").waitFor();
      await main.getByText("No request activity has been recorded.").waitFor();

      mode = "malformed";
      await openOverview(page);
      await main.getByRole("alert").filter({ hasText: "invalid response" }).waitFor();
      assert.equal(await main.getByText("At a glance").count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Admin onboarding overview: 320/768/1440 px, refresh, exact record links, status filters, loading, errors, and empty data passed.");
} finally {
  await browser.close();
}
