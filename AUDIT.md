# PesaGuard Super Admin Dashboard: repository audit

Audit date: 2026-12-01
Scope: local `admin.pesaguard`, `api.pesaguard`, `app.pesaguard`, `infra.pesaguard`,
and `operations.pesaguard` workspace content. No production service or database was
accessed during this audit.

## 2026-12-03 routing and deployment update

The earlier conclusion that no admin application exists is stale: the independent
React/Vite Operations app and onboarding pages are present in this workspace. A
read-only HTTPS spot check on 2026-12-03 returned HTTP 200 with valid TLS for
`www.pesaguard.co.ke`, `app.pesaguard.co.ke`, and `api.pesaguard.co.ke`; the API
`/livez`, `/health`, and `/readyz` routes and app `/healthz` also returned HTTP 200.
The host `admin.pesaguard.co.ke` did not resolve from the checking environment.

No admin deployment service/custom-domain manifest or verified alternative
Operations host was found in the inspected deployment files. The API production
environment example does not include an admin origin in its CORS allowlist, and
the Render blueprint in this workspace defines staging services only. Do not add a
guessed production host, DNS record, CORS origin, or deployment target: the actual
admin origin and hosting account must be confirmed before those changes. These
unauthenticated GET checks do not prove application readiness, worker health,
provider credentials, or production email delivery.

## Executive summary

An independent `admin.pesaguard` React/Vite Operations application now exists
alongside the React tenant app. It has onboarding review, evidence review, and
provisioning recovery surfaces backed by platform-admin-authorized API routes.
The API also contains organization-onboarding, transaction, reconciliation,
communications, observability, and audit functionality; customer-facing endpoints
remain tenant-scoped.

The safest initial implementation is an independent admin frontend and a small set
of API endpoints that use the existing PostgreSQL models and authentication
verification. Cross-tenant reads must require the existing `platform-admin` role
and `manage:all_tenants` permission on the backend. Tenant endpoints and the legacy
static-token tenant-store endpoints are not substitutes.

Implementation has since started; see section 8 for the verified scope and remaining
release blockers. This work is a read-only foundation, not the complete production
control centre requested.

## 1. Existing functionality

### Frontend

- `app.pesaguard` is React 19 + TypeScript + Vite 8, with Lucide icons, CSS design
  tokens, client-side navigation, tenant authentication flows, route-level error
  states, and a Node `node:test` suite.
- It has an authenticated tenant dashboard and onboarding, transaction,
  reconciliation, support, risk, integration, audit, and session-related screens.
- Its API client keeps access tokens in memory, uses existing API auth endpoints,
  and relies on the shared secure refresh cookie. It has no administrator context
  or global tenant search.
- The tenant app has pre-existing uncommitted changes. They were left untouched by
  this audit.

### Backend API and data

- `api.pesaguard/pesaguard_backend_pipeline` contains a FastAPI control plane
  mounting the existing Flask dashboard and auth applications, SQLAlchemy models,
  Alembic migrations, and the shared PostgreSQL/Redis/worker integration.
- Reusable tenant-scoped APIs include `/api/v1/dashboard/overview`,
  `/api/v1/search`, organization routes, reconciliation certification,
  discrepancy/incident routes, onboarding workflow routes, transaction routes,
  and authenticated health/readiness endpoints. Their existing tenant scope must
  remain intact.
- Existing persisted entities include organizations and memberships, onboarding
  submissions/evidence/decisions/timeline events, transactions and transaction
  events, reconciliation matches, discrepancies, fraud risk assessments, import
  jobs, sessions, and audit events. There is no need to duplicate these records.
- `AuthRBAC` validates access tokens and role-derived permissions. Its
  `platform-admin` role currently grants `manage:all_tenants`. Ordinary
  organization and transaction endpoints remain scoped to the authenticated
  tenant.
- Google OAuth has a backend callback and one-use state/nonce validation. Newly
  provisioned Google users receive the ordinary `operator` role and incomplete
  onboarding state; OAuth alone does not grant platform administrator access.
