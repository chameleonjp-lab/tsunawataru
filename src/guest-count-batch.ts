const JOURNAL = "tsunawataru.v2.guest.";
const USED = "tsunawataru.v2.guest-used";
const DB = "tsunawataru-guest-start-v2";
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxSeq = 2147483647;
type Receipt = { id: string; time: number; day: string };
type Stored = Receipt & { seq: number };
type State = {producer: string; last: number; ack: number; due: number; failures: number; leaseUntil: number; lastAcceptedAt?: number; owner?:string; slotBase?:number; retryPrefixThrough?:number; halted?:string};
type Packet = {state: State; rows: Stored[]};
type Wire = {p_producer_id:string;p_from:number;p_play_ids:string[];p_play_days:string[]};
type Answer = {status?:unknown;accepted_through?:unknown;retry_after_seconds?:unknown;reason?:unknown;rejection_kind?:unknown;rejected_slot?:unknown};

function validReceipt(id: string, time: number): Receipt | null {
  if (!uuidV4.test(id) || !Number.isSafeInteger(time) || time < 0 || time > 253402214399999) return null;
  return {id,time,day:new Date(time + 9 * 3_600_000).toISOString().slice(0,10)};
}
const waitFor = <T>(q:IDBRequest<T>) => new Promise<T>((resolve,reject) => {
  q.onsuccess = () => resolve(q.result);
  q.onerror = () => reject(q.error);
});
function transact<T>(db: IDBDatabase, work: (tx:IDBTransaction) => Promise<T>): Promise<T> {
  const tx = db.transaction(["state","receipts"],"readwrite");
  const complete = new Promise<void>((resolve,reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Guest count transaction aborted"));
  });
  const result = work(tx).catch(error => {
    try { tx.abort(); } catch {}
    throw error;
  });
  return Promise.all([complete,result]).then(([,value]) => value);
}
export function createGuestOutbox({
  dbFactory, ranges, uuid, dbName = DB, diagnosticsEnabled = false,
}: {dbFactory:IDBFactory;ranges:typeof IDBKeyRange;uuid:()=>string;dbName?:string;diagnosticsEnabled?:boolean}) {
  let open: Promise<IDBDatabase> | undefined;
  function storage() {
    if (!open) {
      // Keep a forward-compatible reader when new starts are disabled.
      const q = diagnosticsEnabled ? dbFactory.open(dbName,2) : dbFactory.open(dbName);
      q.onupgradeneeded = (event) => {
        if (event.oldVersion === 1) {
          const meta=q.transaction!.objectStore("state");
          const req=meta.get("current");
          req.onsuccess=()=>{
            const current:State|undefined=req.result;
            // Recheck the same intact prefix once with the new diagnostic contract.
            // Do not clear hard conflicts or make assumptions about a committed receipt.
            if(current?.halted==="receipt_conflict_or_day_before_rollout") {
              delete current.halted;
              current.failures=Math.max(current.failures,1);
              meta.put(current,"current");
            }
          };
          return;
        }
        if (event.oldVersion !== 0) return;
        q.result.createObjectStore("state");
        q.result.createObjectStore("receipts",{keyPath:"seq"}).createIndex("id","id",{unique:true});
      };
      open = waitFor(q).then(db=>{
        db.onversionchange = () => { db.close(); open=undefined; };
        return db;
      }).catch(error => { open=undefined; throw error; });
    }
    return open;
  }
  return {
    async append(receipts: Receipt[]) {
      if (!receipts.length) return;
      return transact(await storage(),async tx=>{
        const meta=tx.objectStore("state"), rows=tx.objectStore("receipts");
        const state:State = await waitFor(meta.get("current")) ??
          {producer:uuid(),last:0,ack:0,due:0,failures:0,leaseUntil:0};
        for (const receipt of receipts) {
          if (await waitFor(rows.index("id").getKey(receipt.id)) !== undefined) continue;
          if (state.last >= maxSeq) throw new Error("Guest receipt capacity reached");
          if (state.last===state.ack) state.due=receipt.time+60_000;
          await waitFor(rows.add({...receipt,seq:++state.last}));
        }
        await waitFor(meta.put(state,"current"));
      });
    },
    async claim(now: number, owner:string, closing:boolean): Promise<Packet|null> {
      return transact(await storage(),async tx=>{
        const meta=tx.objectStore("state"), rows=tx.objectStore("receipts");
        const state:State|undefined=await waitFor(meta.get("current"));
        if (!state || state.halted || state.last===state.ack || state.leaseUntil>now) return null;
        // A successful send starts a shared cooldown, including when another tab closes.
        // Old acknowledged state without a timestamp still keeps its existing due.
        if (state.lastAcceptedAt!==undefined && now<state.lastAcceptedAt+60_000) return null;
        const closeMayAdvance=!state.failures &&
          (state.lastAcceptedAt!==undefined || state.ack===0);
        if (state.due>now && (!closing || !closeMayAdvance)) return null;
        const prefix = state.retryPrefixThrough;
        const range = prefix === undefined ? ranges.lowerBound(state.ack+1) : ranges.bound(state.ack+1,prefix);
        const picked:Stored[] = await waitFor(rows.getAll(range,30));
        if (!picked.length || picked.some((row,i)=>row.seq!==state.ack+i+1))
          throw new Error("Missing guest receipt prefix; retaining current progress");
        state.owner=owner;
        state.leaseUntil=now+20_000;
        await waitFor(meta.put(state,"current"));
        return {state,rows:picked};
      });
    },
    async settle(packet:Packet, answer:Answer|null, now:number, jitter:number) {
      return transact(await storage(), async tx=>{
        const meta=tx.objectStore("state"), rows=tx.objectStore("receipts");
        const state:State|undefined=await waitFor(meta.get("current"));
        if (!state || state.owner!==packet.state.owner || state.producer!==packet.state.producer) return null;
        state.leaseUntil=0;
        delete state.owner;
        const limit=packet.rows.at(-1)!.seq;
        const base=state.slotBase ?? 0;
        const ack=typeof answer?.accepted_through==="number" && Number.isSafeInteger(answer.accepted_through) && answer.accepted_through >= 0 ? answer.accepted_through+base : undefined;
        const retryAfter=typeof answer?.retry_after_seconds==="number" && Number.isFinite(answer.retry_after_seconds)
          ? 1000*Math.min(3600,Math.max(0,answer.retry_after_seconds)) : 0;
        const rejected=typeof answer?.rejected_slot==="number" && Number.isSafeInteger(answer.rejected_slot) && answer.rejected_slot >= 0 ? answer.rejected_slot+base : undefined;
        if (diagnosticsEnabled && answer?.status==="invalid" && answer.reason==="receipt_conflict_or_day_before_rollout" && answer.rejection_kind==="day_before_rollout" &&
          ack===state.ack && rejected===state.ack+1 && packet.rows[0]?.seq===rejected) {
          await waitFor(meta.put({...packet.rows[0],producer:state.producer,reason:answer.rejection_kind},`held:${rejected}`));
          state.slotBase=rejected;
          state.ack=rejected;
          state.producer=uuid();
          state.failures=1;
          state.due=now+Math.max(60_000,retryAfter);
          delete state.retryPrefixThrough;
          await waitFor(meta.put(state,"current"));
          return null;
        }
        if (diagnosticsEnabled && answer?.status==="invalid" && answer.reason==="receipt_conflict_or_day_before_rollout" && answer.rejection_kind==="day_before_rollout" &&
          typeof rejected==="number" && Number.isSafeInteger(rejected) && rejected > state.ack+1 && rejected <= limit &&
          typeof ack==="number" && Number.isSafeInteger(ack) && ack >= state.ack && ack < rejected) {
          // Do not advance from an invalid response. Ask again for the original valid prefix.
          state.retryPrefixThrough=rejected-1;
          state.failures=1;
          state.due=now+Math.max(60_000,retryAfter);
        } else if (answer?.status==="invalid" && typeof answer.reason==="string" &&
          ["invalid_input","slot_conflict","receipt_conflict","receipt_conflict_or_day_before_rollout"].includes(answer.reason)) {
          // A rejected slot cannot simply be skipped in a contiguous stream.
          state.halted=answer.reason;
        } else if (answer?.status==="accepted" && typeof ack==="number" && Number.isSafeInteger(ack) &&
          ack > state.ack && ack <= limit) {
          state.ack=ack;
          if (state.retryPrefixThrough===ack) delete state.retryPrefixThrough;
          state.lastAcceptedAt=now;
          state.failures=ack<limit ? 1 : 0;
          const next:Stored|undefined=await waitFor(rows.get(ack+1));
          state.due=ack<limit ? now+Math.max(60_000,retryAfter) :
            Math.max(next ? next.time+60_000 : 0,now+60_000);
        } else {
          state.failures=Math.min(10,state.failures+1);
          state.due=now+Math.max(retryAfter, Math.min(900_000, 15_000*2**state.failures)*(0.75+jitter*0.5),
            answer?.status==="disabled" ? 300_000 : 0);
        }
        // Retain acknowledged UUIDs to prevent delayed import of a second tab's journal.
        await waitFor(meta.put(state,"current"));
        return state.halted ?? null;
      });
    },
  };
}

