export const API_BASE_URL = (
  import.meta.env.VITE_PESAGUARD_API_BASE_URL
  ?? (import.meta.env.DEV ? "" : "https://api.pesaguard.co.ke")
).replace(/\/+$/, "");

export const DEVELOPMENT_PREVIEW_ACCESS_TOKEN = "pesaguard-dev-preview";
export const DEVELOPMENT_PREVIEW_ENABLED = import.meta.env.DEV
  && import.meta.env.VITE_PESAGUARD_ADMIN_PREVIEW === "true";

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

/** Identity setup belongs to Core's account portal, not to an Admin signup flow. */
export class AdminAccountSetupRequired extends AdminApiError {
  constructor(readonly kind: "email" | "authenticator" | "account", status: number) {
    super(kind === "email" ? "Verify your email in the PesaGuard account portal, then return here."
      : kind === "authenticator" ? "Set up your authenticator in the PesaGuard account portal, then return here."
      : "Complete account verification in the tenant app, then check your administrator session here.", status);
    this.name = "AdminAccountSetupRequired";
  }

  get title(): string {
    return this.kind === "email" ? "Verify your email"
      : this.kind === "authenticator" ? "Set up your authenticator" : "Complete your account setup";
  }
}

export class AdminEmailChallenge extends AdminApiError {
  constructor(readonly challengeId: string, readonly tenantId: string, readonly maskedEmail: string, readonly resendAvailableAt: string) {
    super("Enter the six-digit code sent to your email.", 403);
  }
}

function rejectDevelopmentPreviewToken(accessToken: string): void {
  if (import.meta.env.DEV && accessToken === DEVELOPMENT_PREVIEW_ACCESS_TOKEN) {
    throw new AdminApiError(
      "Live data and administrative actions require a real platform administrator session.",
      400,
    );
  }
}

type RestoredAdminSession = {
  accessToken: string;
  sessionId: string;
};

let refreshInFlight: Promise<RestoredAdminSession> | null = null;
let activeSession: RestoredAdminSession | null = null;

function apiUrl(path: string): string {
  if (!path.startsWith("/api/v1/") || path.includes("\\")) {
    throw new AdminApiError("Invalid API request path.", 400);
  }
  return `${API_BASE_URL}${path}`;
}

async function fetchWithDeadline(url: string, options: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  if (response.status >= 500) {
    throw new AdminApiError("The PesaGuard API is temporarily unavailable. Try again.", response.status);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AdminApiError("The API returned an invalid response.", response.status);
  }
  return payload as Record<string, unknown>;
}

function errorMessage(payload: Record<string, unknown>): string {
  const detail = payload.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "error" in detail) {
    const error = (detail as { error?: unknown }).error;
    if (typeof error === "string") return error.replaceAll("_", " ");
  }
  if (typeof payload.error === "string") return payload.error.replaceAll("_", " ");
  if (payload.error && typeof payload.error === "object" && "code" in payload.error) {
    const code = (payload.error as { code?: unknown }).code;
    if (typeof code === "string") return code.replaceAll("_", " ");
  }
  return "The request could not be completed.";
}

