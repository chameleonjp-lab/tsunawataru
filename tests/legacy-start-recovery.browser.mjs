import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes,createRequire} from "node:module";
const engines=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const source=await readFile(new URL("../src/ranking.ts",import.meta.url),"utf8");
const fixtureRpc="https://isolated-tsunawataru-rpc.test";
const raw=source.replace(/https:\/\/[a-z0-9]+\.supabase\.co/g,fixtureRpc);
assert.ok(raw!==source && !raw.includes(".supabase.co"),"browser fixture must not embed a production endpoint");
const code=stripTypeScriptTypes(raw.replace('from "./progress"','from "/progress.js"').replace('from "./guest-count-batch"','from "/guest.js"'));
const fake="https://fixture.example";
const start=Date.parse("2026-12-06T14:59:59Z");
const webkit=process.env.TEST_BROWSER==="webkit";
const browser=await (webkit?engines.webkit:engines.chromium).launch({args:webkit?[]:["--no-sandbox"],executablePath:process.env.BROWSER_PATH||process.env.CHROMIUM_PATH||undefined});
try{
for(const mode of ['receipts-rejected','all-rejected','meta-read-denied']){
const allWritesBlocked=mode!=='receipts-rejected';
const denyOnReopen=mode==='meta-read-denied';
console.log('Legacy storage fixture mode: '+(allWritesBlocked?'all writes blocked':'start-record write blocked'));
let calls=[],fail=true;
const context=await browser.newContext({serviceWorkers:"block"});
await context.addInitScript(({start,allWritesBlocked})=>{
 Date.now=()=>window.testNow??start;
 const get=IDBObjectStore.prototype.get;
 IDBObjectStore.prototype.get=function(key){
   if(window.denyRetryRead && this.name==='meta' && key==='retry'){
     window.metaReadDeniedCount=(window.metaReadDeniedCount||0)+1;
     throw new DOMException('fixture retry deadline temporarily unreadable','SecurityError');
   }
   return get.call(this,key);
 };
 const set=Storage.prototype.setItem;
 Storage.prototype.setItem=function(k,v){
   if(allWritesBlocked || k.startsWith("tsunawataru.v1.queue."))throw new DOMException("fixture quota","QuotaExceededError");
   return set.call(this,k,v);
 };
},{start,allWritesBlocked});
const cors={"access-control-allow-origin":"*","access-control-allow-methods":"POST","access-control-allow-headers":"apikey,content-type","access-control-expose-headers":"retry-after"};
await context.route("**/*",async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==fake){
   if(u.origin!==fixtureRpc||!u.pathname.startsWith("/rest/v1/rpc/"))return route.abort();
   if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
   assert.equal(req.method(),"POST");
   calls.push([u.pathname.split("/").at(-1),req.postDataJSON()]);
   return fail?route.fulfill({status:503,headers:{...cors,"retry-after":"600"},body:"isolated failure"}):route.fulfill({status:200,headers:cors,json:true});
 }
 const scripts={"/ranking.js":code,"/progress.js":"export const gameURL=location.origin+'/'","/guest.js":"export const createGuestCounter=()=>({record(){throw Error('unexpected batch fallback')},async flush(){}})"};
 if(scripts[u.pathname])return route.fulfill({contentType:"text/javascript",body:scripts[u.pathname]});
 if(u.pathname!=="/")return route.abort();
 return route.fulfill({contentType:"text/html",body:'<script type="module">import {createRanking} from "/ranking.js"; window.rank=createRanking(()=>{});</script>'});
});
async function open(deny=false){
 const page=await context.newPage();await page.addInitScript(deny=>{window.denyRetryRead=deny;},deny);
 await page.goto(fake);await page.waitForFunction(()=>window.rank);return page;
}
let page=await open();
const busy=page.waitForResponse(r=>r.status()===503 && r.url().endsWith("tsunawataru_start_v1"));
const play=await page.evaluate(()=>window.rank.begin(""));
// The client cancels the 503 body after reading Retry-After. Chromium need not
// report a body completion event. The stored retry gate below verifies handling.
await busy;
if(!allWritesBlocked) await page.waitForFunction(()=>localStorage.getItem("tsunawataru.v1.anonymous-start-retry"));
else await page.waitForFunction(async()=>await new Promise(resolve=>{
 const req=indexedDB.open("tsunawataru-legacy-start-outbox",2);
 req.onerror=()=>resolve(false);
 req.onsuccess=()=>{const db=req.result;const tx=db.transaction("meta");const q=tx.objectStore("meta").get("retry");tx.oncomplete=()=>{db.close();resolve(q.result?.failures===1)};tx.onabort=()=>resolve(false)};
}));
assert.equal(calls.length,1);
assert.equal(play.time,start);
assert.equal(calls[0][1].p_play_id,play.id);
assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("tsunawataru.v1.queue."))),false);
const saved=await page.evaluate(()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open("tsunawataru-legacy-start-outbox",2);
 req.onerror=()=>reject(req.error);
 req.onsuccess=()=>{const db=req.result;const tx=db.transaction("starts");const q=tx.objectStore("starts").getAll();tx.oncomplete=()=>{db.close();resolve(q.result)};tx.onabort=()=>reject(tx.error);};
}));
assert.deepEqual(saved,[{...play,cm:null}],"the original time and identifier survive, not just an increment");
await page.close();
fail=false;
console.log('Legacy storage fixture: reopen tabs after durable save');
const [left,right]=await Promise.all([open(denyOnReopen),open(denyOnReopen)]);
page=left;
const at=async t=>Promise.all([left,right].map(p=>p.evaluate(t=>{window.testNow=t;window.rank.retry()},t)));
await at(start+599999);
if(denyOnReopen) {
  for(let i=0;i<25;i++) {
    const reads=await Promise.all([left,right].map(p=>p.evaluate(()=>window.metaReadDeniedCount||0)));
    if(reads.some(Boolean))break;
    await new Promise(r=>setTimeout(r,40));
  }
  const reads=await Promise.all([left,right].map(p=>p.evaluate(()=>window.metaReadDeniedCount||0)));
  assert.ok(reads.some(Boolean),"the fixture must actually deny at least one deadline read");
}
await new Promise(r=>setTimeout(r,180));
assert.equal(calls.length,1,mode+": the original 600s backoff also gates fallback recovery");
if(denyOnReopen) {
  await Promise.all([left,right].map(p=>p.evaluate(()=>{window.denyRetryRead=false;})));
  await at(start+599999);
  await new Promise(r=>setTimeout(r,180));
  assert.equal(calls.length,1,"a readable future deadline still blocks sending");
}
await at(start+600001);
for(let i=0;i<25&&calls.length<2;i++)await new Promise(r=>setTimeout(r,80));
assert.deepEqual(calls.map(([method,body])=>[method,body.p_play_id]),Array(2).fill(["tsunawataru_start_v1",play.id]),"reopening after storage and temporary send failure must retry the original legacy receipt");
await page.waitForFunction(()=>localStorage.getItem("tsunawataru.v1.anonymous-start-retry")===null);
await at(start+900000);
await new Promise(r=>setTimeout(r,180));
assert.equal(calls.length,2,"two recovering tabs cannot send the acknowledged receipt again");
await Promise.all([left.close(),right.close()]);
const after=await open();
await after.evaluate(t=>{window.testNow=t;window.rank.retry()},start+1200000);
await new Promise(r=>setTimeout(r,180));
assert.equal(calls.length,2,"accepted entry is not replayed after a second restart");
console.log("PASS legacy ID and timestamp, 600s backoff, renewal, and ACK removal; no batch request. All writes blocked: "+allWritesBlocked);
await context.close();
}
}finally{await browser.close();}