// Inspect only the known database. Older browsers cannot enumerate databases;
// abort implicit creation so opening an empty home does not persist anything.
async function hasPendingGuestOutbox(factory:IDBFactory):Promise<boolean> {
  if (typeof factory.databases==="function") {
    try { if (!(await factory.databases()).some(db=>db.name===DB)) return false; }
    catch { /* An inconclusive list does not prove absence. */ }
  }
  return new Promise((resolve,reject)=>{
    const request=factory.open(DB);
    let absent=false, blocked=false;
    request.onupgradeneeded=event=>{absent=event.oldVersion===0;request.transaction?.abort();};
    request.onblocked=()=>{blocked=true;reject(new Error("Guest count discovery blocked"));};
    request.onerror=()=>{if(absent&&request.error?.name==="AbortError") resolve(false);else reject(request.error);};
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked||!db.objectStoreNames.contains("state")) {db.close();resolve(false);return;}
      try {
        const tx=db.transaction("state","readonly");
        const read=tx.objectStore("state").get("current");
        tx.onabort=()=>{db.close();reject(tx.error);};
        read.onerror=()=>{db.close();reject(read.error);};
        read.onsuccess=()=>{
          const state=read.result as State|undefined;
          db.close();
          resolve(!!state&&Number.isSafeInteger(state.last)&&Number.isSafeInteger(state.ack)&&state.last>state.ack);
        };
      } catch(error) {db.close();reject(error);}
    };
  });
}

