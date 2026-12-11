import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const at=Date.parse('2026-12-31T23:59:59+09:00'),id='12345678-1234-4123-8123-123456789011';
const origin='https://tsuna-fixture.invalid';
const source=stripTypeScriptTypes(await readFile(new URL('../src/guest-count-batch.ts', import.meta.url),'utf8'));
const engine=process.env.BROWSER==='webkit'?webkit:chromium;
const executablePath=process.env.BROWSER_PATH;
const br=await engine.launch({...(executablePath?{executablePath}:{}),...(engine===chromium?{args:['--no-sandbox']}: {})});
try{
 const ctx=await br.newContext({serviceWorkers:'block'});
 await ctx.addInitScript(({at})=>{
   window.at=at; Date.now=()=>window.at;
   if(location.pathname==='/candidate'){
     const nativeWrite=Storage.prototype.setItem;
     window.allowStore=false;
     Storage.prototype.setItem=function(...args){if(!window.allowStore)throw Error('isolated quota');return nativeWrite.apply(this,args)};
     Object.defineProperty(window,'indexedDB',{get(){throw Error('isolated IDB denial')}});
   }
 },{at});
 const html=`<script type="module">
 import {createGuestCounter} from '/src.js';
 window.sent=[];
 window.counter=createGuestCounter({win:window,enabled:location.pathname==='/candidate',send:async wire=>{window.sent.push(wire);return {status:'accepted',accepted_through:wire.p_from+wire.p_play_ids.length-1}}});
 </script>`;
 let external=0;
 await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin){external++;return r.abort()}
   if(u.pathname==='/favicon.ico')return r.fulfill({status:404});
   if(u.pathname==='/src.js')return r.fulfill({contentType:'text/javascript',body:source});
   if(['/candidate','/previous'].includes(u.pathname))return r.fulfill({contentType:'text/html',body:html});
   return r.abort()
 });
 const open=async path=>{const p=await ctx.newPage();await p.goto(origin+path);await p.waitForFunction(()=>window.counter);return p};
 const p=await open('/candidate');
 await p.evaluate(async ({id,at})=>{counter.record(id,at);await counter.flush();}, {id,at});
 assert.equal(await p.evaluate(id=>localStorage.getItem('tsunawataru.v2.guest.'+id),id),null);
 await p.evaluate(async at=>{window.allowStore=true;window.at=at+2000;await counter.flush(true)},at);
 assert.equal(await p.evaluate(id=>localStorage.getItem('tsunawataru.v2.guest.'+id),id),String(at));
 assert.deepEqual(await p.evaluate(()=>sent),[]);
 await p.close();
 const q=await open('/previous');
 await q.evaluate(async at=>{window.at=at+70000;await counter.flush()},at);
 const [wire]=await q.evaluate(()=>sent);
 assert.deepEqual(wire.p_play_ids,[id]);
 assert.deepEqual(wire.p_play_days,['2026-12-31']);
 await q.close();
 const check=await open('/previous');
 await check.evaluate(async at=>{window.at=at+140000;await counter.flush()},at);
 assert.deepEqual(await check.evaluate(()=>sent),[]);
 assert.equal(external,0);
 console.log('first storage recovery, all tabs closed, original JST day, acknowledged once',engine===webkit?'webkit':'chromium');
}finally{await br.close()}
