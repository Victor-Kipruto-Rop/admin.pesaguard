import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const run = promisify(execFile);
const shell = '<!doctype html><title>PesaGuard · Platform Control Centre</title><script type="module" crossorigin src="/assets/index-fixture.js"></script><div id="root"></div>';

for (const mode of ["healthy", "bad-deep-link", "wrong-deep-link-build", "bad-asset", "bad-cors"]) {
  test(`Admin release check: ${mode}`, async () => {
    let origin;
    const server = createServer((req, res) => {
      if (req.url === "/" || req.url.startsWith("/onboarding?")) {
        if (mode === "bad-deep-link" && req.url !== "/") {
          res.writeHead(404); res.end(); return;
        }
        res.writeHead(200, { "content-type": "text/html" }); res.end(req.url === "/" ? shell + '<script>/* edge request A */</script>'
          : (mode === "wrong-deep-link-build" ? shell.replace("index-fixture", "index-wrong") : shell)
            + '<script>/* edge request B */</script>'); return;
      }
      if (req.url === "/assets/index-fixture.js") {
        const type = mode === "bad-asset" ? "text/html" : "application/javascript";
        res.writeHead(200, { "content-type": type }); res.end("/* fixture */"); return;
      }
      if (req.url === "/readyz") {
        res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); return;
      }
      res.setHeader("access-control-allow-origin", mode === "bad-cors" ? "*" : origin);
      res.setHeader("access-control-allow-credentials", "true");
      if (req.method === "OPTIONS") {
        res.setHeader("access-control-allow-methods", req.headers["access-control-request-method"]);
        res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"]);
        res.writeHead(204); res.end(); return;
      }
      res.writeHead(401, { "content-type": "application/json" }); res.end("{}");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
    try {
      const command = run(process.execPath, ["scripts/check-api.mjs"], {
        env: { ...process.env, PESAGUARD_ADMIN_ORIGIN: origin, VITE_PESAGUARD_API_BASE_URL: origin },
        timeout: 10000,
      });
      if (mode === "healthy") {
        const { stdout } = await command;
        assert.match(stdout, /PASS Admin entry asset/);
        assert.match(stdout, /PASS Admin onboarding deep link/);
      } else {
        const failure = {
          "wrong-deep-link-build": /FAIL Admin onboarding deep link/,
          "bad-deep-link": /FAIL Admin onboarding deep link/,
          "bad-asset": /FAIL Admin entry asset/,
          "bad-cors": /FAIL OPTIONS POST \/api\/v1\/auth\/login/,
        }[mode];
        await assert.rejects(command, (error) => error.code === 1 && failure.test(error.stdout));
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