export function createGuestCounter({
  win, send, enabled, diagnosticsEnabled = false,
}: {win:Window & typeof globalThis;send:(wire:Wire)=>Promise<Answer>;enabled:boolean;diagnosticsEnabled?:boolean}) {
  const memory = new Map<string,Receipt>();
  let outbox: ReturnType<typeof createGuestOutbox> | undefined;
  let initialized=enabled;
  let task:Promise<void>|undefined;
  let probe:Promise<void>|undefined;
  let probeAgain=false;
  let retryAt=0;
  let closeRequested=false;
  let queued=false;
  const report = (code:string) => win.dispatchEvent(new CustomEvent("tsunawataru-count-warning",{detail:{code}}));
  function recover() {
    const pending=new Map(memory);
    try {
      if(win.localStorage.getItem(USED)==="1") initialized=true;
      for(let i=0;i<win.localStorage.length;i++) {
        const k=win.localStorage.key(i);
        if(!k?.startsWith(JOURNAL)) continue;
        initialized=true;
        const value=win.localStorage.getItem(k);
        const receipt=validReceipt(k.slice(JOURNAL.length),value?.trim()?Number(value):NaN);
        if(receipt) pending.set(receipt.id,receipt);
        else report("invalid_journal_retained");
      }
    } catch { report("storage_read_failed"); }
    return [...pending.values()].sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id));
  }
  function protectIngress() {
    if(!memory.size) return;
    try {
      for(const entry of memory.values()) {
        const key=JOURNAL+entry.id;
        if(win.localStorage.getItem(key)===null) win.localStorage.setItem(key,String(entry.time));
      }
      win.localStorage.setItem(USED,"1");
    } catch { report("storage_write_failed"); }
  }
  function flush(closing=false):Promise<void>|undefined {
    // LocalStorage can recover while the separate IndexedDB backoff still applies.
    // Preserve the original date before returning, including on pagehide.
    protectIngress();
    closeRequested ||= closing;
    if(task) { queued=true; return task; }
    if(Date.now()<retryAt) return;
    const ingress=recover();
    if(!initialized && !ingress.length) {
      if (!win.indexedDB) {closeRequested=false;return;}
      if (probe) {probeAgain=true;return probe;}
      probe=hasPendingGuestOutbox(win.indexedDB)
        .then(found=>{if(found) initialized=true;})
        .catch(()=>{report("guest_outbox_discovery_deferred");})
        .finally(()=>{
          probe=undefined;
          const again=probeAgain;
          probeAgain=false;
          if(initialized||again) return flush();
          closeRequested=false;
        });
      return probe;
    }
    initialized=true;
    task=(async()=>{
      outbox ??= createGuestOutbox({dbFactory:win.indexedDB,ranges:win.IDBKeyRange,uuid:()=>win.crypto.randomUUID(),diagnosticsEnabled});
      await outbox.append(ingress);
      // Establish rollback discovery before removing the only localStorage copy.
      try {
        win.localStorage.setItem(USED,"1");
        for(const entry of ingress) win.localStorage.removeItem(JOURNAL+entry.id);
      } catch { report("journal_cleanup_deferred"); }
      for(const entry of ingress) memory.delete(entry.id);
      if(win.navigator.onLine===false) return;
      const closingNow=closeRequested;
      closeRequested=false;
      const packet=await outbox.claim(Date.now(),win.crypto.randomUUID(),closingNow);
      if(!packet) return;
      let answer:Answer|null=null;
      try {
        answer=await send({p_producer_id:packet.state.producer,p_from:packet.rows[0].seq-(packet.state.slotBase??0),
          p_play_ids:packet.rows.map(r=>r.id),p_play_days:packet.rows.map(r=>r.day)});
      } catch { /* Keep the same prefix for a retry of an ambiguous outcome. */ }
      const halted=await outbox.settle(packet,answer,Date.now(),Math.random());
      if(halted) report("guest_receipt_stream_halted");
    })().catch(()=>{
      retryAt=Date.now()+15_000;
      report("guest_outbox_deferred");
    }).finally(()=>{
      task=undefined;
      if(queued) { queued=false; void flush(); }
      else closeRequested=false;
    });
    return task;
  }
  function record(id:string,time:number) {
    const entry=validReceipt(id,time);
    if(!entry) {report("invalid_start");return;}
    initialized=true;
    memory.set(id,entry);
    void flush();
  }
  return {record,flush};
}
