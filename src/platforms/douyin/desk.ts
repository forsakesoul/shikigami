// Looks at the comments of the user's Douyin accounts and sends the replies they press Send on, in their own Chrome through
// chrome-use. Douyin restricts accounts that look automated, so this looks seldom, at uneven times and not at night, never at two
// accounts at once, and stops when Douyin objects. Nothing is ever sent by itself.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answer, chromeThere, chromeUsePath, evaluate, evaluateLong, inTab, inner, isObject, ownChromeRunner, reach, type Json, type Pace } from "../chrome.ts";
import { lately } from "../../lately.ts";
import { outgoing, unmark } from "../../mark.ts";
import { claim, freeAt, line } from "../check.ts";
import { everythingPaused } from "../paused.ts";
import type { CliRun } from "../types.ts";
import { answersScript, boxScript, commentsOf, filledScript, findScript, HOME, lookScript, MARK, whoScript } from "./page.ts";
import { count, fanOf, trim } from "./fans.ts";
import { changeDouyin, douyin, tidy, TROUBLES, type Comment, type State, type Trouble } from "./state.ts";

/** Between two looks at one account: about half an hour, never the same. */
const EVERY_MS = 30 * 60_000;
export const nextLook = (now: number, random: number): number => now + Math.round(EVERY_MS * (0.8 + 0.4 * random));
/** From 23:00 to 8:00 nobody looks. */
export const asleep = (now: number): boolean => { const h = new Date(now).getHours(); return h >= 23 || h < 8; };
/** The user has to do something about these: no second try. */
const AT_ONCE: ReadonlySet<Trouble> = new Set<Trouble>(["no_cli", "signed_out", "challenge", "other_account"]);
const MAX_FAILURES = 2;
/** Comments from before an account was added that still count as new. */
const BEFORE_MS = 7 * 864e5;
export const REPLY_MAX = 500;
/** How long the page may take to show a comment, open the box and show the reply, in steps of about a second. */
const FIND = 25, BOX = 6, FILL = 6;
/** Looks for the reply after the click. */
const CONFIRM = 4;

export interface Browser { dir: string; name: string; connected: boolean; extension: boolean }
export interface DouyinDeps extends Pace {
  now: () => number;
  /** chrome-use; null where it is not installed. */
  chrome: () => CliRun | null;
  /** Google Chrome was used on this Mac. */
  chromeThere: () => boolean;
  /** Runs a program and says whether it went well. */
  run: (...command: string[]) => Promise<boolean>;
}
export const douyinDeps = (env: NodeJS.ProcessEnv): DouyinDeps => ({
  now: Date.now, random: Math.random, wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  chrome: () => { const bin = chromeUsePath(env, "OCS_CHROME_USE_CLI"); return bin === null ? null : ownChromeRunner(bin, env); },
  chromeThere,
  run: async (...command) => { try { return (await Bun.spawn(command, { stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 60_000 }).exited) === 0; } catch { return false; } },
});
const known = (v: unknown): Trouble => ((TROUBLES as readonly unknown[]).includes(v) ? v as Trouble : "page");
type Me = { uid: string; name: string; handle: string };
const meOf = (v: unknown): Me | null => {
  if (!isObject(v) || typeof v.uid !== "string" || !/^\d{1,30}$/.test(v.uid)) return null;
  return { uid: v.uid, name: line(v.name, 60) || v.uid, handle: line(v.handle, 60) };
};

const by = (v: unknown): string | undefined => (typeof v === "string" && /^[1-9]\d{3,29}$/.test(v) ? v : undefined);

export class Douyin {
  constructor(readonly env: NodeJS.ProcessEnv = process.env, private deps: DouyinDeps = douyinDeps(env)) {}

