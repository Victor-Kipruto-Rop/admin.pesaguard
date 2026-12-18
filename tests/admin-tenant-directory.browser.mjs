// All data and lifecycle requests in this test are fixtures.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const modulePath = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const stamp = "2026-12-18T14:12:00Z";
const tenants = [
  { id: "org-a", tenant_id: "tenant-a", name: "Acacia Trading", status: "active", slug: "acacia", onboarding_method: "self_service", created_at: stamp, updated_at: stamp },
  { id: "org-p", tenant_id: "tenant-p", name: "Pine Finance", status: "pending_verification", slug: "pine", onboarding_method: "assisted", created_at: stamp, updated_at: stamp },
  { id: "org-s", tenant_id: "tenant-s", name: "Sage SACCO", status: "suspended", slug: "sage", onboarding_method: "self_service", created_at: stamp, updated_at: stamp },
];
const path = "/api/v1/admin/organizations";
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 920 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
    let wrongTenant = false, legacyPending = false, detailCalls = 0, updates = 0;
    const errors = [], queries = [];
    const records = tenants.map((item) => ({ ...item }));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request(), url = new URL(request.url()), target = url.pathname;
      if (url.origin !== origin && url.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!target.startsWith("/api/")) return url.origin === origin ? route.continue() : route.abort();
      let data = {}, status = 200;
      if (target.endsWith("/auth/refresh")) data = { access_token: "fixture", session_id: "session" };
      else if (target.endsWith("/admin/session")) data = { id: "op", username: "Test operator", role: "super-admin" };
      else if (target === path) {
        assert.equal(request.headers().authorization, "Bearer fixture");
        queries.push(url.searchParams);
        const filter = url.searchParams.get("status");
        const search = url.searchParams.get("search");
        const offset = Number(url.searchParams.get("offset"));
        let items = records.filter((item) =>
          (!filter || (filter === "pending" ? item.status.startsWith("pending") : item.status === filter))
          && (!search || item.name.toLowerCase().includes(search.toLowerCase())),
        );
        const total = !filter && !search ? 26 : items.length;
        if (offset === 25) items = [records[2]];
        data = { items, total, limit: 25, offset, ...(!legacyPending ? { status_filter: filter } : {}) };
      } else if (target.startsWith(path + "/")) {
        assert.equal(request.headers().authorization, "Bearer fixture");
        const item = records.find((row) => row.id === target.split("/").at(-1));
        if (!item) status = 404;
        else {
          detailCalls++;
          data = { ...item, tenant_id: wrongTenant ? "tenant-other" : item.tenant_id, activity: { transactions: 5, open_exceptions: 1 } };
        }
      } else if (target === "/api/v1/auth/onboarding/admin/organizations/org-a/lifecycle") {
        assert.equal(request.method(), "POST");
        assert.ok(request.headers()["idempotency-key"]);
        assert.deepEqual(request.postDataJSON(), { action: "suspend", reason: "Synthetic lifecycle check", confirmation: "SUSPEND org-a" });
        records[0].status = "suspended";
        data = { organization_id: "org-a", status: "suspended", email_notification_status: "queued" };
        updates++;
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    });

    await page.goto(origin + "/organizations");
    const viewAcacia = page.getByRole("button", { name: /View Acacia Trading/ });
    await viewAcacia.waitFor();
    assert.equal(detailCalls, 0);
    assert.equal(await page.getByRole("list", { name: "Tenant organizations" }).getByRole("listitem").count(), 3);
    const tabs = page.getByRole("navigation", { name: "Tenant directory views" });
    assert.equal(await tabs.getByRole("button", { name: "All Tenants" }).getAttribute("aria-current"), "page");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (process.env.PESAGUARD_TENANTS_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.PESAGUARD_TENANTS_SCREENSHOT_DIR}/tenant-list-${width}.png` });
    }

    await viewAcacia.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Acacia Trading" });
    await dialog.getByRole("heading", { name: "Tenant activity" }).waitFor();
    assert.equal(await dialog.evaluate((node) => getComputedStyle(node).animationName), width === 320 ? "none" : "request-dialog-enter");
    assert.ok(await dialog.evaluate((node) => node.querySelector(".access-request-dialog__scroll").scrollWidth <= node.clientWidth));
    await dialog.getByRole("heading", { name: "Organization access" }).waitFor();
    if (process.env.PESAGUARD_TENANTS_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.PESAGUARD_TENANTS_SCREENSHOT_DIR}/tenant-drawer-${width}.png`, animations: "disabled" });
    }

    if (width === 1440) {
      await dialog.getByLabel("Reason", { exact: true }).fill("Synthetic lifecycle check");
      await dialog.getByLabel(/Type .*SUSPEND org-a.* to confirm/).fill("SUSPEND org-a");
      await dialog.getByRole("button", { name: "Suspend organization" }).click();
      await dialog.getByRole("list", { name: "Notifications" }).getByText(/owner notification is queued/).waitFor();
      await dialog.getByRole("button", { name: "Reactivate organization" }).waitFor();
      assert.equal(updates, 1);
    }

    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.id === "tenant-view-org-a");
    for (const [label, route, status, row] of [
      ["Active Tenants", "/tenants/active", "active", updates ? null : /View Acacia Trading/],
      ["Pending Tenants", "/tenants/pending", "pending", /View Pine Finance/],
      ["Suspended Tenants", "/tenants/suspended", "suspended", /View Sage SACCO/],
    ]) {
      await tabs.getByRole("button", { name: label }).click();
      await page.waitForURL(origin + route);
      if (row) await page.getByRole("button", { name: row }).waitFor();
      else await page.getByText("No tenants match this view.").waitFor();
      assert.ok(queries.some((query) => query.get("status") === status));
      assert.equal(await tabs.getByRole("button", { name: label }).getAttribute("aria-current"), "page");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }

    if (width === 1440) {
      wrongTenant = true;
      await page.getByRole("button", { name: /View Sage SACCO/ }).click();
      const sage = page.getByRole("dialog", { name: "Sage SACCO" });
      await sage.getByText(/different tenant/).waitFor();
      assert.equal(await sage.getByRole("heading", { name: "Organization access" }).count(), 0);
      wrongTenant = false;
      await sage.getByRole("button", { name: "Try again" }).click();
      await sage.getByRole("heading", { name: "Organization profile" }).waitFor();
      await sage.getByRole("button", { name: "Open full page" }).click();
      await page.waitForURL(origin + "/organizations/org-s");
      await page.getByRole("heading", { name: "Sage SACCO", exact: true }).waitFor();
      assert.equal(await page.getByRole("dialog").count(), 0);

      await page.goto(origin + "/organizations");
      await viewAcacia.waitFor();
      await page.getByRole("button", { name: "Next tenant page" }).click();
      await page.getByText("26–26 of 26", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Previous tenant page" }).click();
      await viewAcacia.waitFor();
      await page.getByLabel("Search organizations", { exact: true }).fill("Pine");
      await Promise.all([page.waitForResponse((r) => new URL(r.url()).searchParams.get("search") === "Pine"), page.getByRole("button", { name: "Apply filters" }).click()]);
      await page.getByRole("button", { name: /View Pine Finance/ }).waitFor();
      assert.equal(await viewAcacia.count(), 0);
      legacyPending = true;
      await tabs.getByRole("button", { name: "Pending Tenants" }).click();
      await page.getByRole("alert").filter({ hasText: "does not support the Pending Tenants view" }).waitFor();
      assert.equal(await page.getByRole("button", { name: /View Pine Finance/ }).count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Tenants: four routes at 320/768/1440 px, filters, pagination, View drawers, same-tenant guard, scoped lifecycle fixture, and direct details passed.");
} finally { await browser.close(); }
