import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [appSource, apiSource, onboardingSource, reviewsSource, auditSource, adminBrandMark, indexSource, stylesSource, toastSource, mainSource, previewSource, viteConfigSource, packageSource, emailStudioSource, emailTemplatePreviewSource, emailTemplatePreviewStyles] = await Promise.all([
  readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/api.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/OnboardingOperations.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/OnboardingReviews.tsx", import.meta.url), "utf8"),
  readFile(new URL("../AUDIT.md", import.meta.url), "utf8"),
  readFile(new URL("../public/pesaguard-brand-mark.svg", import.meta.url), "utf8"),
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../src/styles.css", import.meta.url), "utf8"),
  readFile(new URL("../src/ToastNotifications.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/developmentPreview.ts", import.meta.url), "utf8"),
  readFile(new URL("../vite.config.mjs", import.meta.url), "utf8"),
  readFile(new URL("../package.json", import.meta.url), "utf8"),
  readFile(new URL("../src/EmailStudio.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/EmailTemplatePreviewCenter.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/email-template-preview-center.css", import.meta.url), "utf8"),
]);
const adminAuthSource = await readFile(new URL("../src/AdminSignInForm.tsx", import.meta.url), "utf8");
const identityRoleSource = await readFile(new URL("../src/identityRole.ts", import.meta.url), "utf8");

test("admin app requires the canonical Super Admin identity role", () => {
  assert.match(appSource, /parseControlCentreIdentity/);
  assert.match(identityRoleSource, /role !== "super-admin"/);
  assert.match(adminAuthSource, /backend-enforced super-admin role and global permission/);
});

test("admin access surfaces the backend MFA requirement", () => {
  assert.match(appSource, /admin_mfa_required|multi-factor administrator session is required/);
  assert.match(adminAuthSource, /Complete MFA or ask another Super Admin/);
});