  /** Asked for all the time, so it is locked and written only when there is something to tidy. */
  state(): State { const s = douyin(this.env), was = JSON.stringify(s); tidy(s, this.deps.now()); return JSON.stringify(s) === was ? s : this.change((x) => x); }
  change<T>(fn: (s: State) => T): T { return changeDouyin(this.env, this.deps.now(), fn); }
  installed(): boolean { return this.deps.chrome() !== null; }
  paused(): boolean { return everythingPaused(this.env); }
  /** When the next look is allowed, whichever account it is for; 0 for now. */
  freeAt(): number { return freeAt("douyin", this.env, this.deps.now()); }

  // ---- accounts ----

  /** The users of Google Chrome on this Mac. Null: chrome-use does not say, or macOS did not let it look. */
  async browsers(): Promise<Browser[] | null> {
    const chrome = this.deps.chrome();
    if (chrome === null) return null;
    const list = inner(answer(await chrome(["browsers", "--json"])).data, "browsers");
    if (!Array.isArray(list)) return null;
    const users = list.filter(isObject).flatMap((b) => (typeof b.dir === "string" && /^[\w][\w .-]{0,60}$/.test(b.dir) && String(b.root).endsWith("/Google/Chrome")
      ? [{ dir: b.dir, name: line(b.name, 60) || b.dir, connected: b.connected === true, extension: b.hasExtension === true && b.extensionDisabled !== true }] : []));
    // While macOS asks the user, and after a no, chrome-use names nobody and calls that a success.
    return users.length === 0 && this.deps.chromeThere() ? null : users;
  }
  /** Shows a page in a Chrome user, in front: only ever after a click. */
  show(dir: string, url: string): Promise<boolean> { return this.deps.run("/usr/bin/open", "-na", "Google Chrome", "--args", "--profile-directory=" + dir, url); }
  /** Shows a page in whichever browser the user has. */
  site(url: string): Promise<boolean> { return this.deps.run("/usr/bin/open", url); }
  /** Lets the user sign in to Douyin in this Chrome user. */
  async signIn(b: Browser): Promise<boolean> {
    if (!(await this.show(b.dir, HOME))) return false;
    this.change((s) => { s.adding = { dir: b.dir, chrome: b.name, at: this.deps.now() }; });
    return true;
  }
  /** Has chrome-use reach this Chrome user: it opens a window there, or the page of its extension. */
  async connect(dir: string): Promise<boolean> {
    const chrome = this.deps.chrome();
    return chrome !== null && (await chrome(["connect", "--browser", dir])).code === 0;
  }
  /** Looks who signed in, and keeps the account. */
  async identify(): Promise<void> {
    const at = this.deps.now(), adding = this.change((s) => { if (s.adding) { s.adding.checking = at; s.adding.trouble = undefined; } return s.adding && { ...s.adding }; });
    if (!adding) return;
    const got = await this.who(adding.dir).catch((): Trouble => "page");
    this.change((s) => {
      if (s.adding?.checking !== at) return; // given up, or another one
      if (typeof got === "string") { s.adding.checking = undefined; s.adding.trouble = got; return; }
      const old = s.accounts.find((a) => a.uid === got.uid);
      if ((old && old.dir !== adding.dir) || s.accounts.some((a) => a.dir === adding.dir && a.uid !== got.uid)) { s.adding.checking = undefined; s.adding.trouble = "taken"; return; }
      s.adding = undefined;
      if (old) { Object.assign(old, { name: got.name, handle: got.handle, trouble: undefined }); return; }
      s.accounts.push({ ...got, dir: adding.dir, chrome: adding.chrome, on: false, turned: 0, since: at - BEFORE_MS, next: 0, failures: 0, works: {} });
    });
  }
  private async who(dir: string): Promise<Me | Trouble> {
    const chrome = this.deps.chrome();
    if (chrome === null) return "no_cli";
    const there = await reach(chrome, dir);
    if (there !== "open") return there === "failed" ? "open" : there;
    const v = await inTab(chrome, "shikigami-douyin", dir, HOME, this.deps, (run) => evaluateLong(run, whoScript(), this.deps));
    if (v === "failed") return "open";
    if (v === null) return "page";
    return v.error !== undefined ? known(v.error) : meOf(v.me) ?? "shape";
  }
  turn(uid: string, on: boolean): boolean {
    return this.change((s) => {
      const a = s.accounts.find((x) => x.uid === uid);
      if (!a) return false;
      Object.assign(a, { on, turned: this.deps.now(), next: 0, failures: 0, stopped: undefined });
      return true;
    });
  }
  remove(uid: string): boolean {
    return this.change((s) => {
      const n = s.accounts.length;
      // What may be public by now is not to be lost sight of.
      if (s.comments.some((c) => c.uid === uid && c.state === "sending")) return false;
      s.accounts = s.accounts.filter((a) => a.uid !== uid);
      s.comments = s.comments.filter((c) => c.uid !== uid);
      return s.accounts.length < n;
    });
  }

