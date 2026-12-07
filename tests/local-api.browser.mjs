// Real local integration: no request interception and no auth bypass.
import { chromium } from '../../app.pesaguard/node_modules/playwright-core/index.mjs';
import { readFile, stat } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
const secretFile=new URL('../../api.pesaguard/.local-secrets/admin.json',import.meta.url);
assert.equal((await stat(secretFile)).mode & 0o077,0,'Credential file must be private');
const credentials=JSON.parse(await readFile(secretFile,'utf8'));
assert.equal(credentials.environment,'local-development');
const base='http://127.0.0.1:5180';
function totp(secret) {
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 const bits=[...secret.replace(/=+$/,'')].map(c=>alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
 const key=Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2)));
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const digest=createHmac('sha1',key).update(counter).digest();const offset=digest[19]&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
const browser=await chromium.launch({headless:true});
try {
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 const failures=[],errors=[];
 page.on('pageerror',()=>errors.push('page runtime error'));
 page.on('response',response=>{if(response.url().includes('/api/') && response.status()>=400 && !response.url().endsWith('/auth/refresh')) { const failure={path:new URL(response.url()).pathname,status:response.status()}; failures.push(failure); if(failure.status===403) void response.json().then(body=>console.log('Denied code',body.code??body.error?.code??body.error)).catch(()=>{}); }});
 await page.goto(base);
 await page.getByLabel('Email address',{exact:true}).fill(credentials.email);
 await page.getByLabel('Password',{exact:true}).fill(credentials.password);
 await page.getByLabel('Authenticator code',{exact:true}).fill(totp(credentials.totp_secret));
 const loginResponse=page.waitForResponse(r=>r.url().endsWith('/auth/login'));
 await page.getByRole('button',{name:'Sign in to administration'}).click();
 const login=await loginResponse;
 if(login.status()!==200) {
   const payload=await login.json().catch(()=>({}));
   console.log('Login failed:',login.status(),typeof payload.error==='string'?payload.error:'invalid_response');
 }
 assert.equal(login.status(),200,'Real password + TOTP login must succeed');
 await page.locator('#main-content').waitFor();
 await page.getByRole('heading',{name:'Platform overview',exact:true}).waitFor();
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:'/tmp/admin-live-overview.png',fullPage:true,animations:'disabled'});
 const cookies=await context.cookies();
 const refreshCookie=cookies.find(cookie=>cookie.name==='pesaguard_refresh_token');
 assert(refreshCookie?.httpOnly && refreshCookie.domain==='127.0.0.1','Refresh cookie must be HttpOnly and local');
 const source=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
 const map=source.split('const pagePaths:')[1].split('\n};')[0];
 const paths=[...map.matchAll(/:\s*"(\/[^"\n]*)"/g)].map(match=>match[1]);
 for(const path of paths) {
   console.log('Checking local route',path);
   await page.evaluate(async path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));},path);
   await page.locator('#main-content').waitFor();
   await page.waitForFunction(()=>![...document.querySelectorAll('#main-content [aria-busy=true],#main-content [role=status]')].some(el=>el.getAttribute('aria-busy')==='true' || /^Loading/.test(el.textContent.trim())));
   if(await page.getByRole('alert').count()) console.log('API failures',failures,'UI alerts',await page.getByRole('alert').allInnerTexts());
   assert.equal(await page.getByRole('alert').count(),0,`Unexpected error state at ${path}`);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow at ${path}`);
 }
 await page.goto(base+'/users');
 await page.getByText('Local Platform Admin',{exact:true}).first().waitFor();
 await page.screenshot({path:'/tmp/admin-live-users.png',fullPage:true,animations:'disabled'});
 await page.getByRole('button',{name:'Logout',exact:true}).click();
 await page.getByRole('button',{name:'Sign in to administration'}).waitFor();
 await page.getByRole('button',{name:'Forgot your password?'}).click();
 await page.getByRole('heading',{name:'Reset your password'}).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Recovery screen must fit mobile viewport');
 await page.getByRole('button',{name:'Back to sign in'}).click();
 await page.getByRole('button',{name:'Sign in to administration'}).waitFor();
 assert.equal((await context.request.post(base+'/api/v1/auth/refresh',{data:{}})).status(),401,'Logout must revoke refresh');
 assert.deepEqual(errors,[]);
 assert.deepEqual(failures,[]);
 console.log(`PASS real local password/TOTP login, HttpOnly cookie, refresh, ${paths.length} admin routes, logout and revocation. No responses mocked.`);
} finally { await browser.close(); }
