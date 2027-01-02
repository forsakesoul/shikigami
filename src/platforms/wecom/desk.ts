// Looks for messages that WeCom passed on to WeChat and keeps those that wait for the user. It never sends.
import { everythingPaused } from "../paused.ts";
import { Unread, type Chat, type Row, type Source, type Trouble } from "./source.ts";
import { changeWecom, LINES, wecomState, type Item, type Line, type Seen, type State } from "./state.ts";

/** What was written shortly before is read too, for the draft. */
const BEFORE_MS = 24 * 60 * 60_000;
/** How long wechat-use may be busy or WeChat closed before that counts as trouble to tell about. */
export const TELL_AFTER = 10;

export interface WecomDeps {
  now: () => number;
  /** Null: wechat-use is not installed. */
  source: () => Source | null;
  /** Shows WeCom's window. Nothing is typed or clicked there. */
  show: () => Promise<boolean>;
}
const usual: Omit<WecomDeps, "source"> = {
  now: Date.now,
  show: async () => { try { return (await Bun.spawn(["/usr/bin/open", "-b", "com.tencent.WeWorkMac"], { stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 20_000 }).exited) === 0; } catch { return false; } },
};

export class Wecom {
  private deps: WecomDeps;
  constructor(readonly env: NodeJS.ProcessEnv, source: WecomDeps["source"], over: Partial<WecomDeps> = {}) { this.deps = { ...usual, source, ...over }; }
  now(): number { return this.deps.now(); }
  state(): State { return wecomState(this.env); }
  change<T>(fn: (s: State) => T): T { return changeWecom(this.env, this.now(), fn); }
  installed(): boolean { return this.deps.source() !== null; }
  paused(): boolean { return everythingPaused(this.env); }

  /** Off forgets the messages and keeps which groups were chosen. */
  turn(on: boolean): void {
    this.change((s) => {
      if (s.on === on) return;
      s.poll = (s.poll ?? 0) + 1;
      s.on = on;
      s.items = [];
      s.trouble = undefined;
      if (on) { s.since = this.now(); for (const c of s.chats) Object.assign(c, { read: s.since, ids: [] }); }
    });
  }
  /** Drafts for a group, or none any more. */
  cover(chat: string, on: boolean): boolean {
    return this.change((s) => {
      const c = s.chats.find((x) => x.chat === chat);
      if (!c || c.group === false) return false;
      if (on && !c.on) Object.assign(c, { on: true, read: this.now(), ids: [] });
      if (!on) { c.on = undefined; s.items = s.items.filter((i) => i.chat !== chat); }
      return true;
    });
  }
  /** The user saw to it, in WeCom or not at all. */
  done(chat: string): boolean { return this.change((s) => { const n = s.items.length; s.items = s.items.filter((i) => i.chat !== chat); return s.items.length < n; }); }
  /** Another draft. */
  again(chat: string): boolean {
    return this.change((s) => {
      const i = s.items.find((x) => x.chat === chat);
      if (!i || i.run || i.why === "unread" || i.why === "who") return false;
      Object.assign(i, { tried: undefined, draft: undefined, why: undefined, copied: undefined });
      return true;
    });
  }
  /** The user has the reply in the clipboard now; then WeCom comes up. */
  async take(chat: string): Promise<"gone" | "failed" | undefined> {
    const at = this.now();
    if (!this.change((s) => { const i = s.items.find((x) => x.chat === chat); if (i) i.copied = at; return i !== undefined; })) return "gone";
    return (await this.deps.show()) ? undefined : "failed";
  }

