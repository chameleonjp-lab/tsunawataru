import assert from 'node:assert/strict';
import test from 'node:test';
import {createGuestCounter} from '../src/guest-count-batch.ts';

const id='12345678-1234-4123-8123-123456789011';
const key='tsunawataru.v2.guest.'+id;
const at=Date.parse('2026-12-31T23:59:59+09:00');

function fixture() {
  let allowed=false,calls=0, denied=0;
  const disk=new Map();
  const localStorage={
    get length(){return disk.size},
    key:i=>[...disk.keys()][i],
    getItem:k=>disk.get(k)??null,
    setItem(k,v){if(!allowed)throw Error('fixture quota');disk.set(k,v)},
    removeItem:k=>disk.delete(k)
  };
  const win={localStorage,navigator:{onLine:false},IDBKeyRange:{},
    get indexedDB(){denied++;throw Error('fixture IDB denied')},
    dispatchEvent(){},
  };
  const count=createGuestCounter({win,enabled:true,async send(){calls++;return {status:'accepted'}}});
  return {count,disk,restore:()=>{allowed=true;},calls:()=>calls,denied:()=>denied};
}

test('recovered LocalStorage protects the original receipt even before the IndexedDB retry window',async()=>{
  const f=fixture();
  f.count.record(id,at);
  await f.count.flush();
  assert.equal(f.disk.has(key),false);
  const attempts=f.denied();
  assert.ok(attempts>0);
  f.restore();
  await f.count.flush(true); // pagehide before the separate DB retry is due
  assert.equal(f.disk.get(key),String(at));
  assert.equal(f.denied(),attempts,'the separate IndexedDB retry gate is unchanged');
  assert.equal(f.calls(),0);
});

test('don’t clobber an existing sibling receipt when LocalStorage returns',async()=>{
  const f=fixture();
  f.count.record(id,at);
  await f.count.flush();
  f.restore();
  f.disk.set(key,String(at-86400000));
  await f.count.flush(true);
  assert.equal(f.disk.get(key),String(at-86400000));
  assert.equal(f.calls(),0);
});
