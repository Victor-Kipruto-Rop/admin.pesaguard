# Developer design reuse in Admin authentication

The visual reference is the Developer frontend's auth frame and glass styles
(`src/pages/auth/AuthPages.tsx`, `src/styles/developer-auth-glass.css`).
Admin reuses the same sticky brand/support bar, centered glass card, field and
verification layouts, quiet focus styles, and password-completion dialog.
The Developer API client, session storage, and account-creation flows are not
part of the port.

| Screen | Admin API behavior |
| --- | --- |
| Sign in | Core `POST /api/v1/auth/login`: email, password, and enrolled authenticator code. |
| Additional email verification for sign-in | Core `POST /api/v1/auth/login/email-otp/verify`. Resend uses `/api/v1/auth/login/email-otp/resend`. Both retain the challenge ID and tenant from Core; the resend button uses the server deadline. |
| Forgot password | Core `POST /api/auth/forgot-password`. Shows a neutral receipt that does not confirm whether an account exists. |
| Reset password | Core `POST /api/auth/reset-password` with the reset token and new password. Missing tokens never submit. The completion dialog only appears after server confirmation; the token is removed from the URL. Core-generated reset links still use its configured account portal unless separately changed. |
| Check session, access denied, service error | Core `POST /api/v1/auth/refresh` and `GET /api/v1/admin/session`. An Admin dashboard is not mounted until the session endpoint and the identity-role check pass. |
| Email verification, authenticator enrollment, account setup | API-indicated account setup states show a matching screen and link to the canonical PesaGuard account portal. These are not alternative ways to gain admin privileges. |
| Self-serve signup, Developer invitations, new workspaces, Developer recovery-code enrollment | Not exposed from Admin. These are identity or workspace lifecycle flows, not administrator provisioning. |

A successful Core login is not an Admin grant. The server still requires the
Super Admin role, global permission, and verified privileged MFA. The Admin
access token stays in memory and the refresh cookie remains HTTP-only.
No role, password, or OTP is stored by the authentication UI.

## Verification

Run `npm test` and `npm run build`. With a normal local Vite dev or preview
server running, run `node tests/admin-auth.browser.mjs` using a locally installed
Playwright and Chromium. The test does not contact the real API or an identity
provider. Optional environment variables: `PESAGUARD_ADMIN_TEST_ORIGIN`
(loopback only), `PLAYWRIGHT_MODULE` (installed module path), and `CHROMIUM_PATH`.
It covers reset and OTP payloads, deliberate denial of a tenant owner after
successful password/OTP, Super Admin authorization, and three screen widths.

Live privileged sign-in and mail delivery require a separate, approved test on
a provisioning-ready staging environment. A browser fixture is not a live
administrator session or an email-delivery check.
