// Only a confirmed handoff can cover another source. A cursor, a current
// group binding, or a failed attempt says nothing about who saw an answer.
import { chatDay } from "./wait-stats.ts";
import { createHash } from "node:crypto";
import type { WakeState } from "./wake.ts";

type Source = "chat" | "follow";
export type Receipts = { key: string; source: Source; at: number }[];
const ttl = 24 * 3_600_000;
const key = (owner: string, chat: string, id: string) =>
  createHash("sha256").update(JSON.stringify([owner, chat, id])).digest("hex");

export function recordWake(s: WakeState, source: Source, owner: string, chat: string, ids: string[], at: number): void {
  const fresh = ids.filter(Boolean).map((id) => ({ key: key(owner, chat, id), source, at }));
  addReceipts(s, fresh, at);
}

export function addReceipts(s: WakeState, fresh: Receipts, at: number): void {
  s.receipts = [...(s.receipts ?? []).filter((r) => at - r.at < ttl), ...fresh].slice(-512);
}

export function coveredBy(s: WakeState, source: Source, owner: string, chat: string, id: string | undefined, at: number): boolean {
  if (!id || !s.receipts?.length) return false;
  const k = key(owner, chat, id);
  // The other poll may have begun later and committed first.
  return s.receipts.some((r) => r.source === source && r.key === k && at - r.at < ttl);
}

// Count whole candidate notifications, not individual messages in a batch.
export function compareWake(s: WakeState, merged: boolean, at = Date.now()): void {
  const daily = chatDay(s, at);
  daily.candidates++;
  if (merged) daily.merged++;
  const counts = s.wakeCounts ??= { candidates: 0, merged: 0 };
  counts.candidates++;
  if (merged) counts.merged++;
}

// All checks and reservations below run inside updateState. Never hold the
// file lock across a DM. The chat poller's existing landed() owns cleanup.
export type FollowFlights = Record<string, { at: number; uncertain?: true }>;
export function claimChat(s: WakeState, flight: string, owner: string, chat: string, id: string): void {
  (s.chatFlights ??= {})[flight] = key(owner, chat, id);
}

export function chatStatus(s: WakeState, owner: string, chat: string, id: string | undefined, at: number) {
  if (!id) return "new";
  const k = key(owner, chat, id);
  if (coveredBy(s, "chat", owner, chat, id, at)) return "received";
  for (const flight of [id, "p:" + id + "@" + chat]) {
    if (s.chatFlights?.[flight] === k) return "busy";
    if (s.unclear?.[flight]?.receipt === k) return "unknown";
  }
  return "new";
}

export function followStatus(s: WakeState, owner: string, chat: string, id: string | undefined, at: number) {
  if (!id) return "new";
  if (coveredBy(s, "follow", owner, chat, id, at)) return "received";
  const pending = s.followFlights?.[key(owner, chat, id)];
  if (!pending || at - pending.at >= ttl) return "new";
  // A killed sender cannot release its claim. The on-call DM has a 10 s
  // timeout. A stale claim says nothing about delivery, even after restart.
  return pending.uncertain || at - pending.at >= 100_000 ? "unknown" : "busy";
}

export function claimFollow(s: WakeState, owner: string, chat: string, ids: string[], at: number): void {
  const pending = s.followFlights ??= {};
  for (const [k, x] of Object.entries(pending)) if (at - x.at >= ttl) delete pending[k];
  for (const id of ids) pending[key(owner, chat, id)] = { at };
}

export function finishFollow(s: WakeState, owner: string, chat: string, ids: string[], at: number, outcome: "received" | "failed" | "unknown"): void {
  const confirmed: string[] = [];
  for (const id of ids) {
    const k = key(owner, chat, id), flight = s.followFlights?.[k];
    if (!flight || flight.at !== at) continue;
    if (outcome === "unknown") flight.uncertain = true;
    else {
      delete s.followFlights![k];
      if (outcome === "received") confirmed.push(id);
    }
  }
  if (confirmed.length) recordWake(s, "follow", owner, chat, confirmed, at);
}
