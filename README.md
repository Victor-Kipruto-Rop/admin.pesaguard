# Admin/API local integration

Normal `npm run dev` uses real API sessions. Sample data is available only with
`VITE_PESAGUARD_ADMIN_PREVIEW=true` in development; production ignores that flag.

## Run locally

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
