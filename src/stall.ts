// Whether the poller still gets on, and what a round is at (#631). A round is many steps, each with a limit of its own; one
// that never comes back would hold up every message, and the login service only sees that the process is there.
import { existsSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import type { Locale } from "./i18n.ts";

/** Nothing begun and nothing ended for this long, and it stands still. */
export const STILL_MS = 60_000;
const LOOK_MS = 5_000;
/** Shorter gaps are a restart. */
export const GAP_MS = 2 * 60_000;
const GAP_KEPT_MS = 24 * 3_600_000, GAP_TOLD_MS = 10 * 60_000;

/** On disk, for whoever looks from outside: what it was at, since when, and when the next sign of life is due at the latest. */
export interface At { at?: string; since?: number; due?: number }

export class Progress {
  private last: number;
  private under = new Map<symbol, { what: string; until: number }>();
  private noted = 0;
  constructor(private record: At, private save: () => void, private now: () => number = Date.now) { this.last = now(); }
  /** The next step of the round. */
  step(what: string): void { this.last = this.now(); this.record.at = what; this.record.since = this.last; this.note(true); }
  /** Something that may take up to `ms` by its own limit. */
  async during<T>(what: string, ms: number, work: () => Promise<T>): Promise<T> {
    const key = Symbol(), began = this.last = this.now();
    this.under.set(key, { what, until: began + ms });
    this.note();
    try { return await work(); } finally { this.under.delete(key); this.last = this.now(); this.note(); }
  }
  /** Between two rounds. */
  rest(ms: number): void { this.last = this.now() + ms; this.record.at = "waiting for the next round"; this.record.since = this.now(); this.note(true); }
  /** The computer slept: that is no standstill. */
  woke(): void { const by = this.now(); this.last = Math.max(this.last, by); for (const x of this.under.values()) x.until = Math.max(x.until, by + STILL_MS); this.note(true); }
  private due(): number { return Math.max(this.last + STILL_MS, ...[...this.under.values()].map((x) => x.until)); }
  private note(always = false): void {
    const at = this.now();
    if (!always && at - this.noted < LOOK_MS) return;
    this.noted = at;
    this.record.due = this.due();
    try { this.save(); } catch { /* the next step */ }
  }
  /** What it has been standing at, and for how long; undefined: it gets on. */
  stuck(): string | undefined {
    const at = this.now();
    if (at <= this.due()) return undefined;
    const open = [...this.under.values()].map((x) => x.what);
    return (this.record.at ?? "start") + (open.length ? " (" + [...new Set(open)].join(", ") + ")" : "") + ", nothing for " + Math.round((at - this.last) / 1000) + " s";
  }
}

/** Looks every few seconds, for as long as the program itself is not held up. */
export function watchOver(p: Progress, stuck: (what: string) => void): () => void {
  let last = Date.now();
  const timer = setInterval(() => {
    const at = Date.now(), late = at - last > 3 * LOOK_MS;
    last = at;
    if (late) return p.woke();
    const what = p.stuck();
    if (what !== undefined) { clearInterval(timer); stuck(what); }
  }, LOOK_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

export interface Before extends At { pid: number; started: number; lastPoll?: number }
/** What a poller left that did not take its record away: it crashed, was killed, or ended itself (leave). Read once. */
export function leftBy(path: string): Before | undefined {
  let found: Before | undefined;
  for (const p of [path + ".last", path]) if (existsSync(p)) try {
    const x = JSON.parse(readFileSync(p, "utf8")) as Before;
    if (x.pid !== process.pid && Number.isFinite(x.started) && (found === undefined || x.started > found.started)) found = x;
  } catch { /* half written */ }
  try { unlinkSync(path + ".last"); } catch { /* none */ }
  return found;
}
/** Takes the record away, or keeps it for the next one when nothing has been read for a while. */
export function leave(path: string, lastPoll: number | undefined, now = Date.now()): void {
  try { if (lastPoll !== undefined && now - lastPoll >= GAP_MS) renameSync(path, path + ".last"); else unlinkSync(path); } catch { /* gone */ }
}

export interface Gap { from: number; to: number }
/** Between two rounds that ended well. */
export const gapOf = (from: number | undefined, to: number): Gap | undefined => (from !== undefined && to - from >= GAP_MS && to - from < GAP_KEPT_MS ? { from, to } : undefined);

const clock = (at: number) => { const d = new Date(at); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
export const gapLine = (g: Gap, lang: Locale): string => (lang === "zh"
  ? `式神从 ${clock(g.from)} 到 ${clock(g.to)} 没有读消息，这段时间发来的现在才送到。回之前看下是不是已经有人回了。`
  : `Shikigami read no messages from ${clock(g.from)} to ${clock(g.to)}. What was sent in between arrives only now: see whether somebody has answered it already.`);

/** Puts the line below the first wake of each session after a gap. */
export class LateNote {
  private gap: Gap | undefined;
  private told = new Set<string>();
  constructor(private lang: Locale) {}
  after(gap: Gap | undefined): void { if (gap === undefined) return; if (gap.from !== this.gap?.from) this.told.clear(); this.gap = gap; }
  add(owner: string, text: string, now = Date.now()): string {
    if (this.gap === undefined || now - this.gap.to > GAP_TOLD_MS || this.told.has(owner.toLowerCase())) return text;
    this.told.add(owner.toLowerCase());
    return text + "\n" + gapLine(this.gap, this.lang);
  }
}
