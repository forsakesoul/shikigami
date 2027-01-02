// To-dos beside on-call (todos.ts): the service looks for them in new mails, and the app shows them and passes on what the user says.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { Meetings, meetingsPath } from "../meetings.ts";
import { sorter } from "../confined.ts";
import { Reminders, refuseReminders, remindersCliPath } from "../reminders.ts";
import { active, change, decide, look, ready, setLevel, shown, turnOn, type Level, type Todo, type Verb } from "../todos.ts";
import { persons } from "./lark/people.ts";
import type { Desk } from "./lark/oncall.ts";
import type { TodosPage } from "./lark/oncall-app.ts";
import { accounts, mailCliPath, refuseMail } from "./mail/chat.ts";
import { reopen } from "./mail/round.ts";
import { todoRound, type Deps } from "./mail/todos.ts";
import { cliRunner } from "./run.ts";

const remindersUse = (env: NodeJS.ProcessEnv) => { const bin = remindersCliPath(env); return bin === null ? null : cliRunner(bin, env, 60_000, refuseReminders); };
const mailUse = (env: NodeJS.ProcessEnv) => { const bin = mailCliPath(env); return bin === null ? null : cliRunner(bin, env, 90_000, refuseMail); };

/** Runs beside the Lark receiver, which holds the service lock. */
export async function followTodos(main: Desk, d: Deps = {
  env: process.env, now: Date.now, mail: () => mailUse(process.env), ask: sorter("mail"), written: new Map(),
  people: () => new Set(persons(main.db).flatMap((p) => p.accounts.flatMap((a) => (a.key.startsWith("mail:") ? [a.key.slice(5)] : [])))),
}): Promise<void> {
  const over = new AbortController();
  // A question may take minutes: turned off meanwhile, it ends.
  void (async () => { while (!main.stopping) await Bun.sleep(1_000); over.abort(); })();
  const reminders = new Reminders({ env: d.env, now: d.now, cli: () => remindersUse(d.env) }), beat = setInterval(() => reminders.beat(), 20_000);
  while (!main.stopping) {
    // First what the user did on the phone, then the mails.
    try { await reminders.sync(ready(look(d.env, d.now()), d.now())); } catch { /* the next look */ }
    try { await todoRound(d, over.signal); } catch { /* the next look */ }
    await Bun.sleep(20_000);
  }
  clearInterval(beat);
}

/** Has macOS ask for access. Only the user's press gets here. The answer may take minutes, so the app does not wait for it. */
async function allow(env: NodeJS.ProcessEnv, bin = remindersCliPath(env)): Promise<void> {
  if (bin === null) return;
  const r = await cliRunner(bin, env, 5 * 60_000)(["authorize", "--json"]);
  let access: unknown;
  try { access = (JSON.parse(r.stdout) as { status?: { access?: string } }).status?.access; } catch { return; }
  change(env, Date.now(), (s) => { if (!s.app) return; if (access === "granted") delete s.app.trouble; else if (access !== "not_asked") s.app.trouble = "denied"; });
}

const LEVELS: readonly Level[] = ["auto", "list", "off"], VERBS: Record<string, Verb> = { "td-keep": "keep", "td-done": "done", "td-undone": "undone", "td-drop": "drop" };
const iso = (at: number) => new Date(at).toISOString();
// Project selected tasks into the desktop view only. The shared todo store
// also feeds Reminders, so even a completed import must never be saved there.
function localTasks(env: NodeJS.ProcessEnv): Todo[] {
  const path = meetingsPath(env);
  if (!existsSync(path)) return [];
  const db = new Database(path, { readonly: true });
  try {
    const rows = db.query(`select i.id, i.text, i.who, i.due, m.id as meeting, m.at, m.title, k.v
      from marks k join item i on i.id=substr(k.k,6) join meeting m on m.id=i.meeting
      where k.k glob 'todo:*' and m.id glob 'minutes:*' and i.kind='task'`).all() as
      { id: string; text: string; who: string; due: string; meeting: string; at: number; title: string; v: string }[];
    return rows.map(r => ({
      id: "minutes:" + r.id, key: r.id, source: "recording", thread: r.meeting, from: "", asks: [],
      title: r.text, who: r.who, where: r.title, at: r.at, made: r.at, kind: "do", standing: "known",
      place: { id: r.meeting, account: "lark" }, ...(r.due ? { due: r.due } : {}),
      ...(r.v === "on" ? { state: "open" as const } : { state: "done" as const, ended: { by: "user" as const, at: Number(r.v) } }),
    }));
  } finally { db.close(); }
}