export function restoreAdminSession(): Promise<RestoredAdminSession> {
  if (!refreshInFlight) {
    refreshInFlight = requestAdminSessionRefresh()
      .then((session) => {
        activeSession = session;
        return session;
      })
      .catch((error: unknown) => {
        activeSession = null;
        throw error;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export async function signInAdmin(email: string, password: string, mfaCode: string): Promise<void> {
  let response: Response;
  try {
    response = await fetchWithDeadline(apiUrl("/api/v1/auth/login"), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password, mfa_code: mfaCode.trim(), next: "/" }),
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new AdminApiError("The PesaGuard API is currently unreachable.", 0);
  }
  const payload = await readJson(response);
  if (!response.ok) {
    if (payload.error === "login_email_mfa_required"
      && typeof payload.login_challenge_id === "string"
      && typeof payload.login_challenge_tenant_id === "string"
      && typeof payload.login_challenge_resend_available_at === "string") {
      throw new AdminEmailChallenge(payload.login_challenge_id, payload.login_challenge_tenant_id,
        typeof payload.masked_login_email === "string" ? payload.masked_login_email : "your email",
        payload.login_challenge_resend_available_at);
    }
    if (payload.error === "email_verification_required") throw new AdminAccountSetupRequired("email", response.status);
    if (payload.error === "mfa_enrollment_required") throw new AdminAccountSetupRequired("authenticator", response.status);
    throw new AdminApiError(response.status === 401
      ? "Check your email, password and authenticator code."
      : response.status === 429 ? "Too many sign-in attempts. Wait before trying again."
      : "Sign-in could not be completed. Check your account access and try again.", response.status);
  }
  if (response.status === 202 || !payload.access_token || !payload.session_id) {
    throw new AdminAccountSetupRequired("account", 403);
  }
  if (typeof payload.access_token !== "string" || typeof payload.session_id !== "string"
    || payload.email_verified !== true || payload.onboarding_completed !== true) {
    throw new AdminApiError("A verified account with completed onboarding is required.", 403);
  }
  activeSession = { accessToken: payload.access_token, sessionId: payload.session_id };
}

export async function verifyAdminEmailChallenge(challenge: AdminEmailChallenge, code: string): Promise<void> {
  let response: Response;
  try {
    response = await fetchWithDeadline(apiUrl("/api/v1/auth/login/email-otp/verify"), {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ challenge_id: challenge.challengeId, tenant_id: challenge.tenantId, code }),
      credentials: "include", cache: "no-store",
    });
  } catch { throw new AdminApiError("The PesaGuard API is currently unreachable.", 0); }
  const payload = await readJson(response);
  if (!response.ok) throw new AdminApiError(response.status === 429 ? "Too many code attempts. Wait before retrying." : "The code is invalid or expired.", response.status);
  if (typeof payload.access_token !== "string" || typeof payload.session_id !== "string"
    || payload.email_verified !== true || payload.onboarding_completed !== true) {
    throw new AdminApiError("A verified account with completed onboarding is required.", 403);
  }
  activeSession = { accessToken: payload.access_token, sessionId: payload.session_id };
}

export async function resendAdminEmailChallenge(challenge: AdminEmailChallenge): Promise<AdminEmailChallenge> {
  let response: Response;
  try {
    response = await fetchWithDeadline(apiUrl("/api/v1/auth/login/email-otp/resend"), {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ challenge_id: challenge.challengeId, tenant_id: challenge.tenantId }),
      credentials: "include", cache: "no-store",
    });
  } catch { throw new AdminApiError("The PesaGuard API is currently unreachable.", 0); }
  const payload = await readJson(response);
  if (payload.error === "login_email_mfa_required"
    && typeof payload.login_challenge_resend_available_at === "string") {
    return new AdminEmailChallenge(challenge.challengeId, challenge.tenantId, challenge.maskedEmail,
      payload.login_challenge_resend_available_at);
  }
  throw new AdminApiError(response.status === 429 ? "Too many requests. Wait before retrying." : "The code could not be resent.", response.status);
}

async function publicAuthPost(path: "/api/auth/forgot-password" | "/api/auth/reset-password", body: Record<string, string>): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetchWithDeadline(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new AdminApiError("The PesaGuard API is currently unreachable.", 0);
  }
  const payload = await readJson(response);
  if (!response.ok) throw new AdminApiError(
    response.status === 429 ? "Too many requests. Wait before trying again."
      : response.status === 400 ? "The link or request is invalid or expired."
      : "The request could not be completed. Try again.", response.status,
  );
  return payload;
}

export async function requestAdminPasswordReset(email: string): Promise<void> {
  const result = await publicAuthPost("/api/auth/forgot-password", { email: email.trim().toLowerCase() });
  if (result.status !== "accepted") throw new AdminApiError("The API did not confirm the request.", 502);
}

export async function completeAdminPasswordReset(token: string, password: string): Promise<void> {
  const result = await publicAuthPost("/api/auth/reset-password", { token: token.trim(), new_password: password });
  if (result.status !== "success") throw new AdminApiError("The API did not confirm the password change.", 502);
}

