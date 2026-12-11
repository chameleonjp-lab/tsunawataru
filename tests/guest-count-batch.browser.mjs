import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire, stripTypeScriptTypes} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const src=await readFile(new URL('../src/guest-count-batch.ts',import.meta.url),'utf8');
const rawRanking=await readFile(new URL('../src/ranking.ts',import.meta.url),'utf8');
const fakeRpc='https://isolated-tsunawataru-rpc.test';
const ranking=rawRanking.replace(/https:\/\/[a-z0-9]+\.supabase\.co/g,fakeRpc);
assert.ok(ranking!==rawRanking && !ranking.includes('.supabase.co'),'browser fixture must not embed a production endpoint');
const fake='https://fixture.example';
const t=Date.parse('2026-12-06T14:59:59Z');
const id=n=>'83f1e99b-1546-4a6f-8870-'+String(n).padStart(12,'0');
const browser=await chromium.launch({args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const ctx=await browser.newContext({serviceWorkers:'block'});

let phase='open browser';
const tracePhase=name=>{phase=name;console.log('Start count fixture: '+name);};
const timeout=setTimeout(()=>{console.error('Start count fixture timed out: '+phase);process.exit(1);},150_000);
timeout.unref();

const observed=[];
let rejectV2=false;
let waitOnStart=false;
let rejectLegacyOnce=false;
await ctx.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.origin===fakeRpc && url.pathname.startsWith('/rest/v1/rpc/') && route.request().method()==='POST'){
  const method=url.pathname.split('/').pop(), data=route.request().postDataJSON();
  observed.push({method,data});
  if(waitOnStart && method==='tsunawataru_start_v1'){waitOnStart=false;return;}
  if(rejectLegacyOnce&&method==='tsunawataru_start_v1'){
   rejectLegacyOnce=false;
   return route.fulfill({status:503,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'Retry-After','retry-after':'600'},body:'temporarily busy'});
  }
  assert.ok(['tsunawataru_start_v1','tsunawataru_finish_v1','tsunawataru_start_batch_v1'].includes(method));
  if(rejectV2 && method.endsWith('_batch_v1')) return route.abort('failed');
  const payload=method.endsWith('_batch_v1')
   ? {status:'accepted',accepted_through:data.p_from+data.p_play_ids.length-1}:true;
  return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:payload});
 }
 if(url.origin===fakeRpc && url.pathname.startsWith('/rest/v1/rpc/') && route.request().method()==='OPTIONS'){
  return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST',
    'access-control-allow-headers':'apikey,content-type'}});
 }
 if(url.origin!==fake) return route.abort('blockedbyclient');
 const rank=ranking.replace('from "./progress"','from "/progress.js"').replace('from "./guest-count-batch"','from "/guest.js"');
 const bodies={
  '/enabled.js':stripTypeScriptTypes(rank.replace('const guestBatchEnabled = false','const guestBatchEnabled = true')
    .replace('enabled: guestBatchEnabled, send:','enabled: guestBatchEnabled, diagnosticsEnabled:true, send:')),
  '/disabled.js':stripTypeScriptTypes(rank),'/guest.js':stripTypeScriptTypes(src),
  '/progress.js':`export const gameURL=location.origin+location.pathname`,
 };
 if(bodies[url.pathname]) return route.fulfill({contentType:'text/javascript',body:bodies[url.pathname]});
 return route.fulfill({contentType:'text/html',body:`<script type=module>
 import {createGuestOutbox} from '/guest.js';
 import {createRanking} from '/${url.searchParams.has('enabled')?'enabled':'disabled'}.js';
 window.state = []; window.rank = createRanking((...args)=>state.push(args));
 window.makeOutbox = dbName => createGuestOutbox({dbFactory:indexedDB,ranges:IDBKeyRange,uuid:()=>crypto.randomUUID(),dbName,diagnosticsEnabled:dbName.startsWith('rotate-')});
 window.outbox = makeOutbox('isolated-outbox-model');
 </script>`});
});
await ctx.addInitScript(t=>{ Date.now=()=>window.testNow??t; },t);
const tab=async(enabled=false)=>{const page=await ctx.newPage();await page.goto(fake+'/?'+(enabled?'enabled':'disabled'));await page.waitForFunction(()=>window.rank);return page;};
const app=(p,id,time=t)=>p.evaluate(([id,time])=>outbox.append([{id,time,day:new Date(time+9*3600000).toISOString().slice(0,10)}]),[id,time]);
const claim=(p,now,key,close=false)=>p.evaluate(args=>outbox.claim(...args),[now,key,close]);
const settle=(p,packet,result,now)=>p.evaluate(args=>outbox.settle(...args),[packet,result,now,.5]);
const until=async fn=>{for(let i=0;i<230;i++){if(await fn())return;await new Promise(r=>setTimeout(r,30));}assert.fail('timed out');};
try {
 tracePhase("database upgrade and counter scenarios");
 const [p,q]=await Promise.all([tab(),tab()]);
 await p.evaluate(()=>new Promise((resolve,reject)=>{
  const k=indexedDB.open('rotate-compat',1);
  k.onupgradeneeded=()=>{k.result.createObjectStore('state');
    k.result.createObjectStore('receipts',{keyPath:'seq'}).createIndex('id','id',{unique:true});};
  k.onsuccess=()=>{k.result.close();resolve();};k.onerror=()=>reject(k.error);
 }));
 for(const page of [p,q]) await page.evaluate(()=>{window.outbox=makeOutbox('rotate-compat')});
 for(let n=71;n<=73;n++) await app(p,id(n),t + (n===72?-86400000:0));
 const packet=await claim(p,t+65000,'old');
 assert.deepEqual(packet.rows.map(r=>r.id),[id(71),id(72),id(73)]);
 await settle(p,packet,{status:'invalid',reason:'receipt_conflict_or_day_before_rollout',rejection_kind:'day_before_rollout',accepted_through:0,rejected_slot:2},t+66000);
 const prefix=await claim(q,t+126001,'prefix');
 assert.deepEqual(prefix.rows.map(r=>r.id),[id(71)]);
 await settle(q,prefix,{status:'accepted',accepted_through:1},t+127000);
 const reject=await claim(p,t+187001,'reject');
 await settle(p,reject,{status:'invalid',reason:'receipt_conflict_or_day_before_rollout',rejection_kind:'day_before_rollout',accepted_through:1,rejected_slot:2},t+188000);
 await q.reload();await q.waitForFunction(()=>window.makeOutbox);
 await q.evaluate(()=>{window.outbox=makeOutbox('rotate-compat')});
 assert.equal(await claim(q,t+247999,'close',true),null);
 const both=await Promise.all([claim(p,t+248001,'a'),claim(q,t+248001,'b')]);
 assert.equal(both.filter(Boolean).length,1);
 const suffix=both.find(Boolean);
 assert.notEqual(suffix.state.producer,packet.state.producer);
 assert.equal(suffix.rows[0].seq-suffix.state.slotBase,1);
 assert.deepEqual(suffix.rows.map(r=>r.id),[id(73)]);
 assert.equal(await settle(p,reject,{status:'accepted',accepted_through:2},t+248002),null);
 await settle(q,suffix,{status:'accepted',accepted_through:1},t+248003);
 await app(q,id(72),t-86400000);
 assert.equal(await claim(q,t+400000,'done'),null);
 const oldVersion=await q.evaluate(()=>new Promise(resolve=>{
  const k=indexedDB.open('rotate-compat',1);k.onerror=()=>resolve(k.error.name);k.onsuccess=()=>{k.result.close();resolve('unexpected')};
 }));
 assert.equal(oldVersion,'VersionError');
 const held=await q.evaluate(()=>new Promise(resolve=>{const k=indexedDB.open('rotate-compat',2);k.onsuccess=()=>{
   const x=k.result.transaction('state').objectStore('state').get('held:2');
   x.onsuccess=()=>{k.result.close();resolve(x.result)};
 };}));
 assert.equal(held.id,id(72));assert.equal(held.day,new Date(t-86400000+9*3600000).toISOString().slice(0,10));
 // Seed a real v1 rejection for both the legacy ambiguous reason and a hard conflict.
 for (const [db, reason] of [['rotate-halted','receipt_conflict_or_day_before_rollout'],['rotate-conflict','slot_conflict']]) {
  await p.evaluate(({db,reason,receipt,at})=>new Promise((resolve,reject)=>{
   const k=indexedDB.open(db,1);
   k.onupgradeneeded=()=>{
    const state=k.result.createObjectStore('state');
    const receipts=k.result.createObjectStore('receipts',{keyPath:'seq'});
    receipts.createIndex('id','id',{unique:true});
    state.add({producer:crypto.randomUUID(),last:1,ack:0,due:at+60000,failures:0,leaseUntil:0,halted:reason},'current');
    receipts.add(receipt);
   };
   k.onsuccess=()=>{k.result.close();resolve();};k.onerror=()=>reject(k.error);
  }),{db,reason,receipt:{id:id(76),time:t,day:'2026-12-06',seq:1},at:t});
  await p.evaluate(name=>{window.outbox=makeOutbox(name)},db);
  assert.equal(await claim(p,t+59999,'no-early-close',true),null);
  const upgraded=await claim(p,t+60000,'new');
  if (reason==='slot_conflict') { assert.equal(upgraded,null); continue; }
  assert.deepEqual(upgraded.rows,[{id:id(76),time:t,day:'2026-12-06',seq:1}]);
  // An incomplete reply from the old endpoint must never mark a receipt held or counted.
  assert.equal(await settle(p,upgraded,{status:'invalid',reason},t+60001),reason);
  assert.equal(await claim(p,t+300000,'stopped'),null);
 }
 console.log('Candidate browser: v1 upgrade, held original, suffix slot 1, stale response, reload and lease passed');
 const [a,b]=await Promise.all([tab(),tab()]);
 await Promise.all([app(a,id(1)),app(b,id(1)),app(b,id(2),t+2000)]);
 assert.equal(await claim(b,t+59_999,'pre'),null);
 const lease=await Promise.all([claim(a,t+62_000,'A'),claim(b,t+62_000,'B')]);
 assert.equal(lease.filter(Boolean).length,1);
 const first=lease.find(Boolean);
 assert.deepEqual(first.rows.map(r=>r.id).sort(),[id(1),id(2)]);
 assert.deepEqual(first.rows.map(r=>r.day).sort(),['2026-12-06','2026-12-07']);
 await app(a,id(3),t+62_001);
 await settle(a,first,{status:'accepted',accepted_through:1,retry_after_seconds:60},t+62_002);
 assert.equal(await claim(b,t+120_000,'no-close-bypass',true),null);
 const second=await claim(b,t+123_000,'next');
 assert.deepEqual(second.rows.map(r=>r.seq),[2,3]);
 await settle(b,second,null,t+123_001);
 await b.close();
 const restored=await tab();
 const muchLater=t+123_001+365*86400000;
 const retry=await claim(restored,muchLater,'retry');
 assert.equal(retry.state.producer,first.state.producer);
 assert.deepEqual(retry.rows,second.rows);
 await settle(a,second,{status:'invalid',reason:'slot_conflict'},muchLater);
 await settle(restored,retry,{status:'accepted',accepted_through:3},muchLater);
 await app(restored,id(1),muchLater);
 assert.equal(await claim(a,muchLater+60_001,'no-duplicate',true),null);
 for(let i=21;i<56;i++) await app(a,id(i),muchLater+70_000+i);
 const closing=await claim(a,muchLater+71_000,'close-before-minute',true);
 assert.equal(closing.rows.length,30);
 assert.equal(await claim(restored,muchLater+71_000,'still-leased',true),null);
 const expired=await claim(restored,muchLater+91_001,'expired-owner-replaced',true);
 assert.deepEqual(expired.rows,closing.rows);
 await settle(a,closing,{status:'accepted',accepted_through:33},muchLater+91_002);
 assert.equal(await claim(a,muchLater+91_002,'replacement-still-leased',true),null);
 assert.equal(await settle(restored,expired,{status:'invalid',reason:'slot_conflict'},muchLater+91_003),'slot_conflict');
 assert.equal(await claim(restored,muchLater+1_000_000,'halted-records-held',true),null);


 const [earlyTab, lateTab]=await Promise.all([tab(),tab()]);
 await Promise.all([earlyTab,lateTab].map(p=>p.evaluate(()=>window.outbox=window.makeOutbox('isolated-close-rate'))));
 for(let i=200;i<231;i++) await app(earlyTab,id(i),t);
 const firstClose=await claim(earlyTab,t+1,'first-close',true);
 assert.equal(firstClose.rows.length,30);
 await settle(earlyTab,firstClose,{status:'accepted',accepted_through:30},t+2);
 assert.equal(await claim(lateTab,t+3,'second-close',true),null);
 assert.equal(await claim(lateTab,t+60_001,'almost-due',true),null);
 const afterCooldown=await claim(lateTab,t+60_002,'after-cooldown',true);
 assert.deepEqual(afterCooldown.rows.map(row=>row.id),[id(230)]);
 await settle(lateTab,afterCooldown,{status:'accepted',accepted_through:31},t+60_003);
 await app(earlyTab,id(231),t-1000); // Old tab restored a valid receipt after the queue emptied.
 assert.equal(await claim(earlyTab,t+60_004,'foreground-old-receipt'),null);
 assert.equal(await claim(lateTab,t+60_005,'closing-old-receipt',true),null);
 const delayed=await claim(earlyTab,t+120_003,'old-receipt-after-cooldown');
 assert.equal(delayed.rows[0].id,id(231));
 assert.equal(delayed.rows[0].time,t-1000);

 const legacy=await a.evaluate(old=>{
  const p=rank.begin(''); localStorage.setItem('tsunawataru.v1.queue.'+old+'.start',JSON.stringify(
    {id:old,player:null,name:null,time:Date.now()-30*86400000,cm:null}));rank.retry();return p;
 },id(9));
 await until(()=>observed.some(x=>x.data.p_play_id===id(9)));
 assert.ok(observed.some(x=>x.method==='tsunawataru_start_v1' && x.data.p_play_id===legacy.id));
 const c=await tab(true);
 const named=await c.evaluate(()=>rank.begin('tester'));
 await until(()=>observed.some(x=>x.method==='tsunawataru_start_v1' && x.data.p_play_id===named.id));
 await c.evaluate(p=>rank.finish(p,0),named);
 await until(()=>observed.some(x=>x.method==='tsunawataru_finish_v1' && x.data.p_play_id===named.id));
 assert.deepEqual(observed.find(x=>x.method==='tsunawataru_finish_v1' && x.data.p_play_id===named.id).data,{
  p_play_id:named.id,p_player_id:named.player,p_version:'rope-1',p_distance_cm:0,
 });
 const guest1=await c.evaluate(()=>rank.begin(''));
 assert.equal(guest1.player,null);
 await c.evaluate(t=>{window.testNow=t+2000},t);
 const guest2=await c.evaluate(()=>rank.begin(''));
 rejectV2=true;
 await c.evaluate(t=>{window.testNow=t+62_000;window.dispatchEvent(new Event('online'))},t);
 await until(()=>observed.some(x=>x.method.endsWith('_batch_v1') && x.data.p_play_ids.includes(guest1.id)));
 const sent=observed.filter(x=>x.method.endsWith('_batch_v1'));
 await c.waitForTimeout(100);
 await c.close();
 rejectV2=false;
 const reopened=await tab(false);
 await reopened.evaluate(t=>{window.testNow=t+125_000;window.dispatchEvent(new Event('online'))},t);
 await until(()=>observed.filter(x=>x.method.endsWith('_batch_v1')).length>sent.length);
 const recovered=observed.filter(x=>x.method.endsWith('_batch_v1')).at(-1).data;
 assert.deepEqual(recovered,sent[0].data);
 assert.deepEqual(recovered.p_play_ids,[guest1.id,guest2.id]);
 assert.deepEqual(recovered.p_play_days,['2026-12-06','2026-12-07']);
 assert.ok(!observed.some(x=>[guest1.id,guest2.id].includes(x.data.p_play_id)));

 assert.equal(await reopened.evaluate(async()=> (await indexedDB.databases()).find(x=>x.name==='tsunawataru-guest-start-v2')?.version),2);
 const accepted=()=>reopened.evaluate(()=>new Promise((resolve,reject)=>{
   const q=indexedDB.open('tsunawataru-guest-start-v2');
   q.onerror=()=>reject(q.error);
   q.onsuccess=()=>{
     const db=q.result, request=db.transaction('state').objectStore('state').get('current');
     request.onerror=()=>{db.close();reject(request.error);};
     request.onsuccess=()=>{const state=request.result;db.close();resolve(state?.ack===2&&state?.last===2);};
   };
 }));
 await until(accepted);
 const batchCount=observed.filter(x=>x.method.endsWith('_batch_v1')).length;
 await reopened.evaluate(t=>{window.testNow=t+245_000;window.dispatchEvent(new Event('online'))},t);
 const newOff=await reopened.evaluate(()=>rank.begin(''));
 await until(()=>observed.some(x=>x.method==='tsunawataru_start_v1'&&x.data.p_play_id===newOff.id));
 assert.equal(observed.filter(x=>x.method.endsWith('_batch_v1')).length,batchCount);
 assert.ok(!observed.some(x=>x.method.endsWith('_batch_v1')&&x.data.p_play_ids.includes(newOff.id)));
 console.log('Isolated Chromium: atomic IndexedDB/lease, JST dates, partial ACK, mid-send start, retry/reopen/rollback, legacy v1, immediate named start/finish and disabled rollout passed.');

 const openCompat=async()=>{
   const page=await ctx.newPage();
   await page.addInitScript(()=>{
     AbortSignal.timeout=undefined;
     const nativeTimer=window.setTimeout;
     window.deadlines=[];
     window.fired=0;
     window.setTimeout=(callback,ms,...args)=>{
       if(ms===8000){deadlines.push(ms);return nativeTimer(()=>{window.fired++;callback();},150);}
       return nativeTimer(callback,ms,...args);
     };
   });
   await page.goto(fake+'/?disabled');
   await page.waitForFunction(()=>window.rank);
   return page;
 };
 const compat=await openCompat();
 waitOnStart=true;
 const compatPlay=await compat.evaluate(()=>rank.begin(''));
 const observeCompat=()=>observed.filter(x=>x.method==='tsunawataru_start_v1'&&x.data.p_play_id===compatPlay.id);
 await until(()=>observeCompat().length===1);
 await compat.waitForFunction(()=>window.fired===1);
 assert.deepEqual(await compat.evaluate(()=>deadlines),[8000]);
 assert.ok(await compat.evaluate(id=>localStorage.getItem('tsunawataru.v1.queue.'+id+'.start'),compatPlay.id));
 await compat.waitForFunction(()=>!!localStorage.getItem('tsunawataru.v1.anonymous-start-retry'));
 await compat.close();
 const compatReopen=await openCompat();
 await compatReopen.evaluate(t=>{window.testNow=t+60_000;window.dispatchEvent(new Event('online'));},t);
 await until(()=>observeCompat().length===2);
 await compatReopen.waitForFunction(id=>!localStorage.getItem('tsunawataru.v1.queue.'+id+'.start'),compatPlay.id);
 assert.deepEqual(observeCompat()[1].data,observeCompat()[0].data);
 const compatNamed=await compatReopen.evaluate(()=>{
   const play=rank.begin('Fixture');
   rank.finish(play,420);
   return play;
 });
 await compatReopen.waitForFunction(id=>state.some(([entry,s])=>entry===id&&s==='saved'),compatNamed.id);
 const compatFinish=observed.filter(x=>x.method==='tsunawataru_finish_v1'&&x.data.p_play_id===compatNamed.id);
 assert.equal(compatFinish.length,1);
 assert.equal(compatFinish[0].data.p_distance_cm,420);
 await compatReopen.waitForTimeout(200);
 assert.equal(await compatReopen.evaluate(()=>fired),0,'successful requests clear the fallback timers');
 await compatReopen.close();
 console.log('Compatibility: no static abort timeout; original legacy start replayed, named result saved, successful timers cleared.');

 tracePhase("legacy retry in one open tab");
 const steady=await tab(false);
 rejectLegacyOnce=true;
 const lost=await steady.evaluate(()=>rank.begin(''));
 const oldCalls=()=>observed.filter(x=>x.method==='tsunawataru_start_v1'&&x.data.p_play_id===lost.id);
 await until(()=>oldCalls().length===1);
 await steady.waitForFunction(()=>!!localStorage.getItem('tsunawataru.v1.anonymous-start-retry'));
 await steady.evaluate(t=>{window.testNow=t+599_999;},t);
 await new Promise(r=>setTimeout(r,5100));
 assert.equal(oldCalls().length,1,'even periodic reconciliation must not run before the server floor');
 await steady.evaluate(t=>{window.testNow=t+600_000;},t);
 await until(()=>oldCalls().length===2);
 assert.deepEqual(oldCalls()[1].data,oldCalls()[0].data);
 await steady.waitForFunction(id=>!localStorage.getItem('tsunawataru.v1.queue.'+id+'.start'),lost.id);
 await steady.close();
 console.log('Legacy anonymous start retries exactly once in the same tab after the HTTP wait, without online or visibility actions.');

 tracePhase("legacy retry after reopening two tabs");
 const beforeClose=await tab(false);
 const splitStart=t+700_000;
 await beforeClose.evaluate(n=>{window.testNow=n;},splitStart);
 rejectLegacyOnce=true;
 const firstLeg=await beforeClose.evaluate(()=>rank.begin(''));
 const startsFor=id=>observed.filter(x=>x.method==='tsunawataru_start_v1'&&x.data.p_play_id===id);
 await until(()=>startsFor(firstLeg.id).length===1);
 await beforeClose.waitForFunction(()=>!!localStorage.getItem('tsunawataru.v1.anonymous-start-retry'));
 await beforeClose.close();
 const [early,other]=await Promise.all([tab(false),tab(false)]);
 const wake=(page,at)=>page.evaluate(at=>{window.testNow=at;window.dispatchEvent(new Event('online'));},at);
 await Promise.all([wake(early,splitStart+599_999),wake(other,splitStart+599_999)]);
 const secondLeg=await early.evaluate(()=>rank.begin(''));
 await new Promise(r=>setTimeout(r,150));
 assert.equal(startsFor(firstLeg.id).length,1);
 assert.equal(startsFor(secondLeg.id).length,0);
 await Promise.all([wake(early,splitStart+600_000),wake(other,splitStart+600_000)]);
 await until(()=>startsFor(firstLeg.id).length===2&&startsFor(secondLeg.id).length===1);
 await Promise.all([wake(early,splitStart+601_000),wake(other,splitStart+601_000)]);
 await new Promise(r=>setTimeout(r,150));
 assert.deepEqual(startsFor(firstLeg.id)[0].data,startsFor(firstLeg.id)[1].data);
 assert.equal(startsFor(firstLeg.id).length,2);
 assert.equal(startsFor(secondLeg.id).length,1);
 await Promise.all([early.close(),other.close()]);
 console.log('Closing/reopening retains the shared wait; two tabs after expiry retain the original packet and do not repeat an accepted start.');

 tracePhase("resume IndexedDB after cold start");
 const coldBase='https://start-counter.test';
 const durableId=id(220);
 for(const method of ['normal','missing','rejected']){
  const cold=await browser.newContext({serviceWorkers:'block'});
  try {
    const moduleBody=stripTypeScriptTypes(src);
    await cold.route('**/*',r=>{
      const u=new URL(r.request().url());
      assert.equal(u.origin,coldBase);
      if(u.pathname==='/counter.js')return r.fulfill({contentType:'text/javascript',body:moduleBody});
      return r.fulfill({contentType:'text/html',body:`<script type="module">
       import {createGuestCounter} from '/counter.js';
       window.realList=indexedDB.databases.bind(indexedDB);
       if(location.search.includes('missing'))Object.defineProperty(indexedDB,'databases',{value:undefined});
       if(location.search.includes('rejected'))Object.defineProperty(indexedDB,'databases',{value:async()=>{throw Error('fixture')}});
       Storage.prototype.setItem=function(){throw Error('fixture storage full')};
       const enabled=location.search.includes('writer');
       Object.defineProperty(navigator,'onLine',{value:!enabled});
       Date.now=()=>enabled?${t}:${t+65_000};
       window.posts=[];window.counter=createGuestCounter({win:window,enabled,send:async p=>{
         posts.push(p);return {status:'accepted',accepted_through:p.p_from+p.p_play_ids.length-1};
       }});
      </script>`});
    });
    const open=async query=>{const p=await cold.newPage();await p.goto(coldBase+'/?'+query);await p.waitForFunction(()=>!!window.counter);return p;};
    const reader=await open(method);
    await reader.evaluate(()=>counter.flush());
    assert.deepEqual(await reader.evaluate(()=>realList()),[]);
    assert.equal(await reader.evaluate(()=>posts.length),0);
    const writer=await open('writer');
    await writer.evaluate(async ([id,t])=>{counter.record(id,t);await counter.flush();await counter.flush();},[durableId,t]);
    assert.deepEqual(await writer.evaluate(()=>Object.keys(localStorage)),[]);
    assert.equal((await writer.evaluate(()=>realList())).length,1);
    await writer.close();
    await reader.evaluate(async()=>{await counter.flush();await counter.flush();});
    const packets=await reader.evaluate(()=>posts);
    assert.equal(packets.length,1);
    assert.deepEqual(packets[0].p_play_ids,[durableId]);
    assert.deepEqual(packets[0].p_play_days,['2026-12-06']);
    await reader.evaluate(()=>counter.flush(true));
    assert.equal(await reader.evaluate(()=>posts.length),1);
  } finally {await cold.close();}
 }
 console.log('LocalStorage-denied recovery preserves the original JST day, with or without database enumeration.');
}finally{await browser.close();}

tracePhase("legacy recovery after LocalStorage write refusal");
await import("./legacy-start-recovery.browser.mjs");
clearTimeout(timeout);
