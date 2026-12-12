import { gameURL } from "./progress";
import { createGuestCounter } from "./guest-count-batch";

const api = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/rpc/";
const key = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
// Server-first activation only, in a separate checked rollout. No v2 to v1 fallback.
const guestBatchEnabled = false;
const queuePrefix = "tsunawataru.v1.queue.";
const guestRetryKey = "tsunawataru.v1.anonymous-start-retry";
type RetryGate = {due:number; failures:number};
class GuestStartRetry extends Error {
  readonly seconds: number;
  constructor(seconds: number) { super("Start recording is temporarily unavailable"); this.seconds = seconds; }
}
const anonymousStart = (entry: Entry) => entry.name === null && entry.cm === null;
function retrySeconds(header: string | null): number {
  const value = header?.trim() ?? "";
  const date = /^(?:[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT|[A-Za-z]+, \d{2}-[A-Za-z]{3}-\d{2} \d{2}:\d{2}:\d{2} GMT|[A-Za-z]{3} [A-Za-z]{3} {1,2}\d{1,2} \d{2}:\d{2}:\d{2} \d{4})$/;
  const n = /^\d+$/.test(value) ? Number(value) : date.test(value)
    ? Math.ceil((Date.parse(value.endsWith(" GMT") ? value : value + " GMT") - Date.now()) / 1000) : 0;
  return Number.isFinite(n) ? Math.min(86400, Math.max(0,n)) : 0;
}
const publicGame = new URL(gameURL);
const official = (location.origin === publicGame.origin || location.origin === "https://chameleonjp.com") && location.pathname.replace(/index\.html$/, "") === publicGame.pathname;
export const rankingURL = (globalThis.location?.origin === "https://chameleonjp.com" ? "https://chameleonjp.com/chameleonjp_lab/ranking.html?game=tsunawataru" : "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=tsunawataru");

type Play = { id: string; player: string | null; name: string | null; time: number };
type Entry = Play & { cm: number | null };
export type SendState = "sending" | "saved" | "failed";

async function withRpcDeadline<T>(request: (signal?: AbortSignal) => Promise<T>): Promise<T> {
  const native = globalThis.AbortSignal?.timeout?.(8000);
  const controller = !native && typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : undefined;
  try { return await request(native ?? controller?.signal); }
  finally { if (timer !== undefined) clearTimeout(timer); }
}

async function rpc(name: string, params: Record<string, unknown>, guestStart = false) {
  return withRpcDeadline(async signal => {
    const response = await fetch(api + name, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify(params), credentials: "omit", redirect: "error",
      keepalive: true, signal,
    });
    if (guestStart && (response.status === 429 || response.status === 503)) {
      const delay = retrySeconds(response.headers.get("Retry-After"));
      void response.body?.cancel().catch(()=>{});
      throw new GuestStartRetry(delay);
    }
    if (!response.ok) throw new Error("Ranking request failed");
    return response.json();
  });
}

