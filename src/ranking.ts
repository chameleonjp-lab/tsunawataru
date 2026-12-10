import { gameURL } from "./progress";
import { createGuestCounter } from "./guest-count-batch";

const api = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/rpc/";
const key = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
// Server-first activation only, in a separate checked rollout. No v2 to v1 fallback.
const guestBatchEnabled = false;
const queuePrefix = "tsunawataru.v1.queue.";
const official = location.origin + location.pathname.replace(/index\.html$/, "") === gameURL;
export const rankingURL = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=tsunawataru";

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

async function rpc(name: string, params: Record<string, unknown>) {
  return withRpcDeadline(async signal => {
    const response = await fetch(api + name, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify(params), credentials: "omit", redirect: "error",
      keepalive: true, signal,
    });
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
    void deliver(k, entry);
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
              k === queuePrefix + entry.id + (entry.cm === null ? ".start" : ".result")) pending.set(k,entry);
        } catch { /* Retain legacy record and do not submit malformed entries. */ }
      }
    } catch {}
    for (const [k, entry] of pending) void deliver(k, entry);
  }
  window.addEventListener("online", flush);
  window.addEventListener("pageshow", flush);
  if (guest) {
    const continueGuest = () => void guest.flush();
    window.addEventListener("online", continueGuest);
    window.addEventListener("pageshow", continueGuest);
    window.addEventListener("pagehide", () => void guest.flush(true));
    document.addEventListener("visibilitychange", () => void guest.flush(document.visibilityState === "hidden"));
    window.setInterval(continueGuest,5000);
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