test("admin branding uses its bundled PesaGuard mark and light theme", () => {
  assert.match(adminBrandMark, /<svg\b/);
  assert.match(appSource, /src="\/pesaguard-brand-mark\.svg"/);
  assert.match(indexSource, /<meta name="theme-color" content="#ffffff"/);
  assert.match(indexSource, /href="\/pesaguard-brand-mark\.svg"/);
  assert.match(stylesSource, /--forest: #15392d/);
  assert.match(stylesSource, /--green: #2cb34a/);
  assert.match(stylesSource, /--background: #f6faf5/);
  assert.match(stylesSource, /\.sidebar \{[\s\S]*?background: var\(--surface\)/);
});

test("development preview skips sign-in without granting API access", () => {
  assert.match(appSource, /const DEV_PREVIEW_SESSION: AdminSession/);
  assert.match(appSource, /const isDevelopmentPreview = DEVELOPMENT_PREVIEW_ENABLED/);
  assert.match(appSource, /Developer preview/);
  assert.match(apiSource, /function rejectDevelopmentPreviewToken/);
  assert.match(apiSource, /import\.meta\.env\.DEV && accessToken === DEVELOPMENT_PREVIEW_ACCESS_TOKEN/);
  assert.match(apiSource, /async function authenticatedFetch[\s\S]*?rejectDevelopmentPreviewToken\(accessToken\)/);
  assert.match(apiSource, /export async function endAdminSession[\s\S]*?rejectDevelopmentPreviewToken\(accessToken\)/);
  assert.match(packageSource, /"dev":\s*"vite --host 127\.0\.0\.1"/);
  assert.match(viteConfigSource, /host:\s*"127\.0\.0\.1"[\s\S]*?port:\s*5180/);
});

test("admin developer preview uses local synthetic samples without live API access", () => {
  assert.match(previewSource, /const previewTransactions = \[/);
  assert.doesNotMatch(previewSource, /app\.pesaguard|fetch\(/);
  assert.match(previewSource, /tenant_id: previewTenantId/);
  assert.match(previewSource, /export function createAdminDevelopmentPreviewPage/);
  assert.match(previewSource, /export function searchAdminDevelopmentPreview/);
  assert.doesNotMatch(previewSource, /adminRequest|fetch\(/);
  assert.match(appSource, /createAdminDevelopmentPreviewPage\(page, filters, offset\)/);
  assert.match(appSource, /createAdminDevelopmentPreviewOverview\(\)/);
  assert.doesNotMatch(appSource, /developer-preview-notice|Live API data and admin actions still require a real platform administrator session/);
  assert.match(viteConfigSource, /fs:\s*\{\s*allow:\s*\[root\]/);
});

test("admin action feedback uses the accessible global toast provider", () => {
  assert.match(mainSource, /<ToastProvider>/);
  assert.match(appSource, /const \{ notifyError \} = useToast\(\)/);
  assert.match(appSource, /Sign-out could not be confirmed/);
  assert.doesNotMatch(appSource, /signOutError &&/);
  assert.match(toastSource, /aria-label="Dismiss notification"/);
  assert.match(toastSource, /role={isUrgent \? "alert" : "status"}/);
  assert.match(toastSource, /aria-live={isUrgent \? "assertive" : "polite"}/);
  assert.match(toastSource, /onPointerEnter/);
  assert.match(toastSource, /onFocus/);
  assert.match(toastSource, /safeMessage/);
  assert.match(stylesSource, /\.toast-viewport\s*\{[^}]*position:\s*fixed/);
  assert.match(stylesSource, /\.toast-viewport\s*\{[^}]*right:\s*max\(24px/);
  assert.doesNotMatch(toastSource, /toast-notice__timer/);
  assert.doesNotMatch(stylesSource, /toast-notice__timer|toast-countdown/);
  assert.match(stylesSource, /\.toast-notice__title\s*\{/);
  assert.match(stylesSource, /\.toast-notice--loading\s*\{/);
  assert.match(stylesSource, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.toast-notice/);
  assert.match(onboardingSource, /useToast/);
  assert.match(onboardingSource, /notifySuccess\(/);
  assert.match(onboardingSource, /notifyError\(/);
  assert.match(reviewsSource, /useToast/);
  assert.match(reviewsSource, /notifySuccess\(/);
  assert.match(reviewsSource, /notifyError\(/);
  assert.doesNotMatch(onboardingSource, /\{notice && <p className="onboarding-success onboarding-feedback"/);
  assert.doesNotMatch(reviewsSource, /\{notice && <p className="onboarding-success onboarding-feedback"/);
});

test("admin app uses credentialed refresh and bearer session requests", () => {
  assert.match(apiSource, /credentials:\s*"include"/);
  assert.match(apiSource, /headers\.set\("Authorization", `Bearer \$\{token\}`\)/);
  assert.match(apiSource, /cache:\s*"no-store"/);
  assert.match(apiSource, /response\.status !== 401/);
  assert.match(apiSource, /optionsAfterRefresh/);
});

test("admin app does not call legacy static-token tenant routes", () => {
  assert.doesNotMatch(apiSource, /PESAGUARD_ADMIN_API_TOKEN|\/admin\/tenant\//);
  assert.doesNotMatch(appSource, /PESAGUARD_ADMIN_API_TOKEN|\/admin\/tenant\//);
});

test("withdrawn applications expose audit history and require an authorized, reasoned reopen", () => {
  assert.match(onboardingSource, /selected\.status === "WITHDRAWN"/);
  assert.match(onboardingSource, /Application withdrawn/);
  assert.match(onboardingSource, /Previous status/);
  assert.match(onboardingSource, /Initiated by/);
  assert.match(onboardingSource, /Reason for authorized reopening \(required\)/);
  assert.match(onboardingSource, /withdrawal\?\.reason \|\| "No reason provided"/);
  assert.match(onboardingSource, /\/applications\/\$\{encodeURIComponent\(selected\.application_reference\)\}\/reopen/);
  assert.match(onboardingSource, /The action and reason were audited/);
});

test("admin sidebar presents the requested hierarchy and disables unsupported destinations", () => {
  const navigation = appSource.match(/const navigation: NavSection\[\] = \[([\s\S]*?)\n\];/)?.[1];
  assert.ok(navigation);

  const sections = [...navigation.matchAll(/title: "([^"]+)",\s*icon:/g)].map(([, title]) => title);
  assert.deepEqual(sections, [
    "Dashboard",
    "Onboarding Management",
    "Tenants",
    "User Management",
    "Business Verification",
    "M-Pesa Integrations",
    "Transactions",
    "Fraud & Risk",
    "Reconciliation",
    "Analytics",
    "Reports",
    "Alerts & Notifications",
    "Communications",
    "Audit Logs",
    "System Health",
    "Background Jobs",
    "Webhooks",
    "API Management",
    "Billing & Subscriptions",
    "Revenue Management",
    "Usage Management",
    "Pricing & Plans",
    "Platform Settings",
    "Security Settings",
    "Notification Settings",
    "Infrastructure Settings",
    "Feature Management",
    "Maintenance",
    "Support Center",
    "Announcements",
    "Super Admin Profile",
  ]);

  const destinations = [...navigation.matchAll(/page: "([^"]+)"/g)].map(([, page]) => page);
  assert.deepEqual(destinations, [
    "overview",
    "performance",
    "onboarding-overview",
    "assisted-requests",
    "onboarding-invitations",
    "onboarding",
    "assisted-onboarding",
    "organizations",
    "active-tenants",
    "pending-tenants",
    "suspended-tenants",
    "users",
    "administrators",
    "roles",
    "approved-businesses",
    "rejected-applications",
    "verification-history",
    "mpesa-connections",
    "mpesa-credentials",
    "mpesa-health",
    "mpesa-callbacks",
    "transactions",
    "transactions-c2b",
    "transactions-b2c",
    "transactions-b2b",
    "transactions-stk",
    "transactions-failed",
    "transactions-reversals",
    "risk",
    "reconciliation",
    "exceptions",
    "contact-inbox",
    "email-studio",
    "email-template-previews",
    "notification-outcomes",
    "activity",
    "services",
    "database-health",
    "broker-connectivity",
    "api-health",
    "ingestion",
  ]);
  assert.equal(new Set(destinations).size, destinations.length);
  assert.match(appSource, /"contact-inbox": "\/contact-inbox"/);
  assert.match(appSource, /page === "contact-inbox"/);
  assert.match(appSource, /Public Contact Inbox/);
  assert.doesNotMatch(navigation, /https?:|API Documentation|Integration Guides/);
  assert.match(appSource, /className="nav-section-toggle"/);
  assert.match(appSource, /aria-expanded={expanded}/);
  assert.match(appSource, /className="nav-item nav-item--unavailable"/);
  assert.match(appSource, /disabled\s+title=\{`\$\{item\.label\} is unavailable in the admin console\.`\}/);
  assert.match(appSource, /aria-label="Logout"/);
});

test("admin top navigation omits the generic Platform breadcrumb", () => {
  assert.doesNotMatch(appSource, /className="breadcrumbs"/);
  assert.doesNotMatch(stylesSource, /\.breadcrumbs/);
  assert.match(appSource, /aria-current={active \? "page" : undefined}/);
  assert.match(appSource, /"email-template-previews": "\/communications\/email-templates"/);
});

test("admin Email Studio uses authenticated canonical previews and disables developer test sends", () => {
  assert.match(appSource, /"email-studio": "\/email-studio"/);
  assert.match(appSource, /page === "email-studio"/);
  assert.match(emailStudioSource, /\/api\/v1\/admin\/email-studio\/catalog/);
  assert.match(emailStudioSource, /\/api\/v1\/admin\/email-studio\/preview/);
  assert.match(emailStudioSource, /\/api\/v1\/admin\/email-studio\/test-send/);
  assert.match(emailStudioSource, /disabled=\{!canSend \|\| sendPending\}/);
  assert.match(emailStudioSource, /sandbox=""/);
  assert.match(emailStudioSource, /isDevelopmentPreview/);
  assert.match(emailStudioSource, /Reason for test send \(required\)/);
  assert.match(emailStudioSource, /\{ key: selectedTemplate\.key, reason \}/);
});

test("email template previews use stable routes, real admin sessions, and no delivery actions", () => {
  assert.match(appSource, /"email-template-previews": "\/communications\/email-templates"/);
  assert.match(appSource, /routeFromPath[\s\S]*?emailTemplatePreviewPrefix/);
  assert.match(appSource, /page === "email-template-previews"/);
  assert.match(apiSource, /\/api\/v1\/admin\/email-templates\/catalog/);
  assert.match(apiSource, /\/api\/v1\/admin\/email-templates\/\$\{encodeURIComponent\(templateKey\)\}\/preview/);
  assert.match(emailTemplatePreviewSource, /getEmailTemplatePreviewCatalog\(token/);
  assert.match(emailTemplatePreviewSource, /getEmailTemplatePreview\(selectedKey, token/);
  assert.match(emailTemplatePreviewSource, /isDevelopmentPreview[\s\S]*?real platform administrator session/);
  assert.match(emailTemplatePreviewSource, /sandbox="allow-same-origin"/);
  assert.match(emailTemplatePreviewSource, /Download HTML/);
  assert.match(emailTemplatePreviewSource, /Download text/);
  assert.doesNotMatch(emailTemplatePreviewSource, /adminMutation|\/email-studio\/test-send|dispatch_email_template|queue_catalog_email/);
  assert.match(emailTemplatePreviewSource, /non-routable example links/);
  assert.match(emailTemplatePreviewStyles, /@media \(max-width: 520px\)/);
  assert.match(emailTemplatePreviewStyles, /:focus-visible/);
  assert.match(emailTemplatePreviewStyles, /prefers-reduced-motion/);
});

test("onboarding Operations pages are directly reachable and use the authenticated workflow APIs", () => {
  assert.match(appSource, /"assisted-requests": "\/onboarding\/access-requests"/);
  assert.match(appSource, /onboarding: "\/onboarding"/);
  assert.match(onboardingSource, /new URLSearchParams\(window\.location\.search\)\.get\("reference"\)/);
  assert.match(onboardingSource, /\/api\/v1\/auth\/onboarding\/admin\/applications/);
  assert.match(onboardingSource, /Submitted business profile/);
  assert.match(onboardingSource, /admin\/applications\/\$\{encodeURIComponent\(selectedReference\)\}/);
  assert.match(onboardingSource, /\/provisioning\/retry/);
  assert.match(onboardingSource, /\/activation-email\/retry/);
  assert.match(onboardingSource, /provider accepted the email; this does not confirm delivery/);
  assert.match(onboardingSource, /Raw provider details are not shown/);
});

test("onboarding mutations preserve idempotency and provider delivery semantics", () => {
  assert.match(apiSource, /headers\.set\("Idempotency-Key", options\.idempotencyKey\)/);
  assert.match(onboardingSource, /notification was queued; final delivery is not confirmed/);
  assert.match(onboardingSource, /email_accepted !== true \|\| result\.delivery_confirmed !== false/);
  assert.match(onboardingSource, /duplicate_review_reason/);
  assert.match(onboardingSource, /request-notification-status-title/);
  assert.match(onboardingSource, /notification_warnings/);
  assert.match(onboardingSource, /notifications\/\$\{encodeURIComponent\(notification\.id\)\}\/retry/);
  assert.match(onboardingSource, /notification-warnings\/\$\{encodeURIComponent\(warning\.id\)\}\/retry/);
  assert.match(onboardingSource, /notification\.retryable/);
  assert.match(onboardingSource, /warning\.retryable/);
});

test("evidence and further-verification review stay in the platform-admin app", () => {
  assert.match(appSource, /"onboarding-evidence": "\/onboarding\/evidence"/);
  assert.match(reviewsSource, /\/admin\/document-reviews/);
  assert.match(reviewsSource, /\/documents\/\$\{encodeURIComponent\(selected\.id\)\}\/review/);
  assert.match(reviewsSource, /requiredEvidenceVerified/);
  assert.match(reviewsSource, /\/admin\/verification-requests/);
  assert.match(apiSource, /application\/pdf, image\/jpeg, image\/png/);
  assert.match(onboardingSource, /evidence_required: evidenceRequired/);
});

test("admin audit records unresolved release gates explicitly", () => {
  assert.match(auditSource, /admin\.pesaguard\.co\.ke` did not resolve/);
  assert.match(auditSource, /No admin deployment service\/custom-domain manifest/);
  assert.match(auditSource, /unauthenticated GET checks do not prove application readiness, worker health/);
});

test("focused admin health pages reuse protected Core readiness without inventing telemetry", () => {
  assert.match(appSource, /"database-health": "\/services\/database"/);
  assert.match(appSource, /"api-health": "\/services\/api"/);
  assert.match(appSource, /"broker-connectivity": "\/services\/brokers"/);
  assert.match(appSource, /adminRequest<unknown>\("\/api\/v1\/admin\/services", token\)/);
  assert.match(appSource, /label: "Queue Monitoring" \}/);
  assert.match(appSource, /label: "Worker Health" \}/);
  assert.match(appSource, /status: isRecord\(check\) && typeof check\.status === "string" \? check\.status : "unknown"/);
});

test("Admin navigation and recovery do not link to other PesaGuard sites", () => {
  assert.doesNotMatch(appSource + adminAuthSource + apiSource,
    /https?:\/\/(?:app|www|staging-app|developers?|docs)\.pesaguard\.co\.ke/);
  assert.doesNotMatch(adminAuthSource, /Continue to the PesaGuard account portal|tenantAccountUrl/);
  assert.match(onboardingSource, /meetingLinkForAdmin\(session\.location_or_link\)/);
  assert.match(emailStudioSource, /srcDoc=\{previewDocument\}/);
  assert.match(emailTemplatePreviewSource, /srcDoc=\{previewDocument\}/);
});