async function requestAdminSessionRefresh(): Promise<RestoredAdminSession> {
  let response: Response;
  try {
    response = await fetchWithDeadline(apiUrl("/api/v1/auth/refresh"), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: "{}",
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new AdminApiError("The PesaGuard API is currently unreachable.", 0);
  }
  const payload = await readJson(response);
  if (!response.ok) throw new AdminApiError(errorMessage(payload), response.status);
  const accessToken = typeof payload.access_token === "string" ? payload.access_token : "";
  const sessionId = typeof payload.session_id === "string" ? payload.session_id : "";
  if (!accessToken || !sessionId) {
    throw new AdminApiError("The API did not return a valid session.", 502);
  }
  return { accessToken, sessionId };
}

export async function adminRequest<T>(
  path: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<T> {
  return authorizedRequest<T>(path, accessToken, { signal });
}

export async function adminMutation<T>(
  path: string,
  accessToken: string,
  payload: unknown,
  options: {
    method?: "POST" | "PATCH";
    idempotencyKey?: string;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers = new Headers({
    Accept: "application/json",
    "Content-Type": "application/json",
  });
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  return authorizedRequest<T>(path, accessToken, {
    method: options.method ?? "POST",
    headers,
    body: JSON.stringify(payload),
    signal: options.signal,
  });
}

export async function adminDownload(
  path: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await authenticatedFetch(path, accessToken, {
    method: "GET",
    headers: {
      Accept: "application/pdf, image/jpeg, image/png",
    },
    signal,
  });
  if (!response.ok) {
    const payload = await readJson(response);
    throw new AdminApiError(errorMessage(payload), response.status);
  }
  const contentType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (!["application/pdf", "image/jpeg", "image/png"].includes(contentType ?? "")) {
    throw new AdminApiError("The API returned an unsupported document format.", 502);
  }
  const file = await response.blob();
  if (file.size === 0) {
    throw new AdminApiError("The API returned an empty document.", 502);
  }
  return file;
}

async function authorizedRequest<T>(
  path: string,
  accessToken: string,
  options: RequestInit,
): Promise<T> {
  const response = await authenticatedFetch(path, accessToken, options);
  const payload = await readJson(response);
  if (!response.ok) throw new AdminApiError(errorMessage(payload), response.status);
  return payload as T;
}

async function authenticatedFetch(
  path: string,
  accessToken: string,
  options: RequestInit,
  optionsAfterRefresh?: (session: RestoredAdminSession) => RequestInit,
): Promise<Response> {
  rejectDevelopmentPreviewToken(accessToken);
  const send = async (token: string, requestOptions: RequestInit): Promise<Response> => {
    const headers = new Headers(requestOptions.headers);
    if (!headers.has("Accept")) headers.set("Accept", "application/json");
    headers.set("Authorization", `Bearer ${token}`);
    try {
      return await fetchWithDeadline(apiUrl(path), {
        ...requestOptions,
        headers,
        credentials: "include",
        cache: "no-store",
      });
    } catch (error) {
      if (requestOptions.signal?.aborted) throw error;
      throw new AdminApiError("The PesaGuard API is currently unreachable.", 0);
    }
  };

  const knownSession = activeSession && activeSession.accessToken !== accessToken
    ? activeSession
    : null;
  const requestToken = knownSession?.accessToken ?? accessToken;
  const requestOptions = knownSession && optionsAfterRefresh
    ? optionsAfterRefresh(knownSession)
    : options;
  const response = await send(requestToken, requestOptions);
  if (response.status !== 401) return response;

  const priorSession = activeSession;
  const refreshed = priorSession && priorSession.accessToken !== requestToken
    ? priorSession
    : await restoreAdminSession();
  if (
    refreshed.accessToken === requestToken
    && (!priorSession || refreshed.sessionId === priorSession.sessionId)
  ) {
    return response;
  }
  return send(
    refreshed.accessToken,
    optionsAfterRefresh?.(refreshed) ?? options,
  );
}

export async function endAdminSession(
  accessToken: string,
  sessionId: string,
): Promise<void> {
  rejectDevelopmentPreviewToken(accessToken);
  const currentSession = activeSession ?? { accessToken, sessionId };
  const logoutOptions = (session: RestoredAdminSession): RequestInit => ({
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ session_id: session.sessionId }),
  });
  const response = await authenticatedFetch(
    "/api/v1/auth/logout",
    currentSession.accessToken,
    logoutOptions(currentSession),
    logoutOptions,
  );
  const payload = await readJson(response);
  if (!response.ok) throw new AdminApiError(errorMessage(payload), response.status);
  activeSession = null;
}

export function googleSignInUrl(): string {
  return `${apiUrl("/api/v1/auth/google")}?next=%2F`;
}

export function emailTemplatePreviewPath(templateKey: string): string {
  return `/communications/email-templates/preview/${encodeURIComponent(templateKey)}`;
}

export function getEmailTemplatePreviewCatalog(
  accessToken: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return adminRequest("/api/v1/admin/email-templates/catalog", accessToken, signal);
}

export function getEmailTemplatePreview(
  templateKey: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return adminRequest(
    `/api/v1/admin/email-templates/${encodeURIComponent(templateKey)}/preview`,
    accessToken,
    signal,
  );
}
