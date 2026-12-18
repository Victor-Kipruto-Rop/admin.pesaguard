// Local synthetic fixtures for All Users, Administrators, and Roles & Permissions.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const modulePath = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180").origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const owner = { id: "owner", tenant_id: "tenant-finance", username: "Finance Owner", email: "owner@example.test", roles: ["owner"],
  status: "active", email_verified: true, mfa_enabled: true, onboarding_completed: true, created_at: "2026-12-01T12:30:00Z" };
const operator = { ...owner, id: "operator", tenant_id: "platform", username: "Platform Operator", email: "operator@example.test", roles: ["super-admin"] };
const analyst = { ...owner, id: "analyst", username: "Test Analyst", email: "analyst@example.test", roles: ["analyst"], email_verified: false, mfa_enabled: false };
const roles = [
  { name: "owner", scope: "tenant", permissions: ["read:transactions", "manage:users"] },
  { name: "analyst", scope: "tenant", permissions: ["read:transactions"] },
  { name: "super-admin", scope: "platform", permissions: ["manage:all_tenants", "read:audit_logs"] },
];
try {
  for (const width of [320, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: width === 320 ? "reduce" : "no-preference" });
    const errors = [], queries = [];
    let adminMismatch = false, updates = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request(), url = new URL(request.url()), path = url.pathname;
      if (url.origin !== origin && url.origin !== "https://api.pesaguard.co.ke") return route.abort();
      if (!path.startsWith("/api/")) return url.origin === origin ? route.continue() : route.abort();
      let data = {}, status = 200;
      if (path.endsWith("/auth/refresh")) data = { access_token: "fixture", session_id: "session" };
      else if (path.endsWith("/admin/session")) data = { id: operator.id, username: operator.username, role: "super-admin" };
      else if (path === "/api/v1/admin/users") {
        assert.equal(request.headers().authorization, "Bearer fixture");
        queries.push(url.searchParams);
        const isAdmin = url.searchParams.get("administrators") === "true", offset = Number(url.searchParams.get("offset"));
        const search = url.searchParams.get("search");
        const currentOwner = { ...owner, status: updates ? "disabled" : "active" };
        let items = isAdmin ? [currentOwner, operator] : [currentOwner, operator, analyst];
        if (search) items = items.filter((item) => item.username.toLowerCase().includes(search.toLowerCase()));
        if (isAdmin && adminMismatch) items = [analyst];
        data = { items: offset === 25 ? [analyst] : items, total: isAdmin || search ? items.length : 26, limit: 25, offset };
      } else if (path === "/api/v1/admin/roles") data = { items: roles };
      else if (path === "/api/v1/auth/admin/accounts/tenant-finance/owner/disable") {
        assert.equal(request.method(), "POST");
        assert.ok(request.headers()["idempotency-key"]);
        assert.deepEqual(request.postDataJSON(), { reason_category: "security_review" });
        updates++;
        data = { status: "success", data: { user_id: "owner", status: "disabled" } };
      } else status = 404;
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    });

    await page.goto(origin + "/users");
    const tabs = page.getByRole("navigation", { name: "User Management views" });
    const viewOwner = page.getByRole("button", { name: /View Finance Owner, account owner/ });
    await viewOwner.waitFor();
    assert.equal(await page.getByRole("list", { name: "User accounts" }).getByRole("listitem").count(), 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const screenshotDir = process.env.PESAGUARD_USERS_SCREENSHOT_DIR;
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/users-queue-${width}.png` });
    await viewOwner.press("Enter");
    const ownerDialog = page.getByRole("dialog", { name: owner.username });
    await ownerDialog.getByRole("heading", { name: "Verification & security" }).waitFor();
    assert.equal(await ownerDialog.evaluate((node) => getComputedStyle(node).animationName), width === 320 ? "none" : "request-dialog-enter");
    assert.ok(await ownerDialog.evaluate((node) => node.querySelector(".access-request-dialog__scroll").scrollWidth <= node.clientWidth));
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/account-drawer-${width}.png`, animations: "disabled" });
    await ownerDialog.getByLabel("Account action").selectOption("disable");
    const save = ownerDialog.getByRole("button", { name: "Disable account" });
    assert.ok(await save.isDisabled());
    await ownerDialog.getByLabel("I confirm this access change for Finance Owner.").check();
    assert.ok(await save.isEnabled());
    await ownerDialog.getByLabel("Reason category").selectOption("security_review");
    assert.ok(await save.isDisabled(), "Changing the action reason must require confirmation again");
    if (width === 1440) {
      await ownerDialog.getByLabel("I confirm this access change for Finance Owner.").check();
      await save.click();
      await ownerDialog.waitFor({ state: "detached" });
      await page.getByRole("list", { name: "User accounts" }).getByText("Disabled", { exact: true }).waitFor();
      assert.equal(updates, 1);
    } else {
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("View Finance Owner"));
      assert.equal(updates, 0);
    }

    await tabs.getByRole("button", { name: "Administrators" }).click();
    await page.waitForURL(origin + "/users/administrators");
    await page.getByRole("list", { name: "Administrator accounts" }).getByText("Platform Super Admin", { exact: true }).waitFor();
    await page.getByRole("list", { name: "Administrator accounts" }).getByText("Tenant owner", { exact: true }).waitFor();
    assert.ok(queries.some((query) => query.get("administrators") === "true"));
    assert.equal(await page.getByRole("button", { name: /View Test Analyst/ }).count(), 0);
    await page.getByRole("button", { name: /View Platform Operator/ }).click();
    const adminDialog = page.getByRole("dialog", { name: operator.username });
    await adminDialog.getByText(/No supported access transition/).waitFor();
    assert.equal(await adminDialog.getByLabel("Account action").count(), 0);
    await adminDialog.getByRole("button", { name: "Close account details" }).click();

    await tabs.getByRole("button", { name: "Roles & Permissions" }).click();
    await page.waitForURL(origin + "/users/roles");
    await page.getByRole("button", { name: "View Super Admin permissions" }).waitFor();
    assert.equal(await page.getByText("manage:all_tenants", { exact: true }).count(), 0);
    await page.getByLabel("Find a role or permission").fill("manage:all_tenants");
    assert.equal(await page.getByRole("list", { name: "Canonical roles" }).getByRole("listitem").count(), 1);
    await page.getByRole("button", { name: "View Super Admin permissions" }).click();
    const roleDialog = page.getByRole("dialog", { name: "Super Admin" });
    await roleDialog.getByText("manage:all_tenants", { exact: true }).waitFor();
    assert.equal(await roleDialog.getByText("read:audit_logs", { exact: true }).count(), 0);
    await roleDialog.getByLabel("Filter granted permissions").fill("");
    await roleDialog.getByText("read:audit_logs", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByLabel("Find a role or permission").fill("");
    await page.getByLabel("Access scope").selectOption("tenant");
    assert.equal(await page.getByRole("list", { name: "Canonical roles" }).getByRole("listitem").count(), 2);

    if (width === 1440) {
      await tabs.getByRole("button", { name: "All Users" }).click();
      await viewOwner.waitFor();
      await page.getByRole("button", { name: "Next account page" }).click();
      await page.getByText("26–26 of 26", { exact: true }).waitFor();
      assert.ok(queries.some((query) => query.get("offset") === "25"));
      await page.getByLabel("Search accounts").fill("Finance Owner");
      await Promise.all([page.waitForResponse((response) => new URL(response.url()).searchParams.get("search") === "Finance Owner"),
        page.getByRole("button", { name: "Apply filters" }).click()]);
      await viewOwner.waitFor();
      assert.equal(await page.getByRole("button", { name: /View Test Analyst/ }).count(), 0);
      adminMismatch = true;
      await tabs.getByRole("button", { name: "Administrators" }).click();
      await page.getByRole("alert").filter({ hasText: "could not be validated" }).waitFor();
      assert.equal(await page.getByRole("button", { name: /View Test Analyst/ }).count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("User management: all three routes at 320/768/1440 px, drawer focus and reduced motion, scope, filters, pagination, and fixture-scoped account decision passed.");
} finally { await browser.close(); }