  // ---- looking ----

  /** One look at one account. `turned`: the service's own look, which ends when the user turned it off meanwhile. */
  async look(uid: string, turned?: number): Promise<Trouble | "early" | "ok" | "gone"> {
    const at = this.deps.now(), a = this.state().accounts.find((x) => x.uid === uid);
    if (!a || a.looking !== undefined) return "gone";
    if (this.paused()) return "paused";
    const chrome = this.deps.chrome(), there = chrome === null ? "no_cli" : await reach(chrome, a.dir);
    if (chrome === null || there !== "open") return this.failed(uid, there === "failed" ? "open" : there as Trouble, turned);
    const started = this.change((s) => {
      const x = s.accounts.find((x) => x.uid === uid);
      if (!x || x.looking !== undefined || (turned !== undefined && !(x.on && x.turned === turned))) return "gone";
      if (claim("douyin", this.env, at) > 0) return "early";
      x.looking = at;
      return { since: x.since, works: { ...x.works } };
    });
    if (typeof started === "string") return started as "gone" | "early";
    let v: Json | null | "failed";
    try { v = await inTab(chrome, "shikigami-douyin", a.dir, HOME, this.deps, (run) => evaluateLong(run, lookScript({ uid, ...started }), this.deps, 150)); } catch { v = null; }
    if (v === "failed") return this.failed(uid, "open", turned);
    if (v === null) return this.failed(uid, "page", turned);
    if (v.error !== undefined) return this.failed(uid, known(v.error), turned);
    const me = meOf(v.me), works = v.works, found = v.comments;
    if (me === null || !isObject(works) || !Array.isArray(found)) return this.failed(uid, "shape", turned);
    if (me.uid !== uid) return this.failed(uid, "other_account", turned);
    this.change((s) => {
      const x = s.accounts.find((x) => x.uid === uid);
      if (!x) return;
      Object.assign(x, { name: me.name, handle: me.handle, looking: undefined, read: at, failures: 0, trouble: undefined, left: Number(v.left) || undefined });
      for (const [k, w] of Object.entries(works)) if (isObject(w)) x.works[k] = { count: Number(w.count) || 0, at: Number(w.at) || 0 };
      // What is here already is counted first, once.
      if (s.fans === undefined) { s.fans = []; for (const c of [...s.comments].sort((a, b) => a.at - b.at)) count(s, c.uid, c.by, c.from, c.at); }
      for (const c of found.filter(isObject).sort((a, b) => Number(a.at) - Number(b.at))) if (Number(c.at) > 0) {
        count(s, uid, by(c.by), line(c.from, 60), Number(c.at));
        const f = fanOf(s, uid, by(c.by), line(c.from, 60));
        if (f && typeof c.face === "string" && c.face.startsWith("https://") && c.face.length <= 1_000) f.face = c.face;
      }
      trim(s);
      for (const c of found.filter(isObject)) {
        const id = c.id, when = Number(c.at);
        if (typeof id !== "string" || id === "" || id.length > 200 || typeof c.item !== "string" || typeof c.plain !== "string" || !(when > 0)) continue;
        const old = s.comments.find((y) => y.id === id);
        if (old) { if (old.state === "open" && c.answered === true) Object.assign(old, { state: "answered", moved: at, run: undefined }); continue; }
        if (c.answered === true) continue; // the user was there first
        s.comments.push({ id, uid, ...(by(c.by) ? { by: by(c.by) } : {}), item: c.item, plain: c.plain, recent: c.recent === true, title: line(c.title, 80), from: line(c.from, 60), text: line(c.text), at: when, state: "open", moved: at });
      }
    });
    return "ok";
  }
  private failed(uid: string, reason: Trouble, turned?: number): Trouble {
    const at = this.deps.now();
    this.change((s) => {
      const a = s.accounts.find((x) => x.uid === uid);
      if (!a) return;
      a.looking = undefined;
      a.trouble = { at, reason };
      // A closed Chrome is no failure: it is looked at when it is open again.
      if (reason === "closed" || (turned !== undefined && a.turned !== turned)) return;
      a.failures++;
      if (a.on && (AT_ONCE.has(reason) || a.failures >= MAX_FAILURES)) a.stopped = { at, reason };
    });
    return reason;
  }
  /** The service's round: the account that is due, if any. */
  async round(): Promise<void> {
    const now = this.deps.now();
    if (asleep(now) || this.freeAt() > 0 || this.paused()) return;
    const a = this.change((s) => {
      const due = s.accounts.filter((x) => x.on && x.stopped === undefined && x.looking === undefined && now >= x.next).sort((x, y) => x.next - y.next)[0];
      if (due) due.next = nextLook(now, this.deps.random());
      return due && { ...due };
    });
    if (a && (await this.look(a.uid, a.turned)) === "early") this.change((s) => { const x = s.accounts.find((x) => x.uid === a.uid); if (x && x.turned === a.turned) x.next = now; });
  }

