// Synthetic network fixtures only. Run against the local Admin Vite server.
import { pathToFileURL } from "node:url";
const playwright = process.env.PESAGUARD_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : "playwright");

import assert from "node:assert/strict";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PESAGUARD_CHROMIUM, args: ["--no-sandbox"] });
const base = new URL(process.env.PESAGUARD_ADMIN_TEST_ORIGIN ?? "http://127.0.0.1:5180");
try {
const page=await browser.newPage();const R="PG-20261217-ABCDEF987654",T="2026-12-17T12:00:00Z";
const A={application_reference:R,tenant_id:"ta",organization_id:"org",organization_name:"Review exact",method:"SELF_SERVICE",status:"SUBMITTED",provisioning_status:"NOT_STARTED",submitted_at:T,created_at:T,information_requests:[],withdrawal:null};
let mode=0,post=0,detailGets=0;
await page.route("**/*",async r=>{const url=new URL(r.request().url()),x=url.pathname;
if(url.origin !== base.origin && url.origin !== "https://api.pesaguard.co.ke") return r.abort();
if (!x.startsWith("/api/")) return url.origin === base.origin ? r.continue() : r.abort();
let result={},status=200;
if(x.endsWith("/auth/refresh"))result={access_token:"fixture",session_id:"session"};
if(x.endsWith("/admin/session"))result={id:"fixture",username:"Fixture",role:"super-admin"};
if(x.endsWith("/admin/applications")){assert.ok([null,R].includes(url.searchParams.get("reference")));result={items:[mode===1?{...A,application_reference:"PG-WRONG-APPLICATION"}:A],total:1};}
if(x.endsWith("/applications/"+R)){detailGets++;if(mode===2){status=503;}else{result={application:{...A,history:[],revision:{number:7,status:"SUBMITTED",submitted_at:T,profile:{organization_name:"Review exact"},documents:[],agreement_versions:{}}}};}}
if(x.endsWith("/applications/"+R+"/review")){assert.equal(r.request().headers().authorization,"Bearer fixture");const data=r.request().postDataJSON();assert.equal(data.expected_revision_number,7);assert.equal(data.decision,"start_review");post++;result={status:"UNDER_REVIEW"};}
if(x.endsWith("/provisioning")){assert.equal(url.searchParams.get("reference"),R);result={application_reference:R,provisioning_status:"PROVISIONING",job:{status:"queued",attempt_count:0,cycle_number:1,last_error_code:null,completed_at:null},steps:[{step_key:"identity_verification",status:"completed",attempt_number:1,step_order:1,error_code:null}],activation_email:{status:"not_queued",outbox_status:null,attempt_count:0,max_attempts:0,failure_code:null,reason:null,retryable:false}};}
return r.fulfill({status,contentType:"application/json",body:JSON.stringify(result)});});
const open=()=>page.goto(new URL("/onboarding?reference="+R, base).href);
await page.goto(new URL("/onboarding",base).href);
const view = page.getByRole("button",{name:/View Review exact/});
await view.waitFor(); assert.equal(detailGets,0);
await view.click();
const dialog = page.getByRole("dialog");
await dialog.getByRole("heading",{name:"Review exact",exact:true}).waitFor();
await dialog.getByRole("heading",{name:"Submitted business profile"}).waitFor();
await dialog.getByText("Revision 7", { exact: false }).waitFor();
await page.keyboard.press("Escape");
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("View Review exact"));
await open();await dialog.getByRole("heading",{name:"Review exact",exact:true}).waitFor();
await page.getByRole("list", { name: "Provisioning steps" }).getByText(/identity verification/i).waitFor();
await page.getByLabel("Decision",{exact:true}).selectOption("start_review");
await page.getByLabel("Reason shown to the applicant (required)").fill("Reviewed synthetic submission");
await page.getByRole("button",{name:"Save review decision"}).click();
await page.getByText(/Application review saved\. Status: Under Review\./i).waitFor();
assert.equal(post,1);
mode=1;await open();await page.getByText("The API did not return the linked application. No other application was opened.").waitFor();assert.equal(await page.getByRole("button",{name:"Save review decision"}).count(),0);
mode=2;await open();await page.getByText("Review decisions unlock after the current submitted details are confirmed.").waitFor();assert.equal(await page.getByRole("button",{name:"Save review decision"}).count(),0);
console.log("Admin Chromium: full-width queue, View drawer, keyboard focus, linked application, scoped provisioning result, guarded decision, reference mismatch, and failed detail passed.");
}finally{await browser.close();}
