// Synthetic invitation payloads; this test never sends invitations or contacts production.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const playwright = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ headless: true, executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const routePath = "/onboarding/invitations";
const apiPath = "/api/v1/auth/onboarding/admin/invitations";
const invite = {
  id: "invitation-1", organization_id: "org-1", organization_name: "Acacia Trading", email: "owner@example.test",
  role: "owner", status: "pending", provider_status: "accepted", created_by_user_id: "fixture-op",
  created_at: "2026-12-17T12:01:00Z", expires_at: "2026-12-25T12:01:00Z", accepted_at: null,
  revoked_at: null, accepted_by_user_id: null, application_reference: "PG-TEST-ACACIA",
};
const second = {
  ...invite, id: "invitation-2", organization_id: "org-2", organization_name: "Lagoon Finance",
  email: "lagoon@example.test", status: "accepted", accepted_at: "2026-12-18T08:01:00Z", application_reference: "PG-TEST-LAGOON",
};
const summary = { total: 26, pending_acceptance: 20, accepted: 4, expired: 1, revoked: 1,
  expiring_soon: 2, email_provider_accepted: 23, email_delivery_failed: 1 };
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
    const errors = [];
    const queries = [];
    let fail = false;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const target = new URL(route.request().url());
      if (target.origin !== origin && target.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!target.pathname.startsWith("/api/")) return target.origin === origin ? route.continue() : route.abort();
      const path = target.pathname;
      let body = {}, status = 200;
      if (path.endsWith("/auth/refresh")) body = { access_token: "fixture", session_id: "session" };
      else if (path.endsWith("/admin/session")) body = { id: "fixture-op", username: "Test operator", role: "super-admin" };
      else if (path === apiPath + "/summary") body = summary;
      else if (path === apiPath) {
        assert.equal(route.request().headers().authorization, "Bearer fixture");
        assert.equal(route.request().method(), "GET");
        queries.push(target.searchParams);
        if (fail) status = 503;
        else if (target.searchParams.get("status") === "accepted") body = { items: [second], total: 1 };
        else body = { items: target.searchParams.get("offset") === "25" ? [second] : [invite, second], total: 26 };
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    });

    await page.goto(origin + routePath);
    const view = page.getByRole("button", { name: /View invitation for owner@example.test/ });
    await view.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await view.click();
    const drawer = page.getByRole("dialog", { name: "Acacia Trading" });
    await drawer.getByRole("heading", { name: "Recipient and access" }).waitFor();
    await drawer.getByText("Provider acceptance does not confirm inbox delivery or invitee acceptance.").waitFor();
    await drawer.getByText("Not recorded", { exact: true }).waitFor();
    assert.equal(await drawer.evaluate((node) => node.querySelector(".access-request-dialog__scroll").scrollWidth <= node.clientWidth), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.includes("View invitation for owner@example.test"));
    if (width === 1440) {
      await page.getByRole("button", { name: "Next invitation page" }).click();
      await page.getByText("26–26 of 26", { exact: true }).waitFor();
      assert.ok(queries.some((query) => query.get("offset") === "25"));
      await page.getByLabel("Invitation status").selectOption("accepted");
      await page.getByText("1 invitation", { exact: true }).waitFor();
      assert.ok(queries.some((query) => query.get("offset") === "0" && query.get("status") === "accepted"));
      await page.getByRole("button", { name: /View invitation for lagoon@example.test/ }).click();
      await page.getByRole("dialog", { name: "Lagoon Finance" }).getByText("18 Dec 2026, 08:01 UTC", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Close invitation details" }).click();
      fail = true;
      await page.getByLabel("Invitation status").selectOption("");
      await page.getByRole("alert").waitFor();
      fail = false;
      await page.getByRole("button", { name: "Try again" }).click();
      await view.waitFor();
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Invitations: 320/768/1440 px, exact drawer, keyboard return, delivery distinction, pagination, filter and error retry passed.");
} finally { await browser.close(); }