- The API includes health/readiness probes for actual dependencies, append-only
  audit mechanisms, job/worker support, M-Pesa integration logic, rate limiting,
  and extensive backend tests.

### Infrastructure and deployment

- The inspected production Compose stack includes the API, PostgreSQL, Redis,
  Redpanda, workers, tenant app, public site, docs, and status service.
- The production Nginx configuration has virtual hosts for the existing public,
  tenant, API, docs, and status services. It has no `admin.pesaguard.co.ke`
  virtual host or admin upstream.
- No admin-specific Compose service, build configuration, health check, OAuth
  callback configuration, or DNS/deployment evidence was found.
- No production deployment or health verification was attempted.

## 2. Existing API/authentication boundaries

| Capability | Existing implementation | Admin suitability |
|---|---|---|
| Authentication | Shared API JWT/session lifecycle and Google OAuth callback | Reuse; do not create a second identity store |
| Organization management | Tenant-scoped organization routes and onboarding workflows | Not globally queryable as-is |
| Tenant overview/search | `/api/v1/dashboard/overview`, `/api/v1/search` | Tenant-only; do not broaden them |
| Transactions/reconciliation | Existing tenant-scoped transaction, match and discrepancy data/routes | Reuse data models behind explicit admin authorization |
| Health | `/health`, `/readyz`, `/livez` and sanitized dependency checks | Reuse actual states; never infer health from the frontend |
| Audit | Append-only audit/event infrastructure | Reuse where compatible; admin decisions need explicit global context |
| Legacy admin routes | `/admin/tenant/*` guarded by a shared static `PESAGUARD_ADMIN_API_TOKEN` and backed by a tenant settings store | Not suitable for the dashboard; not the canonical organization/financial database |

## 3. Database and migration assessment

- Existing organization, transaction, onboarding, audit, and operational models
  cover much of the requested read-only administration scope.
- IAM role/binding models exist but their bindings require tenant context; no
  global admin role-assignment workflow or global admin audit context was found.
- No migration is needed for read-only overview, organization listing, or
  transaction listing using existing models.
- Admin role assignments, durable admin notifications, platform-wide
  announcements, or new global investigation workflows would need explicit
  schema/API design and migrations before they can be represented as operational.
- No schema changes were made as part of this audit.

## 4. Security findings and release blockers

1. **No dedicated admin app or global admin API:** creating frontend-only controls
   or reusing tenant-scoped endpoints would either be non-functional or risk
   tenant-boundary violations.
2. **Existing global privilege is coarse:** `platform-admin` plus
   `manage:all_tenants` is the available global permission; the requested
   operations/risk/support/read-only role matrix is not yet a backend-enforced
   admin RBAC model.
3. **Google sign-in does not provision admins:** its ordinary `operator` default
   is appropriately non-privileged, but a founder account and administrator
   assignment must be provisioned through a reviewed backend process. No founder
   account was created.
4. **Legacy static-token endpoints are unsuitable:** the old `/admin/tenant/*`
   routes use a single environment token and a separate tenant settings store.
   The new admin UI must not call or expose these routes.
5. **Admin origin is not configured or verified:** `admin.pesaguard.co.ke` did not
   resolve during the 2026-12-03 spot check. No alternative production host or
   admin deployment service was established from repository configuration. The
   admin origin is absent from the API production CORS example. Google OAuth
   callback behavior for a deployed admin host is not verified.
6. **Production readiness remains unverified:** the public, tenant-app, and API
   HTTPS endpoints responded to unauthenticated GET probes, but no production
   database, Operations session, provider account, worker health, delivery event,
   or inbox receipt was checked. Existing source changes in the app, API, and
   infrastructure worktrees were preserved.

These are architectural gaps and deployment blockers identified by inspection;
they are not claims of a verified exploit or live production failure.

## 5. Frontend integration gaps at audit time

- No admin route tree, shell, global search, notification center, cross-tenant
  data client, admin session/role guard, or admin UI tests exist.
- The tenant app's app-wide navigation is tenant-specific and must not be copied
  wholesale as if its entries were globally supported.
