# Authentication page audit

Source: `app.pesaguard/src/app/routing/auth-routes.ts` and
`app.pesaguard/src/features/auth/pages/AuthPages.tsx`.

| Tenant app pages | Admin behavior | Reason |
| --- | --- | --- |
| Sign in, session expired, signed out, access denied | Admin sign-in card and session states | Uses the same identity API, cookie refresh, and server-side Super Admin check. |
| Password recovery, reset, updated | Admin recovery and reset views | Calls the same `/api/auth` endpoints; API reset links currently open the tenant app. Direct admin reset links are also supported. |
| MFA challenge | Admin email-code challenge with resend cooldown; enrolled TOTP on sign-in | The challenge stays bound to the API-issued ID and tenant. Cooldown uses the server timestamp. |
| Email verification, MFA setup, recovery codes, security step-up | Tenant app handoff | These account lifecycle operations use the tenant app's canonical enrollment and step-up routes. Admin access remains denied until verification, onboarding and MFA are complete. |
| Create account, invitation acceptance, account pending, organization onboarding and application status | Tenant app handoff | These create or activate a tenant identity. They do not provision `super-admin` or `manage:all_tenants`. |
| Reauthenticate, account locked, not found, server error | Existing admin error and sign-in states | The admin keeps failures distinct from session expiry; it does not treat API failures as successful sign-in. |

The admin does not grant roles from frontend state. A completed API login is followed
by `/api/v1/admin/session`, which enforces the platform role and global permission.
Credentials and OTPs are never stored by the admin app. The refresh cookie is
HTTP-only and the access token stays in memory.

Local verification: `npm test`, `npm run build`, and `npm run test:local` passed
after the admin auth changes. The local integration exercised password plus TOTP,
session refresh, all 39 implemented admin pages, logout, and refresh revocation.
Email delivery, password reset via a delivered message, and risk-triggered email
challenge delivery were not verified because the local mail provider is disabled.
