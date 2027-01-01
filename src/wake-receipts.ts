// Only a confirmed handoff can cover another source. A cursor, a current
// group binding, or a failed attempt says nothing about who saw an answer.
import { createHash } from "node:crypto";
import type { WakeState } from "./wake.ts";

type Source = "chat" | "follow";
export type Receipts = { key: string; source: Source; at: number }[];
const ttl = 24 * 3_600_000;
const key = (owner: string, chat: string, id: string) =>
  createHash("sha256").update(JSON.stringify([owner, chat, id])).digest("hex");

export function recordWake(s: WakeState, source: Source, owner: string, chat: string, ids: string[], at: number): void {
  const fresh = ids.filter(Boolean).map((id) => ({ key: key(owner, chat, id), source, at }));
  s.receipts = [...(s.receipts ?? []).filter((r) => at - r.at < ttl), ...fresh].slice(-512);
}

export function coveredBy(s: WakeState, source: Source, owner: string, chat: string, id: string | undefined, at: number): boolean {
  if (!id || !s.receipts?.length) return false;
  const k = key(owner, chat, id);
  return s.receipts.some((r) => r.source === source && r.key === k && at >= r.at && at - r.at < ttl);
}

// Count whole candidate notifications, not individual messages in a batch.
export function compareWake(s: WakeState, merged: boolean): void {
  const counts = s.wakeCounts ??= { candidates: 0, merged: 0 };
  counts.candidates++;
  if (merged) counts.merged++;
}