  // ---- answering ----

  /** Notes that the user sends this reply; deliver() then does it. False: it is not open any more. */
  take(id: string, text: string, person?: string): boolean {
    const body = text.replace(/\s*\n\s*/g, " ").trim(); // Enter could send half of it
    if (body === "" || [...body].length > REPLY_MAX || this.paused()) return false;
    return this.change((s) => {
      const c = s.comments.find((x) => x.id === id);
      if (!c || c.state !== "open" || !s.accounts.some((a) => a.uid === c.uid) || s.comments.some((x) => x.state === "sending")) return false;
      // The draft as it was: the AI's words, with the user's yes. Anything else they typed themselves.
      const own = c.own === true || body !== c.draft?.replace(/\s*\n\s*/g, " ").trim() ? true as const : undefined;
      Object.assign(c, { state: "sending", own, reply: { text: own ? body : outgoing(body, { person, approved: true }), at: this.deps.now() }, run: undefined, trouble: undefined, moved: this.deps.now() });
      return true;
    });
  }
  /** Sends what take() noted: once, whatever comes of it. */
  async deliver(id: string): Promise<void> {
    const s = this.state(), c = s.comments.find((x) => x.id === id), a = s.accounts.find((x) => x.uid === c?.uid), at = c?.reply?.at;
    if (!c || !a || c.state !== "sending" || at === undefined) return;
    const text = c.reply!.text;
    /** Only for this try: another program may have given it up in the meantime. */
    const mine = (fn: (x: Comment) => void) => this.change((s) => { const x = s.comments.find((y) => y.id === id); if (x?.state !== "sending" || x.reply?.at !== at) return false; fn(x); x.moved = this.deps.now(); return true; });
    const back = (why: Trouble) => {
      mine((x) => { Object.assign(x, { state: "open", draft: x.own ? text : unmark(text), reply: undefined, trouble: why }); });
      if (AT_ONCE.has(why)) this.failed(a.uid, why);
    };
    const chrome = this.deps.chrome();
    if (chrome === null) return back("no_cli");
    let clicked = false;
    try {
      const there = await reach(chrome, a.dir);
      if (there !== "open") return back(there === "failed" ? "open" : there);
      const done = await inTab(chrome, "shikigami-douyin-reply", a.dir, commentsOf(c.plain), this.deps, async (run) => {
        const replies = async (): Promise<string[] | Trouble> => {
          const v = await evaluateLong(run, answersScript(a.uid, c), this.deps);
          return v === null ? "page" : v.error !== undefined ? known(v.error) : Array.isArray(v.mine) ? v.mine.map(String) : "shape";
        };
        const until = async (times: number, script: string, is: (v: Json) => boolean): Promise<Json | null> => {
          let v: Json | null = null;
          for (let i = 0; i < times; i++) { v = await evaluate(run, script); if (v !== null && is(v)) return v; await this.deps.wait(1000); }
          return v;
        };
        const before = await replies();
        if (typeof before === "string") return before;
        if (before.length > 0) { mine((x) => { Object.assign(x, { state: "answered", draft: x.own ? text : unmark(text), reply: undefined }); }); return null; }
        const found = await until(FIND, findScript(id, c.text), (v) => v.found === true);
        if (found?.found !== true) return "missing";
        if (found.same !== true) return "changed";
        if (found.button !== true) return "page";
        await run(["click", "[" + MARK + '="reply"]']);
        const box = await until(BOX, boxScript(id), (v) => v.box === true);
        if (box?.box !== true || box.empty !== true) return "page";
        const dir = mkdtempSync(join(tmpdir(), "shikigami-douyin-"));
        try { // From a file: whatever it begins with, it is not taken for an option.
          writeFileSync(join(dir, "text.txt"), text, { mode: 0o600 });
          await run(["fill", "[" + MARK + '="box"]', "--file", join(dir, "text.txt")]);
        } finally { rmSync(dir, { recursive: true, force: true }); }
        const ready = await until(FILL, filledScript(id, text), (v) => v.ok === true);
        if (ready?.ok !== true) return "page";
        // The last moment to stop: afterwards it may be public.
        const me = await evaluateLong(run, whoScript(), this.deps);
        if (me === null || me.error !== undefined) return me === null ? "page" : known(me.error);
        if (meOf(me.me)?.uid !== a.uid) return "other_account";
        if (this.paused()) return "paused";
        if ((await evaluate(run, filledScript(id, text)))?.ok !== true) return "page";
        if (!mine((x) => { x.reply!.clicked = this.deps.now(); })) return null;
        clicked = true;
        await run(["click", "[" + MARK + '="send"]']);
        const plain = (t: string) => t.replace(/\s+/g, "");
        for (let i = 0; i < CONFIRM; i++) {
          await this.deps.wait(2500);
          const after = await replies();
          if (typeof after !== "string" && after.some((t) => plain(t) === plain(text))) { mine((x) => { x.state = "sent"; }); lately("sent"); return null; }
        }
        mine((x) => { x.state = "unknown"; });
        return null;
      });
      if (done !== null) back(done === "failed" ? "open" : done);
    } catch {
      if (clicked) mine((x) => { x.state = "unknown"; }); else back("page");
    }
  }
  /** Nobody needs to answer this one, or the user saw to it: also when it is not known whether a reply went out. */
  dismiss(id: string): boolean {
    return this.change((s) => {
      const c = s.comments.find((x) => x.id === id);
      if (!c || (c.state !== "open" && c.state !== "unknown")) return false;
      Object.assign(c, { state: "dismissed", run: undefined, moved: this.deps.now() });
      return true;
    });
  }
  /** Shows the work with this comment in the account's Chrome user. */
  async visit(id: string): Promise<boolean> {
    const s = this.state(), c = s.comments.find((x) => x.id === id), a = s.accounts.find((x) => x.uid === c?.uid);
    return c !== undefined && a !== undefined && this.show(a.dir, commentsOf(c.plain));
  }
}
