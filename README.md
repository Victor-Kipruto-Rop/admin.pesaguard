# Admin/API local integration

Normal `npm run dev` uses real API sessions. Sample data is available only with
`VITE_PESAGUARD_ADMIN_PREVIEW=true` in development; production ignores that flag.

## Run locally

The checked local setup uses the API Compose override in
`../operations.pesaguard/infrastructure/docker/api.local.override.yaml`, an API
on `http://127.0.0.1:5001`, and this Vite app on `http://127.0.0.1:5180`.
Run API migrations with `python -m alembic upgrade head` in the local API
container before opening the admin. The local test administrator is provisioned
by `../api.pesaguard/scripts/bootstrap_local_admin.py`; its private credentials
are stored in `../api.pesaguard/.local-secrets/admin.json` (mode 0600). Enter the
email and password from that file and enroll its TOTP secret in an authenticator
for the six-digit code. Keep the file private and out of version control.

With both servers running, `npm run test:local` signs in through the real API,
checks all 39 implemented routes without mocked responses, and verifies logout
and refresh-token revocation. `npm run test:browser` covers desktop and mobile
layouts using API fixtures.

1. Configure an isolated development API database and runtime. Start the canonical
   ASGI application, `pesaguard.main:app`, on `127.0.0.1:5001`. The legacy Flask
   dashboard entry point does not expose the FastAPI platform-admin router.
   Do not reuse a production environment file or production database for this.
2. Include `http://127.0.0.1:5180` in the API's explicit
   `PESAGUARD_CORS_ALLOWED_ORIGINS` list (also `http://localhost:5180` if used).
   Preserve the tenant app's local origin and any other intended local clients.
   The API `.env.example` includes both admin origins. Use development cookie
   settings: no production cookie domain and no Secure cookie on local HTTP.
3. In this directory, copy `.env.example` to `.env.local`, install dependencies
   with `npm ci`, and run `npm run dev`. `PESAGUARD_BACKEND_PIPELINE_URL` can
   override the API proxy target from either the environment or `.env.local`.
4. Open `http://127.0.0.1:5180`. Sign in using an existing explicitly provisioned
   Super Admin with verified email, completed onboarding, and verified session
   MFA. The tenant app and admin app must use the same hostname spelling for
   local host-only cookies. Google authentication must be configured on the API;
   an existing tenant-app sign-in session can also be restored in the admin app.
   The sign-in link opens a separate tab; return and select **check session**.

The admin uses `/api/v1/auth/refresh` and `/api/v1/auth/logout` for the shared
session, then `/api/v1/admin/session` to enforce platform authority. API tokens
remain in memory. Vite proxies `/api` to the local API, including onboarding,
contact inbox, communications, and platform-admin endpoints. A 5xx/network error
remains an error; it does not grant access or trigger a successful mutation state.

Unsupported navigation entries remain disabled. Billing and other lower-sidebar
workflows are still under implementation; clickable controls must not imply a
capability that the backend does not provide.

## Sidebar implementation progress

Implemented in the first five sections, in sidebar order:

- Dashboard: database-backed overview totals, daily transaction trends, source
  breakdowns, and a Performance Metrics page with 7/30/90-day processing windows.
  Decimal amounts remain strings. Reconciled records are not labelled as settled
  payments. Empty latency measurements remain absent, not zero.
- Onboarding Management: existing review, invitation, access-request, and assisted
  onboarding workflows remain connected to the authenticated workflow routes.
- Tenants: active, pending, and suspended server-filtered registers, with explicit
  confirmation and reason for the existing audited organization lifecycle actions.
- User Management: paginated user and administrator directories, canonical
  server-provided roles/permissions, and existing account suspension, disablement,
  and restoration workflows. Credentials are excluded from directory responses.
- Business Verification: approved/provisioning/active applications, rejected
  applications, and the application review/history workspace.

- M-Pesa Integrations: four sidebar destinations now use the authenticated,
  paginated platform inventory. Connection, credential presence, health and callback
  registration evidence are scoped to persisted organization/tenant records; secret
  values, callback URLs and raw provider errors are excluded. C2B service state
  changes require verification before enabling, explicit confirmation, a reason and
  an idempotency key; state and audit are committed together. Credential replacement
  and callback editing are not yet implemented in the admin console.

