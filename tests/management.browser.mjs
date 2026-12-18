// Browser UI regression using isolated API fixtures; no provider or production requests.
import { pathToFileURL } from "node:url";
const modulePath = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const origin = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? 'http://127.0.0.1:5180').origin;
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
const browser = await chromium.launch({ headless: true, executablePath: process.env.PESAGUARD_CHROMIUM, args: ['--no-sandbox'] });
const page = await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[]; page.on('pageerror', e=>errors.push(e.message));
let c2bEnabled = false;
let outcomeFailure = false;
const connection = () => ({id:'integration-a',tenant_id:'tenant-a',organization_id:'org-a',organization_name:'Acacia Trading',environment:'sandbox',account_type:'PAYBILL',shortcode_masked:'••••56',status:'configured',credential_version:2,credentials:{consumer_key:true,consumer_secret:true,callback_secret:true},connection_status:'connected',connection_checked_at:'2026-12-07T12:00:00Z',health_status:'healthy',updated_at:'2026-12-07T12:00:00Z',services:[{code:'C2B',enabled:c2bEnabled,configuration_status:'CONFIGURED',authorization_status:'VERIFIED',verification_status:'VERIFIED',operational_status:c2bEnabled?'ENABLED':'DISABLED',last_verified_at:'2026-12-07T12:00:00Z',last_callback_at:null}],callbacks:[{id:'cb',service_code:'C2B',callback_type:'confirmation',status:'registered',last_received_at:null}]});
const transaction = {id:'tx-a',reference:'REF-A',provider_reference:'REF-A',tenant_id:'tenant-a',source:'mpesa',channel:'C2B',amount:'123456.25',currency:'KES',status:'RECONCILED',ingested_at:'2026-12-07T12:00:00Z'};
const requests=[];
await page.route('**/api/**', async route=>{
 const url=new URL(route.request().url());requests.push(url.pathname+url.search);
 let body;
 if(url.pathname.endsWith('/auth/refresh')) body={access_token:'browser-fixture-token',session_id:'browser-fixture-session'};
 else if(url.pathname.endsWith('/provider-outcomes/unresolved')) {
   if(outcomeFailure) return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'private provider diagnostics'})});
   body={items:[{notification_id:'notice-1',notification_type:'welcome',recipient:'m***@example.test',tenant_id:'tenant-a',created_at:'2026-12-07T12:00:00Z',attempt_count:2,provider_outcome:'outcome_unknown',provider_status:'pending',provider_message_id:null,reconciliation_status:'unresolved',age_seconds:300}]};
 }
 else if(url.pathname.endsWith('/provider-outcomes/notice-1/resolve')) {
   const payload=route.request().postDataJSON();
   assert.equal(payload.reason,'Checked the provider evidence for this message');
   assert.equal(payload.evidence_reference,'ticket:123');
   assert.equal(payload.action,'close_investigation');
   assert.equal(payload.idempotency_key,route.request().headers()['idempotency-key']);
   body={status:'resolved'};
 }
 else if(url.pathname.endsWith('/admin/session')) body={id:'admin',username:'Platform Operator',role:'super-admin'};
 else if(url.pathname.endsWith('/admin/performance')) body={as_of:'2026-12-07T12:00:00Z',window_start:'2026-11-08T00:00:00Z',days:30,reconciliation:{records:12480,average_ms:'18.125',maximum_ms:'192.500',outcomes:{MATCHED:12000,UNMATCHED:480}},imports:{completed:128,failed:3,running:2}};
 else if(url.pathname.endsWith('/admin/mpesa/integrations')) body={items:[connection()],total:1,limit:25,offset:0};
 else if(url.pathname.endsWith('/mpesa/integrations/integration-a/c2b')) {
   const payload=route.request().postDataJSON();
   assert.equal(typeof payload.enabled,'boolean');
   assert.ok(route.request().headers()['idempotency-key']);
   assert.equal(payload.reason,'Confirmed C2B service readiness');
   c2bEnabled=payload.enabled;
   body={integration_id:'integration-a',enabled:c2bEnabled,replayed:false};
 }
 else if(url.pathname.endsWith('/admin/transactions')) body={items:[transaction],total:1,limit:25,offset:0};
 else if(url.pathname.endsWith('/admin/transactions/tx-a')) body={...transaction,organization_id:'org-a',lifecycle_stage:'STORED',version:1,history_limit:100,events:[{id:'e',event_type:'transaction_received',from_state:null,to_state:'RECEIVED',created_at:'2026-12-07T12:00:00Z'}]};
 else if(url.pathname.endsWith('/admin/users')) body={items:[{id:'owner',tenant_id:'tenant-a',username:'Test Owner',email:'owner@example.test',roles:['owner'],status:'active',email_verified:true,onboarding_completed:true,mfa_enabled:true,created_at:'2026-12-01T12:00:00Z'}],total:1,limit:25,offset:0};
 else if(url.pathname.endsWith('/admin/organizations')) body={items:[{id:'org-a',name:'Test Organization',tenant_id:'tenant-a',slug:'test-org',status:url.searchParams.get('status')||'active',onboarding_method:'SELF_SERVICE',created_at:'2026-12-01T12:00:00Z',updated_at:'2026-12-01T12:00:00Z'}],total:1,limit:25,offset:0};
 else if(url.pathname.endsWith('/admin/roles')) body={items:[{name:'super-admin',scope:'platform',permissions:['manage:all_tenants','read:audit_logs']},{name:'owner',scope:'tenant',permissions:['read:transactions']}]};
 else if(url.pathname.endsWith('/admin/services')) body={status:'ok',checks:{database:{status:'ok'}}};
 else return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:'fixture_not_registered'})});
 await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
});
await page.goto(origin + '/performance');
await page.getByText('18.125 ms').waitFor();
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().width >= 240);
await page.screenshot({path:'/tmp/admin-performance-desktop.png',fullPage:true, animations:"disabled"});
await Promise.all([page.waitForResponse(r=>r.url().includes('/performance?days=7')), page.getByLabel('Reporting period').selectOption('7')]);
await page.goto(origin + '/tenants/suspended');
await page.getByRole('heading',{name:'Suspended tenant organizations'}).waitFor();
await page.getByText('Test Organization',{exact:true}).waitFor();
assert(requests.some(r=>r.includes('/admin/organizations?') && r.includes('status=suspended')));
await page.goto(origin + '/transactions/c2b');
await page.getByRole('button',{name:'Inspect REF-A'}).click();
await page.getByRole('heading',{name:'Lifecycle history'}).waitFor();
assert(requests.some(r=>r.includes('/admin/transactions?') && r.includes('channel=C2B')));
assert.equal(await page.getByText('KES 123,456.25',{exact:true}).count(),2);
await page.screenshot({path:'/tmp/admin-transactions-desktop.png',fullPage:true});
await page.goto(origin + '/transactions/failed');
await page.getByRole('button',{name:'Inspect REF-A'}).waitFor();
assert(requests.some(r=>r.includes('/admin/transactions?') && r.includes('failures=true')));
await page.goto(origin + '/users');
await page.getByRole('button',{name:/View Test Owner, account owner/}).click();
await page.getByLabel('Account action').selectOption('disable');
assert(await page.getByRole('button',{name:'Disable account'}).isDisabled());
await page.getByLabel('I confirm this access change for Test Owner.').check();
assert(await page.getByRole('button',{name:'Disable account'}).isEnabled());
await page.screenshot({path:'/tmp/admin-users-desktop.png',fullPage:true, animations:"disabled"});
await page.goto(origin + '/integrations/mpesa/connections');
await page.getByRole('button',{name:'Inspect Acacia Trading'}).click();
assert(await page.getByRole('button',{name:'Enable C2B',exact:true}).isDisabled());
await page.getByLabel('Reason',{exact:true}).fill('Confirmed C2B service readiness');
await page.getByLabel('I confirm this change for Acacia Trading (sandbox).').check();
await page.getByRole('button',{name:'Enable C2B',exact:true}).click();
await page.getByText('C2B service state saved and audited.').waitFor();
await page.getByRole('button',{name:'Disable C2B',exact:true}).waitFor();
await page.evaluate(()=>window.scrollTo(0,0));
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
await page.screenshot({path:'/tmp/admin-mpesa-desktop.png',fullPage:true, animations:"disabled"});
await page.goto(origin + '/integrations/mpesa/credentials');
await page.getByRole('button',{name:'Inspect Acacia Trading'}).click();
assert.equal(await page.getByText('Stored encrypted',{exact:true}).count(),3);
await page.setViewportSize({width:390,height:844});
await page.goto(origin + '/integrations/mpesa/callbacks');
await page.getByRole('button',{name:'Inspect Acacia Trading'}).click();
await page.locator('dd').filter({hasText: /^Registered/}).waitFor();
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
await page.screenshot({path:'/tmp/admin-mpesa-mobile.png',fullPage:true, animations:"disabled"});
await page.goto(origin + '/performance');
await page.getByText('18.125 ms').waitFor();
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
await page.screenshot({path:'/tmp/admin-performance-mobile.png',fullPage:true, animations:"disabled"});
assert.deepEqual(errors,[]);
await page.setViewportSize({width:1440,height:1000});
await page.goto(origin + '/notification-outcomes');
await page.getByRole('button',{name:'Close investigation',exact:true}).click();
assert(await page.getByRole('button',{name:'Save review'}).isDisabled());
await page.getByLabel('Review reason').fill('Checked the provider evidence for this message');
await page.getByLabel('Evidence reference').fill('ticket:123');
await page.getByRole('button',{name:'Save review'}).click();
await page.getByText('Review saved. Provider delivery status has not been changed.').waitFor();
await page.screenshot({path:'/tmp/admin-notifications-desktop.png',fullPage:true,animations:'disabled'});
outcomeFailure=true;
await page.reload();
await page.getByRole('region', { name: /Unresolved notification/ }).getByRole('alert').waitFor();
assert.equal(await page.getByText('No unresolved provider outcomes.').count(),0);
assert.equal(await page.getByText('private provider diagnostics').count(),0);
assert.deepEqual(errors,[]);
// Every implemented route must remain usable during an API outage, on both layouts.
await page.route('**/api/**', async route => {
 const path=new URL(route.request().url()).pathname;
 if(path.endsWith('/auth/refresh') || path.endsWith('/admin/session')) return route.fallback();
 return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'private provider diagnostics'})});
});
const appSource=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
const pathMap=appSource.split('const pagePaths:')[1].split('\n};')[0];
const paths=[...pathMap.matchAll(/:\s*"(\/[^"\n]*)"/g)].map(match=>match[1]);
assert(paths.length>=35);
for(const width of [1440,390]) {
 await page.setViewportSize({width,height:1000});
 for(const path of paths) {
   await page.goto(origin + path);
   await page.locator('#main-content').waitFor();
   await page.waitForFunction(()=>!document.querySelector('#main-content')?.textContent.includes('Loading workspace…'));
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
   if(overflow) console.log(await page.evaluate(()=>[...document.querySelectorAll('#main-content *')].filter(el=>el.getBoundingClientRect().right>innerWidth).map(el=>({tag:el.tagName,class:el.className,width:el.getBoundingClientRect().width})).slice(0,12)));
   assert(!overflow,`Overflow: ${path} at ${width}px`);
   assert.equal(await page.getByText('private provider diagnostics').count(),0);
 }
}
assert.deepEqual(errors,[]);
console.log(`Browser checks passed: management actions, notification evidence and error states; ${paths.length} routes at desktop/mobile during API failure. API responses are fixtures.`);
await browser.close();
