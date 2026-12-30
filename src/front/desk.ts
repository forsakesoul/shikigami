// The front desk of a group: strangers ask, an AI without any tools drafts, the user sends. It sends nothing by itself.
// One file, for the service that listens and writes drafts, and for the app and the command that show them.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "../i18n.ts";
import { outgoing } from "../mark.ts";
import type { RunTrouble } from "../run-trouble.ts";
import { acquireLock } from "../store.ts";
import { platformDir } from "../wake.ts";
import { everythingPaused } from "../platforms/paused.ts";
import { delicate } from "./delicate.ts";
import { FILES, fileTrouble, REPO } from "./library.ts";
import { ChannelError, type Channel, type Heard, type News, type Why } from "./channel.ts";

export interface Line { id: string; at: number; text: string; kind?: string; beside?: true; /** The desk said it. */ mine?: true }
export interface Group { id: string; name: string; seen: number; on?: true; /** The desk is not in it any more. */ gone?: true; /** Every message of it comes in, and those for somebody else are dropped unread. */ all?: true }
export interface Item {
  id: string; group: string; who: string; name: string; thread?: string; at: number;
  /** What the desk had answered before, where this follows from it. */
  before: Line[]; lines: Line[]; more?: true;
  /** open: waits for a draft or for the user. sending: until it is known. unsure: it may have gone out. back: taken back. */
  state: "open" | "sending" | "sent" | "unsure" | "back";
  run?: { id: string; until: number }; tried?: number; draft?: string;
  /** No draft: "quiet": nobody has to answer, "owner": only the user can, "checks": it did not pass, "run" or a trouble of the AI. "send": it did not go out. */
  why?: "quiet" | "owner" | "checks" | "run" | "send" | Exclude<RunTrouble, "failed">;
  said?: { id: string; text: string; at: number };
  /** What the draft rests on, and whether that is all of it. */
  from?: { title: string; url?: string }[]; sure?: true;
  /** It went out without a click, at the level that the user set. */
  auto?: true;
  /** It tells somebody that their problem is fixed. */
  fix?: true;
}
/** A problem to pass on, and how far it is. */
export interface Case {
  id: string; group: string; thread?: string; /** The message to answer under. */ to: string; who: string; name: string; at: number; lang: Locale;
  repo: string; title: string; text: string;
  /** An issue about the same: it gets this added. */
  same?: { number: number; title: string };
  /** It was looked for one. */
  looked?: true;
  /** unsure: it may be there. closed: without a fix. fixed: and a release came after that. */
  state: "draft" | "opening" | "unsure" | "open" | "closed" | "fixed";
  failed?: true; auto?: true; opened?: number; number?: number;
  /** The session that repairs heard of it. */
  asked?: true; tries?: number; seen?: number; tag?: string;
}
/** me: the user sends every one. common: what rests wholly on their material goes out by itself. all: every draft does. */
export const LEVELS = ["me", "common", "all"] as const;
export type Level = (typeof LEVELS)[number];
export interface State {
  account?: string; paused?: true;
  /** Where the channel goes on. Saved together with what came before it. */
  mark?: number;
  looked?: number; trouble?: { why: Why; since: number; failures: number };
  /** Nobody listened for longer than the app keeps messages. */
  missed?: { from: number; to: number };
  groups: Group[]; items: Item[];
  /** Drafts of today, for the limits. */
  drafts: { at: number; who: string; group: string }[];
  /** At most so many a day. */
  cap: number;
  told?: { at: number; item: string };
  level: Level;
  /** The user's files to answer from, and their public repository on GitHub. */
  files: string[]; repo?: string;
  /** Issues are opened without a click. */
  direct?: true;
  /** The address of the session that repairs. */
  fixer?: string;
  cases: Case[]; gh?: { at: number; ok: boolean }; watched?: number;
}

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const CAPS = [20, 50, 100, 200, 500] as const, REPLY_MAX = 2_000;
/** Drafts in an hour, for one person and for one group. Whoever writes more waits; nothing is dropped. */
export const PERSON = 5, GROUP = 30;
/** Telegram and others let a message be taken back for so long. */
export const BACK_MS = 48 * HOUR;
/** So long the app keeps what nobody fetched. */
const KEPT_MS = DAY;
const LINES = 12, TEXT = 4_000, ITEMS = 500, GROUPS = 100, OVER_MS = 7 * DAY, OPEN_MS = 30 * DAY, SENDING_MS = 2 * MIN, CASE_MS = 120 * DAY, CASES = 200;
const dayOf = (at: number) => new Date(at).toDateString();
export const frontDir = (env: NodeJS.ProcessEnv) => platformDir(env, "front");