The remaining sections, starting with Transactions, are not fully implemented.
Billing, pricing, announcements and platform settings management remain unfinished.
The requested billing collection method is M-Pesa through existing integrations.
The current integration service supports inbound C2B recording and reconciliation;
it explicitly rejects initiating STK/B2C/B2B/reversal operations. Billing must not
silently broaden that contract or mark invoices paid from queue acceptance.

Validation for this batch: 151 selected API tests passed with isolated SQLite test
databases; admin tests, type checking, and production build passed. Browser checks
used isolated API fixtures, not a real account or provider. They cover reporting
period requests, tenant filters, account confirmation controls, desktop/mobile
layout, and page errors. With the dev server running at `127.0.0.1:5180`, run
`npm run test:browser` (uses the sibling tenant app's installed Playwright Core and
an installed Chromium). Screenshots are written under `/tmp/admin-*.png`.

The M-Pesa follow-up passed 40 focused API tests, plus a subsequent seven-test
M-Pesa suite including audit rollback. Frontend tests and the production build
passed. Browser fixtures cover C2B confirmation/submission, encrypted-credential
presence display, callback registration evidence and mobile overflow. No live
Safaricom request, real-account session, PostgreSQL concurrency test, migration,
or deployment was executed in this pass.

## Verification

Run `npm test` and `npm run build` here. From `../api.pesaguard`, run:

```sh
.venv312/bin/python -m pytest -q \
  pesaguard_backend_pipeline/tests/test_admin_frontend_routes.py \
  pesaguard_backend_pipeline/tests/test_admin_control_plane.py \
  pesaguard_backend_pipeline/tests/test_fastapi_control_plane.py \
  pesaguard_backend_pipeline/tests/test_auth_lifecycle.py
```

The route contract compares frontend literal paths with registered FastAPI and
Flask routes. It does not execute every workflow or discover arbitrary dynamically
constructed suffixes. Set `PESAGUARD_ADMIN_SOURCE` to the admin `src` directory if
the checkouts are not siblings; API-only CI skips that cross-repository check.

Verified on 2026-12-07: admin tests and production build; 134 API tests using an
isolated test database, including route registration, refresh/logout, permissions,
MFA, and CORS. No real-account browser sign-in or provider delivery was verified.
The workspace API `.env` declares production, so it was not used to launch a
local integration server or changed to enable local access.

Production remains outside this local task. Read-only checks on 2026-12-07 found
admin DNS unresolved, API liveness HTTP 200, admin-origin preflight HTTP 403
(`cors_origin_denied`), and `/api/v1/admin/session` HTTP 404. No deployment was made.

### Admin workspace redesign and integration verification (2026-12-07)

All implemented workspaces use `src/workspace-theme.css`: forest navigation,
white working surfaces, consistent table/form hierarchy, responsive layouts,
visible keyboard focus, and reduced-motion support. Navigation shows available
workspaces first; “Show unavailable modules” exposes the existing unimplemented
modules. This does not add backend support for billing, risk rules, blocklists,
or other previously unavailable modules.

The API client retains credentialed requests and single-flight session refresh,
adds a 20-second request deadline, restricts request paths to `/api/v1/`, and
sanitizes upstream service failures. Notification review now requires an actual
operator reason and evidence reference, validates response payloads, and preserves
its idempotency key for retries. Loading or failed requests do not display a
successful empty queue.

Verification in this workspace: production frontend build, frontend unit suites,
API frontend-route registration test, and 43 focused API authorization/M-Pesa/
analytics tests passed. Browser management checks use isolated fixtures, including
notification review and service errors; they do not establish live delivery or
real-account authentication.

Production blocker rechecked at 2026-12-07 14:22 UTC: an unauthenticated GET to
`https://api.pesaguard.co.ke/api/v1/admin/session` with Origin
`https://admin.pesaguard.co.ke` returned HTTP 404 and no
`Access-Control-Allow-Origin` header. The local API mounts this route. Deploying
the matching API entrypoint and allowing the exact admin origin with credentials
are required before a real Super Admin login and authenticated end-to-end checks.
No production deployment or production administrative mutation was performed.

The final browser sweep passed for all 39 implemented routes at 1440px and 390px
under simulated API failure. The focused action checks also passed using fixtures.
Run `npm run check:api` for a read-only production routing/CORS check; it exits
nonzero for missing routes or invalid credentialed CORS. Override
`VITE_PESAGUARD_API_BASE_URL` and `PESAGUARD_ADMIN_ORIGIN` to check staging.

