import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/api.ts", import.meta.url), "utf8");
let moduleNumber = 0;

async function loadAdminApi(environment = { DEV: false, VITE_PESAGUARD_API_BASE_URL: "" }) {
  const executableSource = source.replaceAll(
    "import.meta.env",
    `(${JSON.stringify(environment)})`,
  );
  const { outputText } = ts.transpileModule(executableSource, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const encoded = Buffer.from(outputText).toString("base64");
  return import(`data:text/javascript;base64,${encoded}#${moduleNumber++}`);
}

function jsonResponse(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

test("live API sessions are the default; sample preview requires explicit development opt-in", async () => {
  assert.equal((await loadAdminApi({ DEV: true })).DEVELOPMENT_PREVIEW_ENABLED, false);
  assert.equal((await loadAdminApi({ DEV: true, VITE_PESAGUARD_ADMIN_PREVIEW: "true" })).DEVELOPMENT_PREVIEW_ENABLED, true);
  assert.equal((await loadAdminApi({ DEV: false, VITE_PESAGUARD_ADMIN_PREVIEW: "true" })).DEVELOPMENT_PREVIEW_ENABLED, false);
  assert.equal((await loadAdminApi({ DEV: false })).API_BASE_URL, "https://api.pesaguard.co.ke");
});

test("preview credentials never reach the real API", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error("Unexpected network request"); };
  try {
    const api = await loadAdminApi({ DEV: true });
    await assert.rejects(api.adminRequest("/api/v1/admin/session", api.DEVELOPMENT_PREVIEW_ACCESS_TOKEN), { status: 400 });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("API service failures do not trigger token refresh or retry mutations", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return jsonResponse({ detail: { error: "service_unavailable" } }, 503);
  };
  try {
    const api = await loadAdminApi();
    await assert.rejects(api.adminMutation("/api/v1/admin/action", "valid", {}, { idempotencyKey: "stable-key" }), { status: 503 });
    assert.deepEqual(requests, ["/api/v1/admin/action"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("admin requests refresh an expired token once and retry with the new bearer", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let refreshCount = 0;
  globalThis.fetch = async (url, init) => {
    const request = { url: String(url), init };
    requests.push(request);
    if (request.url.endsWith("/api/v1/auth/refresh")) {
      refreshCount += 1;
      return jsonResponse({
        access_token: refreshCount === 1 ? "expired-token" : "fresh-token",
        session_id: `session-${refreshCount}`,
      });
    }
    if (request.url.endsWith("/api/v1/admin/overview")) {
      return new Headers(init.headers).get("Authorization") === "Bearer fresh-token"
        ? jsonResponse({ organizations: { total: 4 } })
        : jsonResponse({ detail: { error: "session_expired" } }, 401);
    }
    throw new Error(`Unexpected request: ${request.url}`);
  };

  try {
    const api = await loadAdminApi();
    const restored = await api.restoreAdminSession();
    const overview = await api.adminRequest("/api/v1/admin/overview", restored.accessToken);

    assert.deepEqual(overview, { organizations: { total: 4 } });
    assert.equal(refreshCount, 2);
    assert.deepEqual(
      requests
        .filter(({ url }) => url.endsWith("/api/v1/admin/overview"))
        .map(({ init }) => init.headers.get("Authorization")),
      ["Bearer expired-token", "Bearer fresh-token"],
    );
    assert.ok(requests.every(({ init }) => init.credentials === "include"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("admin mutations retain their idempotency key when retried after refresh", async () => {
  const originalFetch = globalThis.fetch;
  const mutationRequests = [];
  let refreshCount = 0;
  globalThis.fetch = async (url, init) => {
    const requestUrl = String(url);
    if (requestUrl.endsWith("/api/v1/auth/refresh")) {
      refreshCount += 1;
      return jsonResponse({
        access_token: refreshCount === 1 ? "expired-token" : "fresh-token",
        session_id: `session-${refreshCount}`,
      });
    }
    if (requestUrl.endsWith("/api/v1/admin/action")) {
      mutationRequests.push(init);
      return new Headers(init.headers).get("Authorization") === "Bearer fresh-token"
        ? jsonResponse({ status: "accepted" })
        : jsonResponse({ detail: { error: "session_expired" } }, 401);
    }
    throw new Error(`Unexpected request: ${requestUrl}`);
  };

  try {
    const api = await loadAdminApi();
    const session = await api.restoreAdminSession();
    const result = await api.adminMutation(
      "/api/v1/admin/action",
      session.accessToken,
      { decision: "approve" },
      { idempotencyKey: "review-request-123" },
    );

    assert.deepEqual(result, { status: "accepted" });
    assert.equal(refreshCount, 2);
    assert.equal(mutationRequests.length, 2);
    assert.ok(mutationRequests.every((request) =>
      new Headers(request.headers).get("Idempotency-Key") === "review-request-123"
      && request.body === JSON.stringify({ decision: "approve" }),
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("server failures are surfaced without refreshing or replaying the request", async () => {
  const originalFetch = globalThis.fetch;
  let refreshCount = 0;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/api/v1/auth/refresh")) {
      refreshCount += 1;
      return jsonResponse({
        access_token: "current-token",
        session_id: "current-session",
      });
    }
    return jsonResponse({ detail: { error: "service_unavailable" } }, 503);
  };

  try {
    const api = await loadAdminApi();
    const session = await api.restoreAdminSession();
    await assert.rejects(
      api.adminRequest("/api/v1/admin/overview", session.accessToken),
      (error) => error.status === 503,
    );
    assert.equal(refreshCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("parallel admin requests share one expired-session refresh", async () => {
  const originalFetch = globalThis.fetch;
  const requestCounts = new Map();
  let refreshCount = 0;
  globalThis.fetch = async (url, init) => {
    const requestUrl = String(url);
    if (requestUrl.endsWith("/api/v1/auth/refresh")) {
      refreshCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return jsonResponse({
        access_token: refreshCount === 1 ? "expired-token" : "fresh-token",
        session_id: `session-${refreshCount}`,
      });
    }
    const requestCount = (requestCounts.get(requestUrl) ?? 0) + 1;
    requestCounts.set(requestUrl, requestCount);
    const token = new Headers(init.headers).get("Authorization");
    if (token !== "Bearer fresh-token") {
      return jsonResponse({ detail: { error: "session_expired" } }, 401);
    }
    return jsonResponse({ requestUrl, requestCount });
  };

  try {
    const api = await loadAdminApi();
    const session = await api.restoreAdminSession();
    const [overview, activity] = await Promise.all([
      api.adminRequest("/api/v1/admin/overview", session.accessToken),
      api.adminRequest("/api/v1/admin/activity", session.accessToken),
    ]);

    assert.equal(refreshCount, 2);
    assert.equal(overview.requestCount, 2);
    assert.equal(activity.requestCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("document downloads and logout use the refreshed token and session id", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let refreshCount = 0;
  globalThis.fetch = async (url, init) => {
    const request = { url: String(url), init };
    requests.push(request);
    if (request.url.endsWith("/api/v1/auth/refresh")) {
      refreshCount += 1;
      return jsonResponse({
        access_token: refreshCount === 1 ? "expired-token" : "fresh-token",
        session_id: `session-${refreshCount}`,
      });
    }
    if (request.url.endsWith("/api/v1/admin/evidence")) {
      return new Headers(init.headers).get("Authorization") === "Bearer fresh-token"
        ? new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } })
        : jsonResponse({ detail: { error: "session_expired" } }, 401);
    }
    if (request.url.endsWith("/api/v1/auth/logout")) {
      return new Headers(init.headers).get("Authorization") === "Bearer fresh-token"
        && JSON.parse(init.body).session_id === "session-2"
        ? jsonResponse({ status: "signed_out" })
        : jsonResponse({ detail: { error: "session_expired" } }, 401);
    }
    throw new Error(`Unexpected request: ${request.url}`);
  };

  try {
    const api = await loadAdminApi();
    const restored = await api.restoreAdminSession();
    const file = await api.adminDownload("/api/v1/admin/evidence", restored.accessToken);
    await api.endAdminSession(restored.accessToken, restored.sessionId);

    assert.equal(file.type, "application/pdf");
    const logout = requests.find(({ url }) => url.endsWith("/api/v1/auth/logout"));
    assert.equal(new Headers(logout.init.headers).get("Authorization"), "Bearer fresh-token");
    assert.deepEqual(JSON.parse(logout.init.body), { session_id: "session-2" });
    assert.equal(refreshCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
