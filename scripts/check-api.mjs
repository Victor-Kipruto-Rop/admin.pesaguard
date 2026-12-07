// Read-only deployment check. No credentials or administrative mutations are sent.
const base = (process.env.VITE_PESAGUARD_API_BASE_URL || 'https://api.pesaguard.co.ke').replace(/\/+$/, '');
const origin = process.env.PESAGUARD_ADMIN_ORIGIN || 'https://admin.pesaguard.co.ke';
let failed = false;
for (const path of ['/api/v1/admin/session', '/api/v1/admin/overview', '/api/v1/admin/services']) {
  try {
    const response = await fetch(`${base}${path}`, { headers: { Origin: origin }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    const authorizedBoundary = [401, 403].includes(response.status);
    const cors = response.headers.get('access-control-allow-origin') === origin && response.headers.get('access-control-allow-credentials') === 'true';
    const passed = authorizedBoundary && cors;
    failed ||= !passed;
    console.log(`${passed ? 'PASS' : 'FAIL'} ${path}: HTTP ${response.status}; credentialed admin-origin CORS ${cors ? 'present' : 'missing'}`);
  } catch {
    failed = true;
    console.log(`FAIL ${path}: request failed or timed out`);
  }
}
try {
  const response = await fetch(`${base}/api/v1/admin/session`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization,content-type' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
  const headers = (response.headers.get('access-control-allow-headers') || '').toLowerCase().split(',').map(value => value.trim());
  const passed = response.ok && response.headers.get('access-control-allow-origin') === origin && response.headers.get('access-control-allow-credentials') === 'true' && ['authorization','content-type'].every(header => headers.includes(header));
  failed ||= !passed;
  console.log(`${passed ? 'PASS' : 'FAIL'} admin preflight: HTTP ${response.status}`);
} catch {
  failed = true;
  console.log('FAIL admin preflight: request failed or timed out');
}
console.log('This checks routing and CORS only. Real-account login and authenticated workflows require separate verification.');
process.exitCode = failed ? 1 : 0;