function changeLocal(env: NodeJS.ProcessEnv, id: string, verb: Verb, now: number) {
  const path = meetingsPath(env);
  if (!existsSync(path)) return false;
  const store = new Meetings(path);
  try {
    return store.db.transaction(() => {
      const key = "todo:" + id.slice("minutes:".length), old = store.get(key);
      if (!old || verb === "keep") return false;
      if (verb === "undone" ? old === "on" : old !== "on") return false;
      store.set(key, verb === "drop" ? undefined : verb === "done" ? String(now) : "on");
      return true;
    }).immediate();
  } finally { store.close(); }
}
/** The app's part of it. Whether the app may press the buttons was checked before. */
export function todosPage(env: NodeJS.ProcessEnv = process.env, mail: Deps["mail"] = () => mailUse(env), now: () => number = Date.now): TodosPage {
  /** The message the user looks at. It is in this program's memory only. */
  let open: { id: string; text: string } | undefined;
  return {
    view() {
      try {
        const s = look(env, now());
        return {
          level: active(s) ? s.on!.level : "off", asked: s.on !== undefined, stuck: s.failed !== undefined && s.failed.n > 1, ...(s.looked ? { looked: iso(s.looked) } : {}),
          // Where they show besides here. Empty: not known yet, as nothing was to be written.
          reminders: s.app?.trouble === "none" && process.platform !== "darwin" ? "" : s.app?.trouble ?? (s.app?.list ? "ok" : ""), list: s.app?.list ?? "",
          items: shown({ ...s, todos: [...s.todos, ...localTasks(env)] }, now()).map((t) => ({
            id: t.id, title: t.title, who: t.who, where: t.where, source: t.source, due: t.due ?? "", at: iso(t.at), done: t.state === "done", held: t.held ?? "", wants: t.wants ?? [], canOpen: t.place !== undefined && t.source !== "recording", ...(t.source === "recording" && t.place ? { recording: t.place.id } : {}), seems: t.seems !== undefined,
            ...(t.ended ? { ended: { by: t.ended.by, at: iso(t.ended.at), why: t.ended.why ?? "" } } : {}),
          })),
          ...(open ? { open } : {}),
        };
      } catch (e) { console.error(e instanceof Error ? e.message : e); return undefined; }
    },
    async act(verb, id, words, locale) {
      if (verb === "td-allow") { void allow(env).catch(() => {}); return undefined; }
      if (verb === "td-shut") { open = undefined; return undefined; }
      const said = VERBS[verb];
      if (said && /^minutes:[a-f0-9]{16}$/.test(id)) return changeLocal(env, id, said, now()) ? undefined : "gone";
      if (said) return change(env, now(), (s) => decide(s, id, said, now())) ? undefined : "gone";
      if (verb === "td-open") {
        const t = look(env, now()).todos.find((x) => x.id === id), cli = mail();
        if (!t?.place || t.source === "recording") return "gone";
        const got = cli === null ? "failed" : await reopen(cli, { ...t.place, at: t.at });
        if (typeof got === "string") return got;
        open = { id, text: got.text };
        return undefined;
      }
      const level = LEVELS.find((l) => l === words);
      if (verb !== "td-level" || !level) return "gone";
      const run = level === "off" ? null : mail(), all = run === null ? null : await accounts(run), boxes = all?.ok ? all.value : [], on = look(env, now()).on;
      if (level === "off") { setLevel(env, level, now()); return undefined; }
      if (boxes.length === 0) return all?.ok ? "gone" : "failed";
      // Going through the mail once was another yes. Asked the first time, and again once there is a mailbox that the yes was not about.
      if (on && boxes.every((b) => on.boxes.includes(b.id))) { setLevel(env, level, now()); return undefined; }
      return { name: "", detail: boxes.map((b) => b.email || b.id).join("\n"), do: async () => { turnOn(env, level, boxes.map((b) => b.id), locale, now()); return undefined; } };
    },
  };
}