Live checker result on 2026-12-07: session, overview, and services each returned
404 without credentialed admin-origin CORS; the admin preflight returned 403.
These are unresolved production release blockers, not passing integration checks.

### Stage the Admin and Core release together

For the staging reviewer rollout, include [Core PR #172](https://github.com/Victor-Kipruto-Rop/api.pesaguard/pull/172) with the Admin Core changes. It fixes password sign-in when `PESAGUARD_MFA_POLICY` is configured; keep the policy and MFA in place. Confirm the Core image digest and build revision separately. The health page reports a configured release label, which may not identify a commit.

1. Verify that the Admin build targets the intended environment. Set the **build-time**
   `VITE_PESAGUARD_API_BASE_URL` to its exact HTTPS API origin. The active client does
   not read `VITE_ADMIN_API_BASE_URL`. Never mix a staging Admin build and production
   API credentials. Deploy the built `dist/` with SPA routing for deep links.
   When building the Admin Docker image, set the same origin using the
   `VITE_PESAGUARD_API_BASE_URL` build argument. Setting it only on the running
   Nginx container cannot change the already-built frontend.
   A public 503 must be resolved in hosting/routing before API CORS can help.
2. On the matching Core deployment, preserve the existing origins in
   `PESAGUARD_CORS_ALLOWED_ORIGINS` and include the exact HTTPS Admin origin (no
   trailing slash). Never use a wildcard. Reload the Core service using the
   environment's approved release process, not by editing a live container.
   Verify one App/Admin/API origin mapping against the actual staging routes.
   Check the effective non-secret URLs and email provider on Core and the
   communications worker; they can use different environment files. In Core,
   `PESAGUARD_APP_URL` and `PESAGUARD_ADMIN_APP_URL` must match the deployed
   origins and the CORS allowlist. The older staging example used different
   hostnames for links and CORS. Do not add both variants just to pass a probe.
3. Run this before using a real reviewer account (set both values to verified
   addresses from the **same** environment):

   ```sh
   VITE_PESAGUARD_API_BASE_URL=https://api.pesaguard.co.ke \
     PESAGUARD_ADMIN_ORIGIN=https://admin.pesaguard.co.ke npm run check:api
   ```

   A protected route should return 401/403 without credentials, with the exact
   credentialed CORS headers; the sign-in and mutation preflights must also pass.
   The check also loads the onboarding deep link and the built JS asset. It sends
   only GET and OPTIONS; it does not provision accounts or send mail.
4. On staging, sign in as a separately provisioned Super Admin with verified email
   and session MFA. Use a different account to fill a synthetic tenant application.
   Verify that the draft is absent from formal review, then submit it and check the
   exact reference appears. Verify that an applicant cannot approve and that the
   authorized reviewer can review the submitted evidence and record the decision.
   Keep sandbox providers and test data isolated; test accounts must not access the
   separate production environment.
   For a submission accepted before any reviewer was available, use the exact
   application reference after adding the reviewer. Verify the existing submission
   appears without resubmitting. An accepted application is not evidence that a
   reviewer email was queued or delivered.
5. Capture the synthetic reviewer email in an isolated staging mail sink, with
   no delivery to real recipients. After signing in with the staging reviewer,
   verify that its CTA opens the intended Admin origin and selects the exact
   submitted application reference. A passing CORS probe does not validate email
   links: Core builds the reviewer CTA when it queues the email.
6. Separately verify the applicant's submission receipt in the isolated mail sink.
   Run one normal submission and one delayed-consumer case: hold only the
   synthetic applicant-confirmation job, record an Admin decision after final
   submission, then let the job run. The Core worker can skip the receipt if
   review has already advanced the submission state or activated the organization.
   Require exactly one receipt for the accepted reference, with no stale
   “Pending Review” claim after a decision; do not mark email verified if this
   check fails.
7. Before relying on delayed retries, confirm the effective RQ scheduler is
   running for the same isolated Redis database and submission queue, and verify
   a synthetic transient failure is retried. The checked-in worker entrypoint
   does not enable `--with-scheduler`; see [RQ retry requirements](https://python-rq.org/docs/exceptions/#retrying-failed-jobs).
   Before restarting any staging worker, verify the scoped old-job and event
   cleanup completed and that test providers remain isolated.