export class FrontDesk {
  constructor(readonly env: NodeJS.ProcessEnv = process.env, readonly now: () => number = Date.now) {}
  private path(): string { return join(frontDir(this.env), "desk.json"); }
  state(): State {
    let s: Partial<State> = {};
    try { s = JSON.parse(readFileSync(this.path(), "utf8")) as Partial<State>; } catch (e) {
      // Not to be taken for empty: what waits would be gone.
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    return { ...s, groups: s.groups ?? [], items: s.items ?? [], drafts: s.drafts ?? [], cap: s.cap ?? 100, level: s.level ?? "me", files: s.files ?? [], cases: s.cases ?? [] };
  }
  change<T>(fn: (s: State) => T): T {
    mkdirSync(frontDir(this.env), { recursive: true, mode: 0o700 });
    const unlock = acquireLock(this.path() + ".lock", this.env);
    try {
      const s = this.state(), before = JSON.stringify(s);
      this.tidy(s);
      const result = fn(s);
      if (JSON.stringify(s) !== before) {
        const part = this.path() + "." + process.pid + ".tmp";
        writeFileSync(part, JSON.stringify(s), { mode: 0o600 });
        renameSync(part, this.path());
      }
      return result;
    } finally { unlock(); }
  }
  private tidy(s: State): void {
    const now = this.now();
    s.drafts = s.drafts.filter((d) => now - d.at < HOUR || dayOf(d.at) === dayOf(now));
    for (const i of s.items) {
      // Whoever sent it is gone, and nobody knows whether it arrived.
      if (i.state === "sending" && now - (i.said?.at ?? 0) > SENDING_MS) i.state = "unsure";
      if (i.run && now > i.run.until) Object.assign(i, { run: undefined, tried: now, why: "run" });
    }
    for (const c of s.cases) if (c.state === "opening" && now - (c.opened ?? 0) > SENDING_MS) c.state = "unsure";
    s.cases = s.cases.filter((c) => now - c.at < (c.state === "open" ? CASE_MS : OPEN_MS)).slice(-CASES);
    const over = (i: Item) => i.state === "sent" || i.state === "back";
    s.items = s.items.filter((i) => now - i.at < (over(i) ? OVER_MS : OPEN_MS));
    // What is over goes first.
    if (s.items.length > ITEMS) s.items = [...s.items].sort((a, b) => Number(over(a)) - Number(over(b)) || b.at - a.at).slice(0, ITEMS);
    if (s.missed && now - s.missed.to > 3 * DAY) s.missed = undefined;
  }
  /** Forgets everything of the account that was there. */
  forget(): void { this.change((s) => { for (const k of Object.keys(s) as (keyof State)[]) if (k !== "cap" && k !== "files" && k !== "repo" && k !== "fixer") delete s[k]; Object.assign(s, { groups: [], items: [], drafts: [], cases: [], level: "me" }); }); }
  /** Begins with this account. Another one's is forgotten; the same one with a new key goes on. */
  begin(account: string): void {
    const who = (x = "") => x.slice(0, x.lastIndexOf(":"));
    if (who(this.state().account) !== who(account)) this.forget();
    this.change((s) => { s.account = account; s.trouble = undefined; });
  }
  pause(on: boolean): void { this.change((s) => { s.paused = on || undefined; if (on) for (const i of s.items) i.run = undefined; }); }
  cap(n: number): boolean { if (!(CAPS as readonly number[]).includes(n)) return false; this.change((s) => { s.cap = n; }); return true; }
  level(to: string): boolean { if (!(LEVELS as readonly string[]).includes(to)) return false; this.change((s) => { s.level = to as Level; }); return true; }
  file(path: string, on: boolean): boolean {
    return this.change((s) => {
      if (!on) { const n = s.files.length; s.files = s.files.filter((x) => x !== path); return s.files.length < n; }
      if (s.files.includes(path)) return true;
      if (s.files.length >= FILES || fileTrouble(path)) return false;
      s.files.push(path);
      return true;
    });
  }
  repo(to: string): boolean { if (to !== "" && !REPO.test(to)) return false; this.change((s) => { s.repo = to || undefined; }); return true; }
  direct(on: boolean): void { this.change((s) => { s.direct = on || undefined; }); }
  fixer(to: string): boolean { if (to !== "" && !/^[\w.-]{3,120}$/.test(to)) return false; this.change((s) => { s.fixer = to || undefined; }); return true; }
  /** The user does not want this one passed on, or not followed any more. */
  drop(id: string): boolean { return this.change((s) => { const n = s.cases.length; s.cases = s.cases.filter((c) => c.id !== id || c.state === "opening"); return s.cases.length < n; }); }
  /** Everything is paused. */
  halted(): boolean { return everythingPaused(this.env); }
  /** The user wants the desk in this group, or not any more. */
  cover(group: string, on: boolean): boolean {
    return this.change((s) => {
      const g = s.groups.find((x) => x.id === group);
      if (!g || (on && g.gone)) return false;
      g.on = on || undefined;
      if (!on) s.items = s.items.filter((i) => i.group !== group || i.state !== "open");
      return true;
    });
  }

  /** Takes in what came, together with the mark: after a crash it comes again, or it is here. False: this account is no longer the desk's. */
  take(account: string, came: { news: readonly News[]; mark?: number }): boolean {
    return this.change((s) => {
      if (s.account !== account) return false;
      const now = this.now();
      if (s.looked !== undefined && now - s.looked > KEPT_MS) s.missed = { from: s.looked, to: now - KEPT_MS };
      Object.assign(s, { looked: now, trouble: undefined });
      if (came.mark !== undefined) s.mark = came.mark;
      for (const n of came.news) {
        if ("moved" in n) {
          const { from, to } = n.moved, g = s.groups.find((x) => x.id === from);
          if (!g) continue;
          const other = s.groups.find((x) => x.id === to);
          s.groups = s.groups.filter((x) => x !== other);
          g.id = to;
          for (const i of [...s.items, ...s.cases]) if (i.group === from) i.group = to;
        } else if ("left" in n) { const g = s.groups.find((x) => x.id === n.left); if (g) Object.assign(g, { gone: true, on: undefined }); }
        else if ("group" in n) this.meet(s, n.group);
        else this.hear(s, n.heard);
      }
      return true;
    });
  }
  private meet(s: State, x: { id: string; name: string; all?: boolean }): void {
    const g = s.groups.find((y) => y.id === x.id), name = x.name.slice(0, 200);
    if (g) { Object.assign(g, { name, seen: this.now(), gone: undefined, ...(x.all === undefined ? {} : { all: x.all || undefined }) }); return; }
    // Anybody may add the desk to a group of theirs. Those that the user chose stay.
    s.groups.push({ id: x.id, name, seen: this.now(), ...(x.all ? { all: true } : {}) });
    if (s.groups.length > GROUPS) s.groups = [...s.groups].sort((a, b) => Number(b.on ?? false) - Number(a.on ?? false) || b.seen - a.seen).slice(0, GROUPS);
  }
  private hear(s: State, h: Heard): void {
    if (!s.groups.some((g) => g.id === h.group && g.on)) return;
    if (s.items.some((i) => i.group === h.group && i.lines.some((l) => l.id === h.id))) return;
    const line: Line = { id: h.id, at: h.at, text: h.text.slice(0, TEXT), ...(h.kind ? { kind: h.kind } : {}), ...(h.beside ? { beside: true } : {}) };
    const same = s.items.find((i) => i.state === "open" && !i.fix && i.group === h.group && i.who === h.who && i.thread === h.thread);
    if (same) { // more of the same: one answer for all of it
      same.lines.push(line);
      if (same.lines.length > LINES) { same.lines = same.lines.slice(-LINES); same.more = true; }
      Object.assign(same, { at: h.at, name: h.name.slice(0, 100), run: undefined, tried: undefined, draft: undefined, why: undefined, from: undefined, sure: undefined });
      return;
    }
    const told = h.under === undefined ? undefined : s.items.find((i) => i.group === h.group && i.said?.id === h.under);
    s.items.push({
      id: h.group + "/" + h.id, group: h.group, who: h.who, name: h.name.slice(0, 100), ...(h.thread ? { thread: h.thread } : {}), at: h.at, state: "open", lines: [line],
      before: told ? [...told.lines.slice(-3), { id: told.said!.id, at: told.said!.at, text: told.said!.text, mine: true }] : [],
    });
  }
  failed(account: string, why: Why): void {
    this.change((s) => { if (s.account === account) s.trouble = { why, since: s.trouble?.why === why ? s.trouble.since : this.now(), failures: (s.trouble?.failures ?? 0) + 1 }; });
  }

  /** Why no draft is begun for this one now. */
  held(s: State, i: Item): "person" | "group" | "day" | undefined {
    const now = this.now(), hour = s.drafts.filter((d) => now - d.at < HOUR);
    return s.drafts.filter((d) => dayOf(d.at) === dayOf(now)).length >= s.cap ? "day"
      : hour.filter((d) => d.group === i.group && d.who === i.who).length >= PERSON ? "person"
      : hour.filter((d) => d.group === i.group).length >= GROUP ? "group" : undefined;
  }
  /** Another draft. */
  again(id: string): boolean {
    return this.change((s) => {
      const i = s.items.find((x) => x.id === id);
      if (!i || i.state !== "open" || i.run || i.fix) return false;
      Object.assign(i, { tried: undefined, draft: undefined, why: undefined, from: undefined, sure: undefined });
      return true;
    });
  }
  /** The user is through with it. */
  done(id: string): boolean { return this.change((s) => { const n = s.items.length; s.items = s.items.filter((i) => i.id !== id || i.state === "sending"); return s.items.length < n; }); }

  /** The user sends this. The AI's words leave with its mark, where that is on; what they typed is theirs. */
  async send(channel: Channel, id: string, words: string): Promise<"gone" | "failed" | undefined> { return this.out(channel, id, words, () => true); }
  /** Sends a draft without a click, where the level allows that. Looked at anew under the lock: the user may have changed their mind while it was written. */
  async auto(channel: Channel, id: string): Promise<void> {
    const i = this.state().items.find((x) => x.id === id);
    if (i?.draft !== undefined && this.byItself(this.state(), i)) await this.out(channel, id, i.draft, (s, x) => x.draft === i.draft && this.byItself(s, x), true);
  }
  byItself(s: State, i: Item): boolean {
    if (s.level === "me" || s.paused || i.state !== "open" || i.draft === undefined || !s.groups.some((g) => g.id === i.group && g.on) || everythingPaused(this.env)) return false;
    // Money, codes, accounts and bans are the user's at every level.
    if (delicate([...i.before, ...i.lines].map((l) => l.text).join("\n") + "\n" + i.draft)) return false;
    return s.level === "all" || i.sure === true;
  }
  private async out(channel: Channel, id: string, words: string, may: (s: State, i: Item) => boolean, auto = false): Promise<"gone" | "failed" | undefined> {
    const text = words.trim(), now = this.now();
    if (text === "" || [...text].length > REPLY_MAX) return "failed";
    // Noted first: after a crash it is not known whether it went out, and it is not sent twice.
    const item = this.change((s) => {
      const i = s.items.find((x) => x.id === id);
      if (!i || i.state !== "open" || s.account !== channel.account || !may(s, i)) return undefined;
      const out = this.marked(i, text, !auto);
      Object.assign(i, { state: "sending", run: undefined, why: undefined, ...(auto ? { auto: true } : {}), said: { id: "", text: out, at: now } });
      return { ...i, out };
    });
    if (!item) return "gone";
    const settle = (fn: (i: Item) => void) => this.change((s) => { const i = s.items.find((x) => x.id === id); if (i) fn(i); });
    try {
      const sent = await channel.send(item.group, item.out, { id: item.lines.at(-1)!.id, ...(item.thread ? { thread: item.thread } : {}) });
      settle((i) => Object.assign(i, { state: "sent", said: { id: sent, text: item.out, at: this.now() } }));
      return undefined;
    } catch (e) {
      const unsure = !(e instanceof ChannelError) || e.why === "unsure";
      // What the user wrote stays in the field.
      settle((i) => Object.assign(i, unsure ? { state: "unsure" } : { state: "open", said: undefined, auto: undefined, draft: i.draft ?? text, tried: i.tried ?? now, why: "send" }));
      return "failed";
    }
  }
  marked(i: Item, text: string, approved = true): string { return i.draft !== undefined && text === i.draft ? outgoing(i.draft, { chat: "front:" + i.group, approved }, this.env) : text; }
  /** Deletes for everybody what went out. */
  async takeBack(channel: Channel, id: string): Promise<"gone" | "failed" | undefined> {
    const i = this.state().items.find((x) => x.id === id);
    if (i?.state !== "sent" || !i.said?.id || this.now() - i.said.at >= BACK_MS) return "gone";
    try { await channel.takeBack(i.group, i.said.id); } catch { return "failed"; }
    this.change((s) => { const x = s.items.find((y) => y.id === id); if (x) x.state = "back"; });
    return undefined;
  }
  /** Everything of it on this computer. */
  erase(): void { rmSync(frontDir(this.env), { recursive: true, force: true }); }
}
