// Read-only release check: no credentials, sign-ins, or mutations.
const protectedReads = [
  "/api/v1/admin/session", "/api/v1/admin/overview", "/api/v1/admin/services",
  "/api/v1/admin/activity", "/api/v1/admin/search?q=probe", "/api/v1/admin/organizations",
  "/api/v1/admin/users", "/api/v1/admin/roles", "/api/v1/admin/transactions",
  "/api/v1/admin/reconciliation", "/api/v1/admin/exceptions", "/api/v1/admin/risk",
  "/api/v1/admin/ingestion", "/api/v1/admin/performance", "/api/v1/admin/mpesa/integrations",
  "/api/v1/admin/contact/enquiries", "/api/v1/admin/contact/statistics",
  "/api/v1/admin/email-studio/catalog", "/api/v1/admin/email-templates/catalog",
  "/api/v1/auth/onboarding/admin/applications", "/api/v1/auth/onboarding/admin/document-reviews",
  "/api/v1/auth/onboarding/admin/verification-requests",
  "/api/v1/auth/onboarding/admin/invitations", "/api/v1/auth/onboarding/admin/assisted-requests",
];

function originSetting(key, fallback) {
  const settings = process.env[key] ?? fallback;
  const parsed = new URL(settings);
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash ||
    !(parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)))) {
    throw new Error(key + " must be an HTTPS origin (or loopback HTTP for local checks).");
  }
  return parsed.origin;
}

const base = originSetting("VITE_PESAGUARD_API_BASE_URL", "https://api.pesaguard.co.ke");
const origin = originSetting("PESAGUARD_ADMIN_ORIGIN", "https://admin.pesaguard.co.ke");
function credentialedCors(response) {
  return response.headers.get("access-control-allow-origin") === origin
    && response.headers.get("access-control-allow-credentials") === "true";
}
let failed = false;
async function check(name, url, options, validate) {
  try {
    const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(12000) });
    const ok = await validate(response);
    failed ||= !ok;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}: HTTP ${response.status}; API CORS ${credentialedCors(response) ? "allowed" : "not shown"}`);
  } catch {
    failed = true;
    console.log(`FAIL ${name}: request failed or timed out`);
  }
}
const readAdminShell = async (response) => response.ok
  && response.headers.get("content-type")?.includes("text/html") ? await response.text() : "";
function shellEntry(html) {
  if (!/<title>[^<]*PesaGuard/i.test(html) || !/<div\b[^>]*\bid=["']root["']/i.test(html)) return null;
  const entry = html.match(/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["']/i)?.[1];
  if (!entry) return null;
  const url = new URL(entry, origin);
  return url.origin === origin && /^\/assets\/[^/]+\.js$/.test(url.pathname) ? url.href : null;
}
let adminEntry = null;
await check("Admin site", new URL("/", origin), {}, async (response) => {
  adminEntry = shellEntry(await readAdminShell(response));
  if (!adminEntry) return false;
  await check("Admin entry asset", adminEntry, {}, (asset) => asset.ok
    && /(?:java|ecma)script/i.test(asset.headers.get("content-type") ?? ""));
  return true;
});
// Edge-injected scripts may differ per request; the Vite entry and mount point must match.
await check("Admin onboarding deep link", new URL("/onboarding?reference=PG-20000101-000000000000", origin), {},
  async (response) => adminEntry !== null && shellEntry(await readAdminShell(response)) === adminEntry);
await check("Core readiness", new URL("/readyz", base), {}, (response) => response.ok);

for (let index = 0; index < protectedReads.length; index += 4) {
  await Promise.all(protectedReads.slice(index, index + 4).map((path) =>
    check(path, new URL(path, base), { headers: { Origin: origin } }, (response) =>
      [401, 403].includes(response.status) && credentialedCors(response)
        && Boolean(response.headers.get("content-type")?.includes("application/json")))));
}

for (const [path, method, requiredHeaders] of [
  ["/api/v1/admin/session", "GET", ["authorization"]],
  ["/api/v1/auth/login", "POST", ["content-type"]],
  ["/api/v1/auth/refresh", "POST", ["content-type"]],
  ["/api/v1/auth/login/email-otp/verify", "POST", ["content-type"]],
  ["/api/v1/auth/login/email-otp/resend", "POST", ["content-type"]],
  ["/api/auth/forgot-password", "POST", ["content-type"]],
  ["/api/auth/reset-password", "POST", ["content-type"]],
  ["/api/v1/auth/onboarding/admin/applications/PG-20000101-000000000000/review", "POST", ["authorization", "content-type", "idempotency-key"]],
]) {
  await check(`OPTIONS ${method} ${path}`, new URL(path, base), {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": method,
      "Access-Control-Request-Headers": requiredHeaders.join(","),
    },
  }, (response) => {
    const split = (name) => (response.headers.get(name) ?? "").toLowerCase().split(",").map((value) => value.trim());
    return response.ok && credentialedCors(response) && split("access-control-allow-methods").includes(method.toLowerCase())
      && requiredHeaders.every((header) => split("access-control-allow-headers").includes(header));
  });
}
console.log("Routing, unauthenticated access gates and CORS only. Run authenticated staging workflows separately.");
process.exitCode = failed ? 1 : 0;