  /** One look. Without being asked it only looks while it is on. */
  async look(asked = false): Promise<Trouble | "ok" | "off"> {
    const start = this.state();
    if ((!start.on && !asked) || (this.paused() && !asked)) return "off";
    const source = this.deps.source();
    if (source === null) return this.failed("no_cli");
    // A later foreground or background poll supersedes unfinished reads.
    const poll = this.change(s => s.poll = (s.poll ?? 0) + 1);
    try {
      const list = await source.chats(0), at = this.now();
      this.change((s) => {
        if (s.poll !== poll) return;
        // Another WeChat account: its chats are other chats.
        if (s.account !== undefined && s.account !== list.account) Object.assign(s, { chats: [], items: [], since: at, found: undefined });
        s.account = list.account;
        s.looked = at;
        if (list.chats === null) { s.found ??= "none"; return; }
        if (s.found !== "reminder") s.found = "some";
        for (const c of list.chats) this.note(s, c);
      });
      if (this.state().poll !== poll) return "ok";
      if (this.state().on && list.chats !== null) for (const c of this.state().chats) {
        const last = list.chats.find((x) => x.chat === c.chat)?.last ?? 0;
        if (last < Math.floor(c.read / 1000) * 1000 || !(c.group === false || c.on)) continue;
        if (last === Math.floor(c.read / 1000) * 1000 && c.ids.length > 0 && at - last > 5_000) continue; // read already
        const got = await source.rows(c.chat, Math.min(c.read, at - BEFORE_MS));
        if (this.state().poll !== poll) return "ok";
        if (got.account !== list.account) {
          // The account changed between listing and reading. Do not leave the old drafts available until the next poll.
          this.change((s) => {
            if (s.poll === poll && s.account === list.account) Object.assign(s, { account: got.account, chats: [], items: [], since: this.now(), found: undefined });
          });
          return this.failed("shape", poll);
        }
        this.change((s) => { if (s.poll === poll && s.on && s.account === got.account) take(s, c.chat, got.rows, got.more); });
      }
      if (this.state().trouble) this.change((s) => { if (s.poll === poll) s.trouble = undefined; });
      return "ok";
    } catch (e) { return this.failed(e instanceof Unread ? e.why : "failed", poll); }
  }
  private note(s: State, c: Chat): void {
    const old = s.chats.find((x) => x.chat === c.chat);
    if (old) {
      // A chat no longer identified as direct needs explicit coverage before any more drafts.
      if ((old.group === false) !== (c.group === false)) {
        s.items = s.items.filter((i) => i.chat !== c.chat);
        Object.assign(old, { on: undefined, read: this.now(), ids: [] });
      }
      Object.assign(old, { name: c.name, last: c.last, group: c.group });
    }
    else s.chats.push({ ...c, read: s.since, ids: [] });
  }
  private failed(reason: Trouble, poll?: number): Trouble {
    this.change((s) => { if (poll !== undefined && s.poll !== poll) return; s.trouble = { at: this.now(), reason, failures: (s.trouble?.failures ?? 0) + 1 }; });
    return reason;
  }
}

function line(r: Row, c: Seen): Line {
  // A display name alone cannot tell an outgoing message from an incoming one.
  const from = r.from || (r.mine === false && c.group === false && c.name !== c.chat ? c.name : "");
  const uncertain = r.mine === undefined || (!r.mine && !from);
  return {
    id: r.id, at: r.at, from, ...(r.mine ? { mine: true } : {}), ...(uncertain ? { uncertain: true } : {}),
    text: r.kind === "text" || r.kind === "link" ? r.text : "",
    ...(r.kind === "text" ? {} : { kind: r.kind || "other" }),
  };
}
/** Takes in what was read in one chat. */
export function take(s: State, chat: string, rows: Row[], more: boolean): void {
  const c = s.chats.find((x) => x.chat === chat);
  if (!c || (c.group !== false && !c.on)) return;
  const whole = (at: number) => Math.floor(at / 1000) * 1000, from = whole(c.read);
  const fresh = rows.filter((r) => r.at >= from && r.at >= whole(s.since) && !c.ids.includes(r.id) && r.kind !== "system");
  mark(c, rows);
  if (fresh.length === 0) return;
  if (fresh.some((r) => r.kind === "text" || r.kind === "link")) s.found = "some";
  else if (fresh.some((r) => r.kind === "reminder")) s.found = "reminder";
  const old = s.items.find((i) => i.chat === chat), mine = fresh.findLastIndex((r) => r.mine === true), open = fresh.slice(mine + 1);
  // The user answered: what was before that waits no more.
  if (mine >= 0) s.items = s.items.filter((i) => i.chat !== chat);
  if (open.length === 0) return;
  // Copied: they most likely answered up to there. WeChat may never show that they did.
  const kept = mine >= 0 || old?.copied !== undefined ? [] : old?.lines ?? [], lines = [...kept, ...open.map((r) => line(r, c))], first = lines[0]!.id;
  const place = rows.findIndex((r) => r.id === first), before = place >= 0 ? rows.slice(0, place).filter((r) => r.kind !== "system").map((r) => line(r, c)) : old?.before ?? [];
  const item: Item = { chat, before: before.slice(-LINES), lines: lines.slice(-LINES), at: open.at(-1)!.at, ...(more || lines.length > LINES || (kept.length > 0 && old?.more) ? { more: true as const } : {}) };
  const last = item.lines.at(-1)!;
  if (item.lines.some((l) => l.uncertain) || (kept.length && old?.why === "who")) item.why = "who";
  else if (last.kind || !last.text) item.why = "unread";
  if (item.why) item.tried = item.at;
  s.items = [item, ...s.items.filter((i) => i.chat !== chat)];
}
function mark(c: Seen, rows: Row[]): void {
  const last = rows.at(-1);
  if (!last || last.at < Math.floor(c.read / 1000) * 1000) return;
  c.ids = [...(Math.floor(c.read / 1000) * 1000 === last.at ? c.ids : []), ...rows.filter((r) => r.at === last.at).map((r) => r.id)].filter((x, i, a) => a.indexOf(x) === i).slice(-50);
  c.read = last.at;
}
