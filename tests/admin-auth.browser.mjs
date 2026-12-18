// Browser contract test. No live API or identity provider traffic is allowed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const previewSource = await readFile(new URL("../src/adminNavigation.ts", import.meta.url), "utf8");
const previewTestCode = ts.transpileModule(previewSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN || "http://127.0.0.1:5180");
if (base.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(base.hostname)) {
  throw new Error("Run the Admin auth fixture against a loopback origin.");
}
const core = "https://api.pesaguard.co.ke";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});

try {
  for (const width of [320, 768, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 940 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const traffic = [];
    let loginResult = "challenge";
    let adminRole = "owner";
    let hasSession = false;
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      if (url.origin === base.origin && !path.startsWith("/api/")) return route.continue();
      if (![core, base.origin].includes(url.origin) || !path.startsWith("/api/")) return route.abort();
      const headers = {
        "access-control-allow-origin": base.origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": request.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-methods": "GET, POST, OPTIONS",
      };
      const send = (status, json) => route.fulfill({ status, headers, json });
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      traffic.push({ path, data: request.method() === "POST" ? request.postDataJSON() : null });
      const token = { access_token: "fixture-token", session_id: "fixture-session", email_verified: true, onboarding_completed: true };
      if (path === "/api/v1/auth/refresh") return hasSession ? send(200, token) : send(401, { error: "missing_session" });
      if (path === "/api/v1/admin/session") {
        if (adminRole === "mfa-required") return send(403, { error: "admin_mfa_required" });
        return send(200, { id: "fixture-user", username: "Fixture administrator", role: adminRole });
      }
      if (path === "/api/v1/auth/login") {
        if (loginResult === "challenge") return send(403, { error: "login_email_mfa_required", login_challenge_id: "fixture-challenge",
          login_challenge_tenant_id: "fixture-tenant", masked_login_email: "a***@example.test", login_challenge_resend_available_at: "2020-01-01T00:00:00Z" });
        if (loginResult === "account") return send(403, { error: "email_verification_required" });
        if (loginResult === "enroll") return send(403, { error: "mfa_enrollment_required" });
        hasSession = true;
        return send(200, token);
      }
      if (path === "/api/v1/auth/login/email-otp/resend") return send(403, { error: "login_email_mfa_required",
        login_challenge_resend_available_at: "2099-01-01T00:00:00Z" });
      if (path === "/api/v1/auth/login/email-otp/verify") { hasSession = true; return send(200, token); }
      if (path === "/api/v1/admin/users") return send(200, { items: [{
        id: "fixture-managed", tenant_id: "fixture-tenant", username: "Managed Fixture",
        email: "managed@example.test", roles: ["owner"], status: "active", email_verified: true,
        onboarding_completed: true, mfa_enabled: true, created_at: "2026-12-01T12:00:00Z",
      }], total: 1, limit: 25, offset: 0 });
      if (path === "/api/auth/forgot-password") return send(202, { status: "accepted" });
      if (path === "/api/auth/reset-password") return send(200, { status: "success" });
      return send(200, {});
    });

    if (width === 320) {
      const result = await page.evaluate((code) => {
        const exports = {};
        new Function("exports", code)(exports);
        const text = exports.inertEmailPreview(
          '<meta http-equiv="refresh" content="0;url=https://developers.pesaguard.co.ke/">' +
          '<base target="_top"><a href="https://www.pesaguard.co.ke/" style="color:green">Review</a>' +
          '<a href="https://app.pesaguard.co.ke/">Continue</a>',
        );
        const document = new DOMParser().parseFromString(text, "text/html");
        return {
          links: document.querySelectorAll("a[href], base, meta").length,
          copy: document.body.textContent,
          color: document.querySelector("a").style.color,
        };
      }, previewTestCode);
      assert.deepEqual(result, { links: 0, copy: "ReviewContinue", color: "green" });
    }

    const go = (path) => page.goto(new URL(path, base).href);
    const header = page.locator(".admin-developer-auth__topbar");
    const assertGlass = async () => {
      await header.waitFor();
      assert.equal(await header.locator("img").getAttribute("src"), "/pesaguard-brand-mark.svg");
      const bounds = await header.boundingBox();
      assert(bounds && bounds.x === 0 && bounds.y === 0 && bounds.width === width);
      const logo = await header.getByRole("link", { name: "PesaGuard Admin home" }).boundingBox();
      assert(logo && logo.x >= 0 && logo.x <= 32);
      assert.equal(await page.locator(".admin-developer-auth footer").count(), 0);
      assert.equal(await page.getByRole("link", { name: "Contact support" }).count(), 0);
      const surface = await page.locator(".admin-developer-auth__panel").evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.backgroundImage, style.backdropFilter];
      });
      assert.match(surface[0], /rgba\(/);
      assert.match(surface[1], /blur/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
    };
    const buttonStyle = (locator) => locator.evaluate(el => {
      const s = getComputedStyle(el);
      return { color: s.color, fill: s.backgroundColor, image: s.backgroundImage, radius: s.borderRadius,
        border: s.borderTopColor, height: s.minBlockSize, weight: s.fontWeight };
    });
    const developerPrimary = {
      color: "rgb(21, 57, 45)", fill: "rgb(44, 179, 74)", image: "none", radius: "999px",
      border: "rgb(38, 139, 67)", height: "46px", weight: "650",
    };
    const signIn = async () => {
      await page.getByLabel("Email address", { exact: true }).fill("ADMIN@EXAMPLE.TEST");
      await page.getByLabel("Password", { exact: true }).fill("FixturePassword@2026");
      await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
      await page.getByRole("button", { name: "Sign in to administration" }).click();
    };

    await go("/");
    await assertGlass();
    assert.deepEqual(await buttonStyle(page.getByRole("button", { name: "Sign in to administration" })), developerPrimary);
    assert.equal(await page.getByRole("link", { name: "Continue with PesaGuard sign-in" }).count(), 0);
    assert.equal(await page.locator('a[href*="/auth/google"]').count(), 0);
    await page.getByRole("button", { name: "I already signed in · check session" }).waitFor();
    if (process.env.AUTH_SCREENSHOT_DIRECTORY) {
      await page.screenshot({ path: process.env.AUTH_SCREENSHOT_DIRECTORY + "/" + width + ".png", fullPage: true });
    }
    assert.equal(await page.getByRole("link", { name: /sign up|create account/i }).count(), 0);
    const password = page.getByLabel("Password", { exact: true });
    await page.getByRole("button", { name: "Show password" }).click();
    assert.equal(await password.getAttribute("type"), "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await signIn();
    await page.getByRole("heading", { name: "OTP verification" }).waitFor();
    assert.deepEqual(traffic.find((row) => row.path.endsWith("/auth/login")).data,
      { email: "admin@example.test", password: "FixturePassword@2026", mfa_code: "123456", next: "/" });
    await page.getByRole("button", { name: "Resend code", exact: true }).click();
    const cooling = page.getByRole("button", { name: /Resend in/ });
    await cooling.waitFor();
    assert(await cooling.isDisabled());
    const first = page.getByLabel("Email verification code, digit 1 of 6", { exact: true });
    await first.fill("123456");
    assert.equal(await page.getByLabel("Email verification code, digit 6 of 6", { exact: true }).inputValue(), "6");
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await page.getByRole("heading", { name: "Administrator access required" }).waitFor();
    assert.deepEqual(traffic.find((row) => row.path.endsWith("/email-otp/verify")).data,
      { challenge_id: "fixture-challenge", tenant_id: "fixture-tenant", code: "123456" });
    assert(traffic.some((row) => row.path === "/api/v1/admin/session"));
    adminRole = "mfa-required";
    await page.getByRole("button", { name: "Check administrator access" }).click();
    await page.getByText("Complete MFA or ask another Super Admin to help enable it.", { exact: true }).waitFor();

    hasSession = false;
    loginResult = "account";
    await go("/");
    await signIn();
    await page.getByRole("heading", { name: "Verify your email" }).waitFor();
    await page.getByText(/Use the verification instructions issued for your Admin account/).waitFor();
    assert.equal(await page.getByRole("link", { name: "Continue to the PesaGuard account portal" }).count(), 0);
    assert.equal(await page.locator('a[href^="https://"]').count(), 0);
    await page.getByRole("button", { name: "Back to sign in" }).click();
    loginResult = "enroll";
    await signIn();
    await page.getByRole("heading", { name: "Set up your authenticator" }).waitFor();
    assert.equal(await page.locator('a[href^="https://"]').count(), 0);

    await go("/forgot-password");
    await page.getByLabel("Email address", { exact: true }).fill("admin@example.test");
    await page.getByRole("button", { name: "Send recovery instructions" }).click();
    await page.getByText(/If this account can receive a reset link/).waitFor();
    assert.deepEqual(traffic.find((row) => row.path === "/api/auth/forgot-password").data, { email: "admin@example.test" });

    await go("/reset-password");
    await page.getByText("This reset link is incomplete.").waitFor();
    await go("/reset-password?token=fixture-reset");
    await page.getByLabel("New password", { exact: true }).fill("FixtureNextPassword@2026");
    await page.getByLabel("Confirm new password", { exact: true }).fill("MismatchPassword@2026");
    const newPassword = page.getByLabel("New password", { exact: true });
    const confirmation = page.getByLabel("Confirm new password", { exact: true });
    assert.equal(await newPassword.getAttribute("type"), "password");
    assert.equal(await confirmation.getAttribute("type"), "password");
    const showConfirmation = page.getByRole("button", { name: "Show password confirmation", exact: true });
    assert.equal(await showConfirmation.getAttribute("aria-controls"), "admin-auth-confirm-password");
    await showConfirmation.focus();
    await page.keyboard.press("Space");
    assert.equal(await confirmation.getAttribute("type"), "text");
    assert.equal(await newPassword.getAttribute("type"), "password");
    await page.getByRole("button", { name: "Show new password", exact: true }).click();
    assert.equal(await newPassword.getAttribute("type"), "text");
    await page.getByRole("button", { name: "Hide password confirmation", exact: true }).click();
    assert.equal(await confirmation.getAttribute("type"), "password");
    assert.equal(await newPassword.getAttribute("type"), "text");
    assert.equal(await confirmation.inputValue(), "MismatchPassword@2026");
    assert(!traffic.some((row) => row.path === "/api/auth/reset-password"));
    await page.getByRole("button", { name: "Update password" }).click();
    const popup = page.locator(".toast-viewport .toast-notice");
    await popup.getByText("Passwords do not match.", { exact: true }).waitFor();
    assert.equal(await popup.count(), 1);
    const beforeDrag = await popup.boundingBox();
    const grip = await popup.locator(".toast-notice__grip").boundingBox();
    assert(beforeDrag && grip && beforeDrag.y < 28 && beforeDrag.x + beforeDrag.width <= width);
    await page.mouse.move(grip.x + 10, grip.y + 10);
    await page.mouse.down();
    await page.mouse.move(grip.x + 10, grip.y + 105, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(y => document.querySelector(".toast-notice")?.getBoundingClientRect().y > y + 50, beforeDrag.y);
    await popup.getByRole("button", { name: "Dismiss notification" }).click();
    await popup.waitFor({ state: "detached" });
    assert(!traffic.some((row) => row.path === "/api/auth/reset-password"));
    await page.getByLabel("Confirm new password", { exact: true }).fill("FixtureNextPassword@2026");
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("dialog", { name: "Password updated" }).waitFor();
    assert.deepEqual(traffic.find((row) => row.path === "/api/auth/reset-password").data,
      { token: "fixture-reset", new_password: "FixtureNextPassword@2026" });
    assert.equal(new URL(page.url()).search, "");
    await page.getByRole("button", { name: "Return to sign in" }).click();
    await page.getByRole("heading", { name: "Welcome back" }).waitFor();
    assert(!traffic.some((row) => row.path.endsWith("/register")));

    loginResult = "success";
    adminRole = "super-admin";
    await signIn();
    await header.waitFor({ state: "detached" });
    assert.equal(await page.getByRole("link", { name: "Open documentation" }).count(), 0);
    assert.equal(await page.locator('a[href^="https://"]').count(), 0);
    assert(traffic.filter((row) => row.path === "/api/v1/admin/session").length >= 2);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((key) => /token|password|otp/i.test(key))), false);

    await go("/users");
    const manage = page.getByRole("button", { name: "Manage Managed Fixture" });
    await manage.waitFor();
    assert.deepEqual(await buttonStyle(page.getByRole("button", { name: "Search", exact: true })), developerPrimary);
    const refresh = await buttonStyle(page.getByRole("button", { name: "Refresh", exact: true }));
    assert.equal(refresh.radius, "999px");
    assert.equal(refresh.color, "rgb(23, 100, 58)");
    assert.match(refresh.image, /linear-gradient/);
    assert.equal((await buttonStyle(manage)).radius, "999px");
    await manage.click();
    await page.getByLabel("Account action").selectOption("disable");
    const disable = page.getByRole("button", { name: "Disable account", exact: true });
    assert(await disable.isDisabled());
    await page.getByLabel("I confirm this access change for Managed Fixture.").check();
    assert(await disable.isEnabled());
    const danger = await buttonStyle(disable);
    assert.equal(danger.radius, "999px");
    assert.equal(danger.color, "rgb(140, 38, 49)");
    assert.notEqual(danger.image, refresh.image);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert(!traffic.some(row => /lifecycle|revoke|disable/.test(row.path) && row.data));

    console.log(`PASS ${width}px: glass sign-in, OTP, setup handoff, recovery and server-side Admin gate`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