export function createRanking(onStatus: (id: string, status: SendState) => void) {
  const guest = official ? createGuestCounter({
    win: window, enabled: guestBatchEnabled, send: params => withRpcDeadline(async signal => {
      const response = await fetch(api + "tsunawataru_start_batch_v1", {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify(params), credentials: "omit", redirect: "error", keepalive: true,
        signal,
      });
      if (response.ok) return response.json();
      const header = response.headers.get("Retry-After") ?? "";
      const seconds = /^\d+$/.test(header) ? Number(header) : Math.max(0,(Date.parse(header)-Date.now())/1000);
      return {status:"retry",retry_after_seconds:Number.isFinite(seconds)?seconds:0};
    }),
  }) : undefined;
  const pending = new Map<string, Entry>();
  const sending = new Set<string>();
  const storedGuests = new Set<string>();
  const diskLegacy = new Set<string>();
  const savingLegacy = new Map<string, Promise<unknown>>();
  let db: Promise<IDBDatabase> | undefined;
  function legacyDb() {
    return db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open("tsunawataru-legacy-start-outbox", 2);
      let unavailable = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("starts")) request.result.createObjectStore("starts");
        request.result.createObjectStore("meta");
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        unavailable = true;
        reject(new Error("Legacy outbox unavailable"));
      };
      request.onsuccess = () => {
        const live = request.result;
        if (unavailable) { live.close(); return; }
        live.onversionchange = () => { live.close(); db = undefined; };
        resolve(live);
      };
    }).catch(error => { db = undefined; throw error; });
  }
  async function legacyDisk<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>, storeName = "starts"): Promise<T> {
    const live = await legacyDb();
    return new Promise<T>((resolve, reject) => {
      const tx = live.transaction(storeName, mode);
      const req = run(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function rehydrateLegacy() {
    try {
      const receipts = await legacyDisk("readonly", store => store.getAll());
      for (const entry of receipts) {
        if (!entry || !anonymousStart(entry) || !Number.isFinite(entry.time) ||
            entry.player !== null || typeof entry.id !== "string" ||
            !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.id)) continue;
        const k = queuePrefix + entry.id + ".start";
        diskLegacy.add(k);
        if (!pending.has(k)) pending.set(k, entry);
      }
    } catch { /* Older browsers may not support the fallback storage. */ }
    void drainGuests();
  }
  let drainingGuests: Promise<void> | undefined;
  let memoryGate: RetryGate | undefined;
  function guestGate() {
    let disk: RetryGate | undefined;
    try {
      const value = JSON.parse(localStorage.getItem(guestRetryKey) ?? "null");
      if (Number.isSafeInteger(value?.due) && value.due >= 0 && Number.isInteger(value.failures) &&
          value.failures >= 1 && value.failures <= 5) disk = value;
    } catch { /* memory still protects the active tab */ }
    return !disk || (memoryGate && memoryGate.due > disk.due) ? memoryGate : disk;
  }
  const validLegacyGate = (value: unknown): value is RetryGate => {
    if (!value || typeof value !== "object") return false;
    const {due,failures} = value as Partial<RetryGate>;
    return typeof due === "number" && Number.isSafeInteger(due) && due >= 0 &&
      typeof failures === "number" && Number.isInteger(failures) && failures >= 1 && failures <= 5;
  };
  async function getRecoveryGate() {
    const local = guestGate();
    try {
      // No IndexedDB API is different from an existing journal becoming unreadable.
      if (!window.indexedDB) return {gate:local,readable:true};
      const fallback: unknown = await legacyDisk("readonly", store => store.get("retry"), "meta");
      const gate = validLegacyGate(fallback) && (!local || fallback.due > local.due) ? fallback : local;
      return {gate,readable:true};
    } catch { return {gate:local,readable:false}; }
  }
  async function syncRecoveryGate(value: RetryGate | undefined, previous?: RetryGate) {
    setGuestGate(value);
    if (!value || memoryGate) try {
      await legacyDisk("readwrite", store => {
        const current = store.get("retry");
        current.onsuccess = () => {
          const record: unknown = current.result;
          if (value && (!validLegacyGate(record) || record.due <= value.due)) store.put(value,"retry");
          else if (!value && previous && validLegacyGate(record) &&
              record.due === previous.due && record.failures === previous.failures) store.delete("retry");
        };
        return current;
      }, "meta");
    } catch { /* Keep the active-tab deadline when durable storage is unavailable. */ }
  }
  function setGuestGate(value: RetryGate | undefined) {
    memoryGate = value;
    try {
      if (value) localStorage.setItem(guestRetryKey, JSON.stringify(value));
      else localStorage.removeItem(guestRetryKey);
      if (localStorage.getItem(guestRetryKey) === (value ? JSON.stringify(value) : null)) memoryGate = undefined;
    } catch { /* keep original queued starts */ }
  }
  let player: string | undefined;
  function playerId() {
    if (!player) {
      try { player = localStorage.getItem("tsunawataru.v1.player") || undefined; } catch {}
      if (!player || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(player)) {
        player = crypto.randomUUID();
        try { localStorage.setItem("tsunawataru.v1.player", player); } catch {}
      }
    }
    return player;
  }
  function forget(k: string) {
    pending.delete(k);
    storedGuests.delete(k);
    try { localStorage.removeItem(k); } catch {}
  }
  async function deliver(k: string, entry: Entry) {
    if (sending.has(k)) return;
    sending.add(k);
    try {
      // Both queue entries are independently replayable, even after a reload.
      const identity = { p_play_id: entry.id, p_player_id: entry.player, p_version: "rope-1" };
      if (entry.cm !== null) onStatus(entry.id, "sending");
      if (!official || await rpc("tsunawataru_start_v1", { ...identity, p_name: entry.name }) !== true)
        throw new Error("Start unavailable");
      if (entry.cm !== null) {
        if (await rpc("tsunawataru_finish_v1", { ...identity, p_distance_cm: entry.cm }) !== true)
          throw new Error("Score unavailable");
        onStatus(entry.id, "saved");
      }
      forget(k);
    } catch {
      if (entry.cm !== null) onStatus(entry.id, "failed");
    } finally { sending.delete(k); }
  }
  function enqueue(entry: Entry) {
    const k = queuePrefix + entry.id + (entry.cm === null ? ".start" : ".result");
    pending.set(k, entry);
    if (official) {
      try { localStorage.setItem(k, JSON.stringify(entry)); } catch {}
    }
    if (anonymousStart(entry)) {
      try { if (localStorage.getItem(k) !== null) storedGuests.add(k); } catch { /* preserve pending in memory */ }
      if (!storedGuests.has(k) && official) {
        const save = legacyDisk("readwrite", store => store.put(entry, k))
          .then(() => { diskLegacy.add(k); })
          .catch(() => { /* Keep the exact receipt in memory if both stores fail. */ })
          .finally(() => { savingLegacy.delete(k); void drainGuests(); });
        savingLegacy.set(k, save);
      }
      void drainGuests();
    } else void deliver(k, entry);
  }
  function drainGuests() {
    if (!official || navigator.onLine === false || !Array.from(pending.values()).some(anonymousStart)) return;
    if ((guestGate()?.due ?? 0) > Date.now()) return;
    return drainingGuests ??= Promise.resolve().then(async()=>{
      const work = async()=>{
        for (const [k, entry] of pending) {
          if (!anonymousStart(entry)) continue;
          const save = savingLegacy.get(k);
          if (save) await save;
          const {gate,readable} = await getRecoveryGate();
          if (!readable || navigator.onLine === false || (gate?.due ?? 0) > Date.now()) return;
          if (storedGuests.has(k)) {
            try {
              if (localStorage.getItem(k) === null) { pending.delete(k); storedGuests.delete(k); continue; }
            } catch { /* keep the exact captured identity */ }
          }
          try {
            if (diskLegacy.has(k)) {
              const current = await legacyDisk("readonly", store => store.get(k));
              if (current === undefined) { diskLegacy.delete(k); pending.delete(k); continue; }
            }
            if(await rpc("tsunawataru_start_v1",{p_play_id:entry.id,p_player_id:entry.player,p_version:"rope-1",p_name:entry.name},true) !== true)
              throw new Error("Start unavailable");
            if (diskLegacy.has(k)) {
              await legacyDisk("readwrite", store => store.delete(k));
              diskLegacy.delete(k);
            }
            forget(k);
            if (gate) {
              const current = await getRecoveryGate();
              if (current.readable && current.gate?.due === gate.due) await syncRecoveryGate(undefined,gate);
            }
          } catch (error) {
            const {gate:latest} = await getRecoveryGate();
            const failures = Math.min(5,Math.max(gate?.failures ?? 0,latest?.failures ?? 0)+1);
            const server = error instanceof GuestStartRetry ? error.seconds * 1000 : 0;
            const local = Math.min(900_000,60_000*2**(failures-1));
            await syncRecoveryGate({due:Math.max(latest?.due??0,Date.now()+Math.max(local,server)),failures});
            return;
          }
        }
      };
      if (!navigator.locks) return work();
      await navigator.locks.request(guestRetryKey,{ifAvailable:true},lock=>lock ? work() : undefined);
    }).catch(()=>{}).finally(()=>{drainingGuests=undefined;});
  }
  function flush() {
    if (!official) return;
    try {
      for (const k of Object.keys(localStorage).filter(k => k.startsWith(queuePrefix))) {
        try {
          const entry = JSON.parse(localStorage.getItem(k) || "null");
          // Keep malformed entries on disk for inspection; the existing v1
          // path still owns valid (including older than seven days) receipts.
          if (entry && Number.isFinite(entry.time) && typeof entry.id === "string" &&
              (entry.cm === null || Number.isFinite(entry.cm)) &&
              k === queuePrefix + entry.id + (entry.cm === null ? ".start" : ".result")) {
            pending.set(k,entry);
            if (anonymousStart(entry)) storedGuests.add(k);
          }
        } catch { /* Retain legacy record and do not submit malformed entries. */ }
      }
    } catch {}
    for (const [k, entry] of pending) if (!anonymousStart(entry)) void deliver(k, entry);
    void rehydrateLegacy();
    void drainGuests();
  }
  if (official) void rehydrateLegacy();
  window.addEventListener("online", flush);
  window.addEventListener("pageshow", flush);
  if (guest) {
    const continueGuest = () => void guest.flush();
    window.addEventListener("online", continueGuest);
    window.addEventListener("pageshow", continueGuest);
    window.addEventListener("pagehide", () => void guest.flush(true));
    document.addEventListener("visibilitychange", () => {
      const closing = document.visibilityState === "hidden";
      void guest.flush(closing);
      if (!closing) void drainGuests();
    });
    window.setInterval(()=>{continueGuest();if (document.visibilityState === "visible") void drainGuests();},5000);
    continueGuest();
  }
  return {
    begin(name: string): Play | undefined {
      if (!globalThis.crypto?.randomUUID) return;
      const play = { id: crypto.randomUUID(), name: name || null, player: name ? playerId() : null, time: Date.now() };
      if (guest && guestBatchEnabled && play.name === null) guest.record(play.id,play.time);
      else if (official) enqueue({ ...play, cm: null });
      return play;
    },
    finish(play: Play, cm: number) {
      if (play.name) enqueue({ ...play, cm });
    },
    retry: flush,
  };
}

