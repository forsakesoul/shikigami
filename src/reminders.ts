// The to-dos (todos.ts) in Apple Reminders as well, and so on the user's phone, through the program reminders-use. Without it, or
// on another system, they are in Shikigami's own list only. What the user does there counts: it is always heard first, and what
// they ticked off, changed or removed there is not written over. reminders-use sees to that too, for what was not heard yet.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { dayOf } from "./dates.ts";
import type { Locale } from "./i18n.ts";
import type { CliRun } from "./platforms/types.ts";
import { active, change, decide, look, nameIn, ticked, type Todo, type Todos } from "./todos.ts";

const MIN = 60_000;
/** Between two looks at it. It is a program that has to start for each. */
const EVERY = 10 * MIN;
/** The computer slept if nothing ran for so long. iCloud then needs a while, and does not say when it is through. */
const SLEPT = 5 * MIN, SETTLE = 5 * MIN;

export function remindersCliPath(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env.OCS_REMINDERS_CLI;
  if (typeof explicit === "string" && explicit !== "") return existsSync(explicit) ? explicit : null;
  if (process.platform !== "darwin") return null;
  for (const dir of [...(env.PATH ?? "").split(delimiter), join(homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]) {
    if (dir !== "" && existsSync(join(dir, "reminders-use"))) return join(dir, "reminders-use");
  }
  return null;
}
const ALLOWED = new Set(["add", "done", "undo", "rm", "changes", "lists", "show"]);
/** For cliRunner: nothing that opens or removes a list, or asks for access. */
export function refuseReminders(args: readonly string[]): string | null {
  return ALLOWED.has(args[0] ?? "") && !(args[0] === "lists" && !args[1]?.startsWith("--") && args.length > 1) ? null : "shikigami does not run reminders-use " + args.slice(0, 2).join(" ");
}

const LIST: Record<Locale, string> = { zh: "式神待办", en: "Shikigami to-dos", ja: "式神のやること", es: "Pendientes de Shikigami" };
/** From whom, when and to which mailbox: enough to find the message. Nothing of what it says. */
const noteOf = (t: Todo): string => [nameIn(t.who), dayOf(t.at), t.place?.account ?? ""].filter((x) => x !== "").join(" · ");
/** Others write there, too: ours have a name of their own. */
const OURS = "shikigami:";

interface Change { key?: string; change: string; at: string; to?: string; completedAt?: string }
interface Reply { ok: boolean; error?: { code: string }; results?: { outcome: string; reason?: string }[]; reminders?: { list?: string }[]; lists?: { title: string }[]; changes?: Change[]; cursor?: number }
type Op = { do: "add" | "done" | "undo" | "rm"; t: Todo };

/** What is not there as it is here. rested: what is there already may be changed; until then only what the user said themselves is. */
function differs(s: Todos, rested: boolean): Op[] {
  return s.todos.flatMap((t): Op[] => {
    const w = t.written;
    if (t.held || t.refused) return [];
    if (!w) return t.state === "open" && active(s) ? [{ do: "add", t }] : [];
    if (t.state === "dropped") return [{ do: "rm", t }];
    if (t.state === "done") return w.state === "open" && (rested || t.ended?.by === "user") ? [{ do: "done", t }] : [];
    if (w.state === "done") return [{ do: "undo", t }];
    return rested && !t.theirs && (w.title !== t.title || w.due !== t.due) ? [{ do: "add", t }] : [];
  });
}

/** Takes in what the user did there. */
function hear(s: Todos, changes: readonly Change[], listGone: boolean, now: number): void {
  for (const c of changes) {
    const t = s.todos.find((x) => OURS + x.key === c.key);
    if (!t) continue;
    const day = c.to?.slice(0, 10);
    if (c.change === "completed") {
      ticked(s, t, Math.min(now, Date.parse(c.completedAt ?? c.at) || now), now);
      if (t.written) t.written.state = "done";
    } else if (c.change === "reopened") {
      decide(s, t.id, "undone", now);
      if (t.written) t.written.state = "open";
    } else if (c.change === "deleted") {
      delete t.written;
      // The list was removed, and with it all that is in it: that says nothing about each of them.
      if (!listGone && t.state === "open") decide(s, t.id, "drop", now);
    } else if (c.change === "reappeared") {
      if (t.state === "dropped") t.state = "open";
      t.written = { title: t.title, ...(t.due ? { due: t.due } : {}), state: t.state === "done" ? "done" : "open" };
    } else {
      t.theirs = true;
      if (c.change === "edited" && c.to) { t.title = c.to.slice(0, 200); if (t.written) t.written.title = t.title; }
      if (c.change === "rescheduled") {
        if (day) t.due = day; else delete t.due;
        if (t.written) { if (day) t.written.due = day; else delete t.written.due; }
      }
    }
  }
}

export interface Deps { env: NodeJS.ProcessEnv; now: () => number; cli: () => CliRun | null }
export class Reminders {
  private last: number;
  /** A start counts, too: nobody knows for how long this was away. */
  private woke: number;
  private looked = 0;
  constructor(private readonly d: Deps) { this.last = this.woke = d.now(); }

  /** To be called all the time, also while something else takes long: a gap means that the computer slept. */
  beat(): void { const now = this.d.now(); if (now - this.last > SLEPT) this.woke = now; this.last = now; }

  /** Hears what the user did, then writes what is new here. soon: something is about to be decided by it. */
  async sync(soon = false): Promise<void> {
    this.beat();
    const { env } = this.d, now = this.d.now(), s = look(env, now), rested = now - this.woke >= SETTLE;
    if (!s.on) return;
    const cli = this.d.cli();
    if (cli === null) { this.trouble("none"); return; }
    if (s.app?.trouble === "none") this.trouble();
    const gone = now - this.looked, stuck = s.app?.trouble !== undefined && s.app.trouble !== "none";
    const after = this.looked < this.woke || (rested && this.looked < this.woke + SETTLE);
    if (!after && gone < EVERY && (stuck || (!soon && differs(s, rested).length === 0))) return;
    // Nothing to write and nothing written: it need not even start.
    if (differs(s, rested).length === 0 && !s.todos.some((t) => t.written)) return;
    this.looked = now;
    try {
      if (!(await this.pull(cli))) return;
      this.trouble(await this.push(cli, rested));
    } catch { this.trouble("failed"); }
  }

  private trouble(why?: NonNullable<Todos["app"]>["trouble"]): void {
    if (look(this.d.env, this.d.now()).app?.trouble === why) return;
    change(this.d.env, this.d.now(), (s) => { s.app = { cursor: 0, ...s.app }; if (why) s.app.trouble = why; else delete s.app.trouble; });
  }
  private async ask(cli: CliRun, args: string[]): Promise<Reply> {
    const r = await cli(args);
    try { const got = JSON.parse(r.stdout) as Reply; if (typeof got?.ok === "boolean") return got; } catch { /* no answer */ }
    return { ok: false, error: { code: "failed" } };
  }
  private async lists(cli: CliRun): Promise<string[] | undefined> { const r = await this.ask(cli, ["lists", "--json"]); return r.ok ? (r.lists ?? []).map((l) => l.title) : undefined; }

  private async pull(cli: CliRun): Promise<boolean> {
    const { env, now } = this.d, s = look(env, now());
    const r = await this.ask(cli, ["changes", "--since", String(s.app?.cursor ?? 0), "--key-prefix", OURS, "--json"]);
    if (!r.ok) { this.trouble(r.error?.code === "not_authorized" ? (s.app?.trouble === "denied" ? "denied" : "access") : "failed"); return false; }
    const changes = r.changes ?? [], cursor = r.cursor ?? 0;
    let listGone = false;
    if (changes.some((c) => c.change === "deleted")) {
      const there = await this.lists(cli);
      if (!there) { this.trouble("failed"); return false; }
      listGone = !there.includes(s.app?.list ?? "");
    }
    if (changes.length > 0 || cursor !== s.app?.cursor) change(env, now(), (x) => { hear(x, changes, listGone, now()); x.app = { ...x.app, cursor }; });
    return true;
  }

  /** Where new ones go. The user may have given our list another name. */
  private async list(cli: CliRun): Promise<string | undefined> {
    const { env, now } = this.d, s = look(env, now()), there = await this.lists(cli);
    if (!there) return undefined;
    let name = s.app?.list ?? LIST[s.on!.locale];
    const one = s.todos.findLast((t) => t.written);
    if (!there.includes(name) && one) {
      const at = (await this.ask(cli, ["show", "--key", OURS + one.key, "--json"])).reminders?.[0]?.list;
      if (at && there.includes(at)) name = at;
    }
    if (name !== s.app?.list) change(env, now(), (x) => { x.app = { cursor: 0, ...x.app, list: name }; });
    return name;
  }

  private async push(cli: CliRun, rested: boolean): Promise<NonNullable<Todos["app"]>["trouble"]> {
    const { env, now } = this.d, ops = differs(look(env, now()), rested);
    const list = ops.some((o) => o.do === "add") ? await this.list(cli) : "";
    if (list === undefined) return "failed";
    for (const { do: what, t } of ops) {
      const key = ["--key", OURS + t.key, "--json"];
      const r = await this.ask(cli, what === "add" ? ["add", ...key, "--list", list, "--notes=" + noteOf(t), ...(t.due ? ["--due", t.due] : []), "--", t.title]
        // By itself it ends only what the user left as it was.
        : [what, ...key, ...(what === "done" && t.ended?.by !== "user" ? ["--if-untouched"] : [])]);
      const code = r.ok ? undefined : r.error?.code ?? "failed", got = r.results?.[0], kept = got?.outcome === "kept" ? got.reason : undefined;
      if (code === "not_authorized") return "access";
      if (code === "list_missing" || code === "list_not_owned" || code === "list_read_only") return "list";
      if (code && !(what === "add" ? ["looks_like_secret", "usage", "bad_date"] : ["not_found"]).includes(code)) return "failed";
      change(env, now(), (s) => {
        const x = s.todos.find((y) => y.id === t.id);
        if (!x) return;
        if (what === "rm" || (what === "undo" && code)) { delete x.written; return; }
        if (code && what === "add") { x.refused = true; return; }
        const w: NonNullable<Todo["written"]> = x.written = { title: t.title, ...(t.due ? { due: t.due } : {}), state: what === "done" ? "done" : "open" };
        // Removed there by another program: nobody tells us.
        if (kept === "trashed") { delete x.written; decide(s, x.id, "drop", now()); }
        if (kept === "user_changed") {
          x.theirs = true;
          if (what === "done" && x.state === "done" && x.ended?.by !== "user") { x.seems = x.ended; x.state = "open"; delete x.ended; w.state = "open"; }
        }
      });
      // What the user did there was not known here: it is looked at next.
      if (kept) this.looked = 0;
    }
    return undefined;
  }
}
