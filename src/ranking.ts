import { gameURL } from "./progress";

const api = "https://mlpnjgezrnhdxsxolyzj.supabase.co/rest/v1/rpc/";
const key = "sb_publishable_drzcy0v97knU6FgjqSgBHw_0A9XPdFM";
const queuePrefix = "tsunawataru.v1.queue.";
const official = location.origin + location.pathname.replace(/index\.html$/, "") === gameURL;
export const rankingURL = "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=tsunawataru";

type Play = { id: string; player: string | null; name: string | null; time: number };
type Entry = Play & { cm: number | null };
export type SendState = "sending" | "saved" | "failed";

async function rpc(name: string, params: Record<string, unknown>) {
  const response = await fetch(api + name, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(params), credentials: "omit", redirect: "error",
    keepalive: true, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Ranking request failed");
  return response.json();
}

export async function topDistances(): Promise<{ name: string; cm: number; rank: number }[]> {
  const rows = await rpc("lab_ranking_page_v1", {
    p_game_slug: "tsunawataru", p_tab: "best", p_offset: 0, p_limit: 30,
  });
  if (!Array.isArray(rows)) throw new Error("Invalid ranking");
  return rows.map(row => {
    if (typeof row.display_name !== "string" || !Number.isSafeInteger(row.best_score) ||
        !Number.isSafeInteger(row.rank_no)) throw new Error("Invalid ranking entry");
    return { name: row.display_name, cm: row.best_score, rank: row.rank_no };
  });
}

export function createRanking(onStatus: (id: string, status: SendState) => void) {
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
          if (!entry || !Number.isFinite(entry.time) || Date.now() - entry.time > 7 * 86400000) forget(k);
          else pending.set(k, entry);
        } catch { forget(k); }
      }
    } catch {}
    for (const [k, entry] of pending) void deliver(k, entry);
  }
  window.addEventListener("online", flush);
  window.addEventListener("pageshow", flush);
  return {
    begin(name: string): Play | undefined {
      if (!globalThis.crypto?.randomUUID) return;
      const play = { id: crypto.randomUUID(), name: name || null, player: name ? playerId() : null, time: Date.now() };
      if (official) enqueue({ ...play, cm: null });
      return play;
    },
    finish(play: Play, cm: number) {
      if (play.name) enqueue({ ...play, cm });
    },
    retry: flush,
  };
}