- The admin app needs API-backed loading, empty, permission-denied, unavailable,
  and stale states. Features without backend support must remain unavailable and
  must not show sample data or success-shaped controls.

## 6. Implementation plan

1. Create an independent `admin.pesaguard` app using the local React/Vite/TypeScript
   conventions, PesaGuard light palette, accessible responsive navigation, and
   explicit no-data/error states.
2. Reuse shared API authentication and require a verified `platform-admin` plus
   `manage:all_tenants` permission for every global API route.
3. Add a minimal, read-only admin API for aggregated overview data, paginated
   organization and transaction registers, and real dependency health; avoid
   personal payment data and expose no unsafe mutation operations.
4. Add regression tests proving unauthenticated, tenant-user, and insufficient-role
   requests are rejected and cross-tenant data is visible only with the global
   platform permission.
5. Keep unsupported requested areas unavailable until backend APIs, authorization,
   data contracts, audit events, and tests exist.
6. Assess existing OAuth, CORS, Nginx, Compose, DNS, and production deployment
   dependencies before any production changes. Do not claim deployment readiness
   without environment-backed verification.

## 7. Audit coverage limitations

This is a repository/source audit plus the bounded unauthenticated HTTP/DNS checks
recorded above, not a complete line-by-line audit of every service, migration,
test, or external deployment. Shared authentication and data models were
inspected in the API repository; no separate admin-specific shared package was
found in the inspected workspace. Production credentials, live provider health,
database state, and VPS configuration were not accessed.

## 8. Implementation update and verification

The following scoped foundation was added after the initial audit:

- An independent React/Vite admin application with responsive navigation,
  light-theme styling, a real backend health indicator, keyboard global search,
  and explicit unavailable/error states.
- Shared-session restoration and logout through the existing API. Global requests
  require the existing backend-verified `platform-admin` role and
  `manage:all_tenants` permission; refresh requests are deduplicated in-flight.
- Read-only API views for administrator identity, aggregate overview, organizations
  and details, onboarding, transactions, reconciliation records, exceptions, risk
  assessments, import jobs, global search, audit activity, and dependency health.
  Lists are paginated; transaction phone numbers and provider payloads are omitted.
- Search results hand off to filtered transaction and exception lists, and the
  exception register filters by exception ID, transaction reference, or category.
- Admin routes receive `Cache-Control: private, no-store`.
- No database migration or production routing change was introduced.

Verification performed:

- `api.pesaguard/.venv/bin/python -m pytest api.pesaguard/pesaguard_backend_pipeline/tests/test_admin_control_plane.py -q` — 5 passed.
- Strict TypeScript compilation passed using the already-installed shared
  `app.pesaguard` dependency directory.
- Vite production build passed using the already-installed shared frontend modules.
- No production API, database, OAuth journey, browser session, DNS, TLS, Nginx,
  Compose deployment, or live service was exercised. The pytest run reports an
  existing Starlette/httpx deprecation warning.

This does not satisfy the full dashboard specification or establish production
readiness. Still missing or unverified are the administrator role matrix and
audited mutation APIs, verified admin OAuth callback/CORS, founder provisioning,
notifications, support/communications, announcements, admin session management,
worker/queue/database telemetry, analytics trends, matching-rule and scheduled-run
workspaces, most tenant detail tabs, reproducible dependency installation/lockfile,
and production host/service configuration. Unsupported operations remain unavailable
rather than being represented as working controls.

## 2026-12-02 verification update

- Dependencies were installed from the admin manifest and `package-lock.json` was
  generated.
- Strict TypeScript compilation passed.
- Vite production build passed.
- Production dependency audit reported zero vulnerabilities.
- Full Chromium coverage for the tenant app passed 179/179 route-browser tests.
- A source contract test suite now checks the platform-admin role,
  credentialed refresh/bearer requests, no legacy static-token routes, and the
  explicit unresolved-production-gate statement.

Live founder provisioning, staging OAuth, cross-tenant browser authorization,
DNS/TLS/Nginx deployment, provider delivery, database migration/restore, and
VPS health remain unverified.

