// The to-dos in Apple Reminders. The program is played here, with the rules of the real one (reminders-use 0.2). Everything is made up.
import { beforeEach, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { todosPage } from "../src/platforms/oncall-todos.ts";
import { refuseReminders, Reminders } from "../src/reminders.ts";
import { answered, change, decide, fill, look, offer, saidDone, turnOn, type Offer, type Todo } from "../src/todos.ts";
import { tempDir } from "./tmp.ts";

const MIN = 60_000, HOUR = 60 * MIN;
interface Item { title: string; due?: string; list: string; notes: string; done: boolean; touched: boolean; gone?: "user_deleted" | "trashed" }
let env: NodeJS.ProcessEnv, now: number, r: Reminders, calls: string[][], items: Map<string, Item>, lists: string[], changes: any[], refuse: string | undefined, installed: boolean;
/** What the user does on the phone. at: when, which this computer may hear much later. */
const user = (key: string, what: string, more: any = {}) => {
  const i = items.get(key)!;
  if (what === "completed") i.done = true; else if (what === "reopened") i.done = false; else if (what === "deleted") i.gone = "user_deleted";
  else if (what === "edited") i.title = more.to; else if (what === "rescheduled") i.due = more.to;
  i.touched = true;
  changes.push({ seq: changes.length + 1, key, change: what, at: new Date(now).toISOString(), ...more });
};
const cli = async (args: readonly string[]) => {
  const no = refuseReminders(args); if (no) throw new Error(no);
  calls.push([...args]);
  const say = (o: object) => ({ code: 0, stdout: JSON.stringify({ ok: true, ...o }), stderr: "" }), fail = (code: string) => ({ code: 1, stdout: JSON.stringify({ ok: false, error: { code } }), stderr: "" });
  if (refuse) return fail(refuse);
  const flag = (f: string) => { const n = args.findIndex((a) => a === f || a.startsWith(f + "=")); return n < 0 ? undefined : args[n]!.includes("=") ? args[n]!.slice(f.length + 1) : args[n + 1]; };
  const key = flag("--key") ?? "", i = items.get(key), why = i && (i.gone ?? (i.done ? "user_completed" : i.touched ? "user_changed" : undefined));
  switch (args[0]) {
    case "lists": return say({ lists: lists.map((title) => ({ title })) });
    case "changes": return say({ changes: changes.filter((c) => c.seq > Number(flag("--since")) && c.key.startsWith(flag("--key-prefix")!)), cursor: changes.length });
    case "show": return i ? say({ reminders: [{ list: i.list }] }) : fail("not_found");
    case "add": {
      const title = args[args.indexOf("--") + 1]!;
      if (title.includes("hunter")) return fail("looks_like_secret");
      if (i && why) return say({ results: [{ outcome: "kept", reason: why }] });
      const list = flag("--list")!; if (!lists.includes(list)) lists.push(list);
      items.set(key, { title, due: flag("--due"), list: i?.list ?? list, notes: flag("--notes")!, done: false, touched: false });
      return say({ results: [{ outcome: i ? "updated" : "created" }] });
    }
    default:
      if (!i || (i.gone && !args.includes("--if-untouched"))) return fail("not_found");
      if (args.includes("--if-untouched") && why) return say({ results: [{ outcome: "kept", reason: why }] });
      if (args[0] === "rm") i.gone = "trashed"; else i.done = args[0] === "done";
      return say({ results: [{ outcome: args[0] }] });
  }
};
const found = (n: number, more: Partial<Offer> = {}): Offer => ({ source: "mail", thread: "t" + n, from: "f" + n, ask: "a" + n, who: "Ann", where: "Venue", what: "thing " + n, kind: "do", at: now, standing: "known", sure: true, place: { id: "x", account: "me@example.com" }, ...more });
const put = (...o: Offer[]) => change(env, now, (s) => { for (const x of o) offer(s, x, now); fill(s, now); });
const all = () => look(env, now).todos, K = (n: number | string) => "shikigami:mail:t" + n;
const sync = async (soon = true) => { await r.sync(soon); };
/** As the service does it, a look every 20 seconds. */
const pass = async (ms: number) => { for (const end = now + ms; now < end;) { now += 20_000; await r.sync(); } };
const verbs = () => calls.map((c) => c[0]);

beforeEach(() => {
  const dir = tempDir("reminders-");
  env = { ...process.env, OCS_HOME: join(dir, "ocs"), SHIKIGAMI_HOME: join(dir, "shiki") };
  now = new Date(2027, 2, 10, 9).getTime(); calls = []; items = new Map(); lists = []; changes = []; refuse = undefined; installed = true;
  turnOn(env, "auto", ["work"], "en", now);
  r = new Reminders({ env, now: () => now, cli: () => (installed ? cli : null) });
});

test("what is noted goes there with its date and where it is from; what is only shown does not", async () => {
  put(found(1, { due: "2027-03-20" }), found(2, { standing: "stranger" }), found(3, { what: "--list of guests" }));
  await sync();
  expect([...items.keys()]).toEqual([K(1), K(3)]);
  expect(items.get(K(1))).toMatchObject({ title: "thing 1", due: "2027-03-20", list: "Shikigami to-dos", notes: "Ann · 2027-03-10 · me@example.com" });
  expect(items.get(K(3))!.title).toBe("--list of guests");
  // Nothing new: it is not started again and again.
  calls = []; await pass(4 * MIN);
  expect(verbs()).toEqual([]);
  await pass(60 * MIN);
  expect(verbs().length).toBeLessThan(9);
});

test("nothing starts before the user said yes, or while there is nothing to write", async () => {
  await sync(); expect(calls).toEqual([]);
  r = new Reminders({ env: { ...env, OCS_HOME: env.OCS_HOME + "2" }, now: () => now, cli: () => cli });
  await sync(); expect(calls).toEqual([]);
});

test("ticked off on the phone counts from then on, however late it is heard", async () => {
  put(found(1)); await sync();
  const at = now + 5 * MIN; now += 2 * HOUR;
  user(K(1), "completed", { completedAt: new Date(at).toISOString() });
  await sync();
  expect(all()[0]).toMatchObject({ state: "done", ended: { by: "user", at } });
  // Opened again there, and ticked off again here.
  user(K(1), "reopened"); await pass(11 * MIN);
  expect(all()[0]!.state).toBe("open");
  change(env, now, (s) => decide(s, all()[0]!.id, "done", now)); await sync();
  expect(items.get(K(1))!.done).toBe(true);
  // Not done after all, says the user here.
  change(env, now, (s) => decide(s, all()[0]!.id, "undone", now)); await sync();
  expect(items.get(K(1))!.done).toBe(false);
});

test("a mail that came after the tick, heard of first, becomes a matter of its own", async () => {
  put(found(1)); await sync();
  const at = now + 5 * MIN; now += HOUR;
  put(found(1, { ask: "later", what: "one more thing" }));
  user(K(1), "completed", { completedAt: new Date(at).toISOString() });
  await sync();
  expect(all().map((t) => [t.key, t.state, t.asks])).toEqual([["mail:t1", "done", ["a1", "later"]], ["mail:t1:2", "open", ["later"]]]);
  expect(items.get(K("1:2"))!.title).toBe("one more thing");
});

test("what the user changed there is theirs: not written over, not ended by itself", async () => {
  put(found(1, { kind: "reply" }), found(2)); await sync();
  user(K(1), "edited", { to: "my words" }); user(K(1), "rescheduled", { to: "2027-04-01" });
  await pass(11 * MIN);
  expect(all()[0]).toMatchObject({ title: "my words", due: "2027-04-01", theirs: true });
  put(found(1, { ask: "b", what: "other words", due: "2027-03-15", kind: "reply" }));
  now += MIN; change(env, now, (s) => answered(s, "mail", new Map([["b", now]])));
  await pass(11 * MIN);
  expect(items.get(K(1))).toMatchObject({ title: "my words", due: "2027-04-01", done: false });
  expect(all()[0]).toMatchObject({ state: "open", seems: { by: "reply" } });
  // Changed there, and not heard yet: reminders-use says so.
  items.get(K(2))!.touched = true;
  change(env, now, (s) => saidDone(s, s.todos[1]!, now, "all settled")); await sync();
  expect(items.get(K(2))!.done).toBe(false);
  expect(all()[1]).toMatchObject({ state: "open", theirs: true, seems: { by: "said" } });
});

test("removed there is removed here; removed here goes there", async () => {
  put(found(1), found(2)); await sync();
  user(K(1), "deleted"); change(env, now, (s) => decide(s, s.todos[1]!.id, "drop", now));
  await sync();
  expect(all().map((t) => t.state)).toEqual(["dropped", "dropped"]);
  expect(items.get(K(2))!.gone).toBe("trashed");
  calls = []; await pass(HOUR);
  expect(verbs()).not.toContain("add"); expect(verbs()).not.toContain("rm");
});

test("the whole list removed: the to-dos stay here, and no new list is made", async () => {
  put(found(1), found(2)); await sync();
  lists = []; user(K(1), "deleted"); user(K(2), "deleted");
  await sync();
  expect(all().map((t) => t.state)).toEqual(["open", "open"]);
});

test("our list under another name is still ours", async () => {
  put(found(1)); await sync();
  lists = ["Mails"]; items.get(K(1))!.list = "Mails";
  now += MIN; put(found(2)); await sync();
  expect(items.get(K(2))!.list).toBe("Mails");
  expect(lists).toEqual(["Mails"]);
});

test("after sleep new ones are written at once, changes by itself only when iCloud had its time", async () => {
  put(found(1)); await sync(); await pass(6 * MIN);
  now += 3 * HOUR;
  put(found(1, { ask: "b", what: "new words" }), found(2));
  await sync();
  expect(items.has(K(2))).toBe(true);
  expect(items.get(K(1))!.title).toBe("thing 1");
  // The tick arrives meanwhile: it wins.
  user(K(1), "completed", { completedAt: new Date(now).toISOString() });
  await pass(6 * MIN);
  expect(items.get(K(1))).toMatchObject({ title: "thing 1", done: true });
  expect(all()[0]!.state).toBe("done");
});

test("without the program, without access, and a list of the user's with our name: said, and the to-dos stay", async () => {
  installed = false; put(found(1)); await sync();
  expect(look(env, now).app?.trouble).toBe("none");
  installed = true;
  for (const [code, trouble] of [["not_authorized", "access"], ["system_error", "failed"]] as const) {
    refuse = code; now += 11 * MIN; await sync();
    expect(look(env, now).app?.trouble).toBe(trouble);
    calls = []; await pass(5 * MIN);
    expect(calls.length).toBeLessThan(3); // it does not knock all the time
  }
  refuse = undefined; await pass(11 * MIN);
  expect(look(env, now).app?.trouble).toBeUndefined();
  expect(items.has(K(1))).toBe(true);
});

test("one that it refuses is not tried again, and the others go through", async () => {
  put(found(1, { what: "hunter-two-22" }), found(2)); await sync();
  expect([...items.keys()]).toEqual([K(2)]);
  calls = []; await pass(HOUR);
  expect(verbs()).not.toContain("add");
});

test("turned off: nothing new goes there, what the user ticks off is still heard", async () => {
  put(found(1)); await sync();
  put(found(2)); change(env, now, (s) => { s.on!.level = "off"; });
  user(K(1), "completed"); await pass(11 * MIN);
  expect(items.has(K(2))).toBe(false);
  expect(all()[0]!.state).toBe("done");
});

test("the user's press has macOS ask for access, and a no is said as such", async () => {
  put(found(1)); refuse = "not_authorized"; await sync();
  const bin = join(env.OCS_HOME!, "reminders-use"), p = todosPage({ ...env, OCS_REMINDERS_CLI: bin }, () => null, () => now);
  const press = async (access: string, ok: () => boolean) => {
    writeFileSync(bin, "#!/bin/sh\n[ \"$1\" = authorize ] && echo '" + JSON.stringify({ ok: access === "granted", status: { access } }) + "'\n", { mode: 0o755 });
    expect(await p.act("td-allow", "", "", "en")).toBeUndefined();
    for (let i = 0; i < 100 && !ok(); i++) await Bun.sleep(50);
  };
  const trouble = () => look(env, now).app?.trouble;
  await press("denied", () => trouble() === "denied");
  expect(trouble()).toBe("denied");
  now += 11 * MIN; await sync();
  expect(trouble()).toBe("denied");
  await press("granted", () => trouble() === undefined);
  refuse = undefined; await sync();
  expect(items.has(K(1))).toBe(true);
});

test("it can neither open nor remove a list, nor ask for access", () => {
  for (const a of [["lists", "open", "Home"], ["lists", "rm", "Home"], ["authorize"], ["trash"], ["claim", "x"]]) expect(refuseReminders(a)).toContain("does not run");
  expect(refuseReminders(["lists", "--json"])).toBeNull();
});