## Onboarding application review detail

- The Operations application queue now opens a submitted business-profile panel
  using a platform-admin-only application detail endpoint. It reads the latest
  encrypted submission revision and exposes only explicitly selected profile,
  ownership/contact, evidence metadata, and agreement-version fields.
- Provider configuration drafts, credentials, financial-source configuration,
  and embedded organization logos are excluded from the review projection.
  The authenticated response is marked `private, no-store`.
- API regression coverage verifies the projection and secret exclusions. The
  complete onboarding lifecycle test file passed (52 tests); admin typecheck,
  source-contract tests, and production build passed.
- An authenticated browser session against a live API, staging, and production
  remain unverified. Reviewers should not treat this implementation as deployment
  or provider verification.

## 2026-12-03 Assisted Operations workflow verification

- The Operations application and public-request workflows remain separate from
  the tenant dashboard. The admin app exposes request review, approved-case
  conversion, administrator invitation, application decisions, evidence review,
  provisioning recovery, and activation-email retry.
- `admin.pesaguard`: `npm test` passed (17 tests); `npm run build` passed,
  including TypeScript project compilation and the Vite production build.
- `api.pesaguard`: the focused `test_auth_lifecycle.py` and
  `test_public_contact.py` suites passed (132 tests total). Coverage includes
  request review and conversion, duplicate-review audit, invitation creation and
  acceptance, application review, provisioning prerequisites/retry, and
  activation-email retry semantics.
- A local production-preview browser run with a loopback-only fake API exercised
  request approval, case conversion, administrator invitation, application
  review, provisioning recovery to `ACTIVE`, and activation-email retry. This
  verifies the UI handoffs against contract-shaped fixtures only; the fake
  session and API are not a real administrator identity or persisted API run.
- These are local test-database, mocked-browser, admin source-contract, and
  build checks. No browser session with a real platform administrator or
  deployed Operations API was exercised. The production Operations origin
  remains unresolved, and provider acceptance/queueing must not be reported as
  final email delivery.
- A public endpoint check on 2026-12-03 found that `admin.pesaguard.co.ke`
  does not resolve, while an unauthenticated HEAD to `api.pesaguard.co.ke/`
  returned HTTP 200. This is not evidence of authenticated workflow, database,
  worker, or provider health.

## Admin API session-recovery integration

- The admin app's existing supported workspaces use the authenticated platform
  APIs; backend routes enforce `platform-admin` and `manage:all_tenants`.
  Unsupported sidebar destinations remain disabled rather than implying an API
  or administrative capability that does not exist.
- The shared admin API client now refreshes and retries one 401 response for
  authenticated reads, mutations, and evidence downloads. Concurrent expired
  requests share the refresh operation, and logout uses the latest refreshed
  access token and session ID.
- The API source defaults and production environment example include the
  intended `https://admin.pesaguard.co.ke` CORS origin. An explicit deployment
  override must continue to include the actual admin origin. This source
  configuration does not establish DNS, hosting, OAuth callback, or live CORS
  behavior.
- Session retry tests exercise the public API client with mocked auth and
  endpoint responses. No authenticated production admin session or deployed
  admin-to-API workflow has been verified.
- Verification: admin `npm test` passed (22 tests), TypeScript typecheck and a
  Vite production build passed, and the focused admin API/CORS suites passed
  (21 tests; one existing Starlette/httpx deprecation warning). A local browser
  preview authenticated against a loopback mock API and rendered a tenant
  returned from `/api/v1/admin/organizations`; this checks the frontend contract
  only, not a deployed API or persisted production data.
- A broader run of the auth-lifecycle, public-contact, and communications API
  suites produced 28 failures and 122 passes. An isolated admin evidence-upload
  test reproduces a 503 because the document-upload handler supplies structured
  email details that the current `document_uploaded_confirmation` content spec
  does not allow. Other failures in that broad run have not been independently
  triaged. This backend email-contract issue predates and is separate from the
  admin client session change, but it blocks claiming those onboarding and
  contact workflows are fully verified.
