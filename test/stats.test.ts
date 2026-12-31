// What the privacy page promises about the anonymous count, one test for each promise.
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CHATS, checked } from "../stats/fields.ts";
import { privacyEn, privacyEs, privacyJa, privacyKo, privacyZh } from "../site/privacy.ts";
import { note } from "../src/ai-use.ts";
import { choose } from "../src/ai.ts";
import { CHAT_APPS, LOCALES } from "../src/i18n.ts";
import { lately, type Kind } from "../src/lately.ts";
import { ADDRESS, agree, allowed, ASKED, askHere, banned, cmdStats, counts, due, explain, explained, EXPLAINS, inPerson, inSession, keepCounted, letter, NEW as ADDED, ownBan, readState, refuse, sendDaily, SINCE, statePath, view, words } from "../src/stats.ts";
import { chooseAuto, noteFound, type Env } from "../src/update-state.ts";
import { SESSION_KEYS } from "../src/wake-cli.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

const T0 = Date.parse("2027-01-05T10:00:00Z"), HOUR = 3_600_000, DAY = 24 * HOUR, execPath = "/opt/shikigami", current = "0.85.0";
let env: Env, admin: string, sent: { url: string; init: RequestInit }[], answer: () => Promise<{ ok: boolean }>;
beforeEach(() => {
  const dir = tempDir("shikigami-stats-");
  env = { HOME: dir, SHIKIGAMI_LANG: "en", SHIKIGAMI_APP_DIR: join(dir, "apps") }; admin = join(dir, "etc", "no-stats"); sent = []; answer = async () => ({ ok: true });
});
const at = { get deps() { return { execPath, admin, current, send: async (url: string, init: RequestInit) => { sent.push({ url, init }); return answer(); } }; } };
const send = (now: number) => sendDaily(env, now, at.deps);
const seen = (more = {}) => { const said: string[] = []; explain(["status"], env, { person: true, app: false, execPath, admin, say: (s) => said.push(s), ...more }); return said; };
const run = (...args: string[]) => { const out: string[] = []; const code = cmdStats(args, env, { now: T0, execPath, admin, person: false, out: (s) => out.push(s) }); return { code, out: out.join("\n") }; };
const haveApp = () => mkdirSync(join(env.SHIKIGAMI_APP_DIR!, "Shikigami.app"), { recursive: true });
const make = (path: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, ""); };
const body = (i = 0) => String(sent[i]!.init.body);

test("nothing goes out before the user said yes", async () => {
  expect(await send(T0 + 30 * DAY)).toBe(false);
  expect(sent).toEqual([]);
  expect(existsSync(statePath(env))).toBe(false);
  expect(view(env, T0, admin).state).toBe("ask");
});

test("the first one goes out a day after the yes, not sooner, and having seen it is no yes", async () => {
  expect(seen().join()).toContain("shikigami stats off");
  expect([await send(T0 + 9 * DAY), readState(env)]).toEqual([false, undefined]);
  agree(env, T0);
  expect([await send(T0), await send(T0 + DAY - 1), sent.length]).toEqual([false, false, 0]);
  expect(view(env, T0 + HOUR, admin)).toMatchObject({ state: "waits", at: T0 + DAY });
  expect(await send(T0 + DAY)).toBe(true);
  expect(sent[0]!.url).toBe(ADDRESS);
});

test("once a day, whoever asks, also at the same moment and after a failure", async () => {
  agree(env, T0);
  answer = async () => { throw Error("offline"); };
  expect(await send(T0 + DAY)).toBe(false);
  answer = async () => ({ ok: true });
  expect(await send(T0 + DAY + HOUR)).toBe(false); // not made up for
  await Promise.all([1, 2, 3].map(() => send(T0 + 2 * DAY)));
  await send(T0 + 2 * DAY + 13 * HOUR);
  expect(sent.length).toBe(2);
  expect(await send(T0 + 2 * DAY + 14 * HOUR)).toBe(true); // the next day in UTC
});

test("what is sent is letter for letter what 'stats show' prints, and nothing besides", async () => {
  agree(env, T0);
  const { next } = view(env, T0, admin), shown = run("show").out;
  await send(T0 + DAY);
  // The version is this build's in one and given in the other.
  const same = (s: string) => s.replace(/"shikigami": "[^"]*"/, "");
  expect(same(body())).toBe(same(next!));
  expect(same(shown)).toEndWith(same(body()));
  expect(checked(JSON.parse(body()), T0 + DAY)).not.toBeNull(); // the server takes it
  expect(Object.keys(JSON.parse(body())).sort()).toEqual(["ai", "app", "chats", "chip", "drafted", "faults", "first_this_month", "first_this_week", "installed", "language", "oncall", "sent", "shikigami", "step", "system", "v"].sort());
  expect(sent[0]!.init).toMatchObject({ method: "POST", headers: { "content-type": "application/json", "user-agent": "shikigami" }, redirect: "error" });
  expect(Object.keys(sent[0]!.init.headers!).length).toBe(2);
  expect(body()).not.toContain(env.HOME!);
});

test("one field more, or a value that is not on the list, and nothing goes out", async () => {
  agree(env, T0);
  expect(checked({ ...JSON.parse(view(env, T0, admin).next!), host: "x" }, T0)).toBeNull();
  expect(await sendDaily(env, T0 + DAY, { ...at.deps, current: "0.85.0-mine" })).toBe(false);
  expect(sent).toEqual([]);
});

test("first this week and this month, and which chat apps, but not whose", async () => {
  const desk = (a: string, rows: Record<string, unknown>) => { const f = join(env.HOME!, ".shikigami", "oncall", a, "desk.sqlite"); mkdirSync(dirname(f), { recursive: true }); const db = new Database(f); db.exec("create table local(k text primary key, v text)"); for (const [k, v] of Object.entries(rows)) db.query("insert into local values(?,?)").run(k, JSON.stringify(v)); db.close(); };
  desk("", { plan: { self: "ou_secret", targets: { oc_secret: {} } }, locale: "ja", heartbeat: Date.now() });
  desk("slack", { plan: { team: "Secret Inc" } });
  desk("wechat", { locale: "zh" }); // looked at, not connected
  agree(env, T0);
  for (const d of [1, 2, 7, 28]) await send(T0 + d * DAY); // Wed 6, Thu 7, Tue 12 January, Tue 2 February
  const said = [0, 1, 2, 3].map((i) => JSON.parse(body(i)));
  expect(said.map((r) => [r.first_this_week, r.first_this_month])).toEqual([[true, true], [false, false], [true, false], [true, true]]);
  expect(said[0]).toMatchObject({ chats: ["lark", "slack"], language: "ja", oncall: true, step: "oncall" });
  expect(body()).not.toMatch(/secret/i);
});

test("no is no: at once, for good, without a word to anybody, and only that is kept", async () => {
  agree(env, T0); await send(T0 + DAY);
  refuse(env);
  expect(readFileSync(statePath(env), "utf8")).toBe('{"on":false}\n');
  expect(await send(T0 + 9 * DAY)).toBe(false);
  expect(sent.length).toBe(1); // not even that it was turned off
  expect(seen()).toEqual([]); // and it is not asked again
  expect(readState(env)).toEqual({ on: false });
  expect(run("show").out).toContain("Nothing will be sent");
});

test("turned off while one is on its way: it stays off", async () => {
  agree(env, T0);
  answer = async () => { refuse(env); return { ok: true }; };
  await send(T0 + DAY);
  expect(readState(env)).toEqual({ on: false });
});

test("what cannot be read or understood is off, and stays so", async () => {
  for (const text of ["", "{", "null", "[]", '{"on":"yes"}', '{"on":true}', '{"on":true,"asked":1,"seen":"x"}', '{"on":true,"asked":1,"seen":5,"day":7}']) {
    make(statePath(env)); writeFileSync(statePath(env), text);
    expect([text, readState(env), await send(T0 + 9 * DAY), seen().length]).toEqual([text, { on: false }, false, 0]);
  }
  if (process.platform !== "win32" && process.getuid?.() !== 0) { agree(env, T0); chmodSync(statePath(env), 0); expect(readState(env)).toEqual({ on: false }); }
  expect(sent).toEqual([]);
});

test("a file or a variable blocks it, and neither yes nor a new installation opens it", async () => {
  agree(env, T0);
  for (const [by, path] of [["file", ownBan(env)], ["admin", admin]] as const) {
    make(path);
    expect(view(env, T0, admin)).toMatchObject({ state: "banned", by });
    expect(await send(T0 + 9 * DAY)).toBe(false);
    rmSync(join(env.HOME!, ".shikigami"), { recursive: true, force: true }); // all data deleted, installed anew
    expect([seen(), JSON.parse(run("on", "--json").out).state, readState(env)]).toEqual([[], "banned", undefined]);
    rmSync(path); agree(env, T0);
  }
  for (const name of ["DO_NOT_TRACK", "SHIKIGAMI_NO_STATS"]) {
    expect(banned({ ...env, [name]: "0" }, admin)).toBeUndefined();
    expect(await sendDaily({ ...env, [name]: "1" }, T0 + 9 * DAY, at.deps)).toBe(false);
  }
  expect(sent).toEqual([]);
});

test("a variable in the terminal also ends it for the app and the services, which do not see it", async () => {
  agree(env, T0);
  explain(["status"], { ...env, DO_NOT_TRACK: "1" }, { person: false, execPath, admin });
  expect(view(env, T0, admin)).toMatchObject({ state: "banned", by: "environment" });
  expect(await send(T0 + 9 * DAY)).toBe(false);
  expect(cmdStats(["on"], env, { now: T0, execPath, admin, person: true, out: () => {} })).toBe(0); // the user's own word, without the variable
  expect(view(env, T0, admin).state).toBe("waits");
});

test("tests, CI and a run from source are not counted", async () => {
  agree(env, T0);
  for (const e of [{ CI: "true" }, { SHIKIGAMI_HOME: join(env.HOME!, ".shikigami") }]) expect([counts({ ...env, ...e }, execPath), due({ ...env, ...e }, T0 + 9 * DAY, execPath, admin)]).toEqual([false, false]);
  expect(counts(env, "/usr/local/bin/bun")).toBe(false);
  expect(counts(env, execPath)).toBe(true);
  keepCounted(env); // these tests run from source
});

test("only a person's own terminal is told of the choice; not a session, a pipe, --json, or where the app tells it", () => {
  expect(inPerson({ TERM: "xterm", TERM_SESSION_ID: "x" }, true)).toBe(true);
  for (const e of [{ CLAUDECODE: "1" }, { CODEX_THREAD_ID: "x" }, { PI_SESSION_ID: "x" }, { TERM: "dumb" }]) expect(inPerson(e, true)).toBe(false);
  expect(inPerson({ TERM: "xterm" }, false)).toBe(false);
  expect([seen({ person: false }), seen({ app: true })]).toEqual([[], []]);
  const said: string[] = [];
  explain(["status", "--json"], env, { person: true, app: false, execPath, admin, say: (s) => said.push(s) });
  expect([said, readState(env)]).toEqual([[], undefined]);
  expect([seen().length, seen().length]).toEqual([1, 0]); // once
});

test("the app: seen without an answer is no yes, 'ok' starts the day, 'off' ends it", async () => {
  haveApp();
  expect(JSON.parse(run("--json").out)).toMatchObject({ state: "ask", counted: true });
  expect(readState(env)).toBeUndefined();
  expect(JSON.parse(run("ok", "--json").out)).toMatchObject({ state: "waits", at: T0 + DAY });
  expect(JSON.parse(run("off", "--json").out)).toEqual({ state: "off", counted: true });
  expect(run("what").code).toBe(2);
});

test("a session cannot say yes: not for a user who has not read it, not after a no, and not with --json", () => {
  const session = (...args: string[]) => cmdStats(args, { ...env, CLAUDECODE: "1" }, { now: T0, execPath, admin, person: false, out: () => {} });
  const tries = () => [session("on"), session("ok"), session("on", "--json"), session("ok", "--json")];
  expect([tries(), readState(env)]).toEqual([[1, 1, 1, 1], undefined]);
  refuse(env);
  expect([tries(), readState(env)]).toEqual([[1, 1, 1, 1], { on: false }]);
  expect([run("on").code, readState(env)]).toEqual([1, { on: false }]); // a script
  agree(env, T0);
  expect([tries(), session("off")]).toEqual([[0, 0, 0, 0], 0]); // it is on already; and off is for everybody
  expect(readState(env)).toEqual({ on: false });
  expect(SESSION_KEYS.filter((k) => !inSession({ [k]: "x" }))).toEqual([]);
  expect(inSession({ CODEX_HOME: "/x", CLAUDE_CODE_USE_BEDROCK: "1", TERM_SESSION_ID: "x", XDG_SESSION_ID: "1" })).toBe(false);
  rmSync(statePath(env));
});

/** The installer's question, with what is typed. */
const asked = async (typed: string | undefined, more = {}) => { let said = "", reads = 0; await askHere(env, { person: true, app: false, now: T0, execPath, admin, say: (s) => { said += s; }, read: async () => { reads++; return typed; }, ...more }); return { said, reads }; };
test("the installer asks: only a yes is one, Return is no for good, and no answer sends nothing", async () => {
  for (const [typed, state] of [["y", "waits"], [" YES ", "waits"], ["是", "waits"], ["", "off"], ["n", "off"], ["what", "off"], [undefined, "ask"]] as const) {
    rmSync(join(env.HOME!, ".shikigami"), { recursive: true, force: true });
    const { said } = await asked(typed);
    for (const x of [words.en.title, words.en.free, ...words.en.items, ...words.en.never]) expect(said).toContain(x);
    expect(view(env, T0, admin).state).toBe(state);
    expect((await asked("y")).reads).toBe(0); // once, whatever came of it
    expect(seen()).toEqual([]);
  }
  expect(await send(T0 + 9 * DAY)).toBe(false);
});

test("the installer does not ask a session, a script, where the app asks, or where it is blocked", async () => {
  for (const more of [{ person: false }, { app: true }, { execPath: "/usr/bin/bun" }]) expect(await asked("y", more)).toEqual({ said: "", reads: 0 });
  make(admin);
  expect((await asked("y")).reads).toBe(0);
  rmSync(admin); refuse(env);
  expect((await asked("y")).reads).toBe(0); // no is no, also after an update
  expect(readState(env)).toEqual({ on: false });
});

test("the installer asks who takes part for what is new alone; no ends all of it, no answer changes nothing", async () => {
  early();
  const { said } = await asked(undefined);
  for (const x of [words.en.again.title, words.en.again.free, ...words.en.items.slice(-ADDED)]) expect(said).toContain(x);
  expect(said).not.toContain(words.en.items[0]!);
  expect(readState(env)).toMatchObject({ on: true, asked: 1 });
  rmSync(join(env.HOME!, ".shikigami", "stats-asked-terminal"));
  await asked("");
  expect(readState(env)).toEqual({ on: false });
});

test("the app's window: once until it is closed, not after an answer, and a session cannot close it", () => {
  const app = (what: string, more: Env = {}) => { const out: string[] = []; cmdStats([what, "--json"], { ...env, [EXPLAINS]: "2", ...more }, { now: T0, execPath, admin, person: false, out: (s) => out.push(s) }); return JSON.parse(out[0]!); };
  expect([app("show").pop, app("show").pop, app("shown", { CLAUDECODE: "1" }).pop]).toEqual([true, true, true]);
  expect(app("shown")).toMatchObject({ state: "ask" });
  expect([app("show").pop, readState(env)]).toEqual([undefined, undefined]);
  expect(run("shown").code).toBe(2); // not a word for people
  rmSync(join(env.HOME!, ".shikigami", "stats-asked-app"));
  early();
  expect(app("show")).toMatchObject({ again: true, pop: true });
  expect(app("off").pop).toBeUndefined();
});

test("the app says the same as the terminal, in every language", () => {
  const go = readFileSync(join(import.meta.dir, "..", "app", "words", "stats.go"), "utf8");
  for (const l of LOCALES) { const w = words[l], { note: _, ...again } = w.again; for (const x of [w.title, w.why, ...w.items, ...w.never, w.rules, w.free, ...Object.values(again)]) expect(go).toContain(JSON.stringify(x)); }
  expect(go).toContain("const NewItems = " + ADDED);
});

test("a person who says yes gets to read it", () => {
  const out: string[] = [];
  expect(cmdStats(["on"], env, { now: T0, execPath, admin, person: true, out: (s) => out.push(s) })).toBe(0);
  expect(out.join()).toContain(explained(words.en, false));
  expect(view(env, T0, admin).state).toBe("waits");
});

test("the privacy page says in every language how to see it, turn it off and block it", () => {
  for (const p of [privacyZh, privacyEn, privacyJa, privacyEs, privacyKo]) {
    const all = p.parts[0]![1].join("\n");
    for (const s of ["shikigami stats show", "shikigami stats off", "DO_NOT_TRACK", "SHIKIGAMI_NO_STATS", "~/.config/shikigami/no-stats", "/etc/shikigami/no-stats", "%ProgramData%\\Shikigami\\no-stats", "24", "30"]) expect(all).toContain(s);
    expect(p.parts.length).toBe(privacyZh.parts.length);
    expect(p.parts.map((x) => x[1].length)).toEqual(privacyZh.parts.map((x) => x[1].length));
  }
});

test("a field that is added later waits until its own explanation was seen", () => {
  const r = JSON.parse(view(env, T0, admin).next!);
  expect(allowed({ ...r, colour: "red" }, ASKED, { ...SINCE, colour: ASKED + 1 })).toEqual(r);
  expect(allowed({ ...r, colour: "red" }, ASKED + 1, { ...SINCE, colour: ASKED + 1 })).toEqual({ ...r, colour: "red" });
  expect(allowed({ ...r, colour: "red" }, 9)).toEqual(r); // nobody gave it a number
  expect(Object.keys(SINCE).sort()).toEqual(Object.keys(r).sort());
  expect(Math.max(...Object.values(SINCE))).toBe(ASKED);
});

test("every chat app is known to the server, and the explanation is there in every language", () => {
  expect(CHAT_APPS.filter((a) => !(CHATS as readonly string[]).includes(a))).toEqual([]);
  for (const l of LOCALES) { expect(words[l].rules).toContain("24"); expect(words[l].again.rules).toContain("24"); expect(words[l].how).toContain("shikigami stats off"); }
  expect(letter({ v: 1 })).toBe('{\n  "v": 1\n}');
});

/** Agreed to the first explanation with the button of the app, long ago or not; without the app only a terminal had shown it. */
const early = (seenAt = T0 - 9 * DAY, app = true) => { if (app) haveApp(); mkdirSync(dirname(statePath(env)), { recursive: true }); writeFileSync(statePath(env), JSON.stringify({ on: true, asked: 1, seen: seenAt })); };
const NEW = ["ai", "drafted", "faults", "sent", "step"], has = (text: string) => { const r = JSON.parse(text); return [r.v, ...NEW.filter((k) => k in r)]; };

test("who agreed before goes on as before, is told of what is new once, and reports it a day after the yes", async () => {
  early();
  expect(await send(T0)).toBe(true);
  expect(has(body())).toEqual([1]);
  expect(checked(JSON.parse(body()), T0)).not.toBeNull();
  expect(view(env, T0, admin)).toMatchObject({ state: "ask", again: true });
  expect([has(view(env, T0, admin).next!), has(view(env, T0, admin).like!)]).toEqual([[1], [2, ...NEW]]);
  const said = seen().join();
  expect(said).toContain(explained(words.en, true));
  expect(seen()).toEqual([]); // once
  expect(readState(env)).toMatchObject({ asked: 1 }); // told is not asked
  agree(env, T0);
  expect(view(env, T0 + HOUR, admin).state).toBe("on");
  expect(await send(T0 + 15 * HOUR)).toBe(true); // the next day in UTC, not a day after the explanation
  expect(await send(T0 + 38 * HOUR)).toBe(true);
  expect([1, 2].map((i) => has(body(i)))).toEqual([[1], [2, ...NEW]]);
});

test("whose first day is not over waits for one more", async () => {
  early(T0 - HOUR);
  agree(env, T0);
  expect([await send(T0 + DAY - 1), await send(T0 + DAY)]).toEqual([false, true]);
  expect(has(body())).toEqual([2, ...NEW]);
});

test("without the app nobody had said yes to the first one: it stops, and asks as if for the first time", async () => {
  const told = () => early(T0 - 9 * DAY, false);
  told();
  expect(readState(env)).toBeUndefined();
  const v = view(env, T0, admin);
  expect([v.state, v.again]).toEqual(["ask", undefined]);
  expect(await send(T0)).toBe(false);
  expect([sent.length, existsSync(statePath(env))]).toEqual([0, false]);
  haveApp(); // an app that comes later finds no yes
  expect(view(env, T0, admin).again).toBeUndefined();
  rmSync(env.SHIKIGAMI_APP_DIR!, { recursive: true });
  told();
  expect(seen().join()).toContain(explained(words.en, false));
  for (const [typed, on] of [[undefined, undefined], ["", false], ["y", true]] as const) {
    rmSync(join(env.HOME!, ".shikigami"), { recursive: true }); told();
    const { said } = await asked(typed);
    expect(said).toContain(words.en.title);
    expect(said).not.toContain(words.en.again.title);
    expect(readState(env)?.on).toBe(on);
  }
  expect([await send(T0 + DAY - 1), await send(T0 + DAY)]).toEqual([false, true]);
  expect(has(body())).toEqual([2, ...NEW]);
});

test("no to what is new is no to all of it", async () => {
  early();
  expect(JSON.parse(run("off", "--json").out).state).toBe("off");
  expect(await send(T0 + 9 * DAY)).toBe(false);
});

test("an app that still shows the first explanation gets a yes to that one only", () => {
  haveApp();
  const app = (what: string, explains?: string) => { const out: string[] = []; cmdStats([what, "--json"], { ...env, ...(explains ? { [EXPLAINS]: explains } : {}) }, { now: T0, execPath, admin, person: false, out: (s) => out.push(s) }); return JSON.parse(out[0]!); };
  expect(has(app("show").next)).toEqual([1]);
  expect(app("ok").state).toBe("waits");
  expect(readState(env)).toMatchObject({ asked: 1 });
  expect(app("show")).not.toHaveProperty("again");
  expect(app("show", "2")).toMatchObject({ state: "ask", again: true });
  app("ok", "2");
  expect(readState(env)).toMatchObject({ asked: 2 });
});

test("sent, drafted and the kinds of fault: yes or no for the last day, and nothing else", () => {
  agree(env, T0);
  const now = () => JSON.parse(view(env, T0, admin).next!), kinds: Kind[] = ["sent", "drafted", "login", "read", "send", "ai"];
  expect(now()).toMatchObject({ sent: false, drafted: false, faults: [], step: "installed", ai: "none" });
  lately("sent", env); lately("ai", env); lately("read", env, Date.now() - DAY - HOUR);
  expect(now()).toMatchObject({ sent: true, drafted: false, faults: ["ai"] });
  for (const k of kinds) lately(k, env);
  noteFound(env, { fails: 1, error: "secret words" });
  expect(now()).toMatchObject({ sent: true, drafted: true, faults: ["login", "read", "send", "ai", "update"] });
  expect(view(env, T0, admin).next).not.toContain("secret");
  chooseAuto("off", env);
  expect(now().faults).not.toContain("update");
  for (const k of kinds) expect(readFileSync(join(env.HOME!, ".shikigami", "lately", k), "utf8")).toBe("");
});

test("nothing is noted for it before the yes, and nothing is left after a no", () => {
  const dir = join(env.HOME!, ".shikigami", "lately");
  lately("sent", env);
  early(); lately("sent", env);
  expect(existsSync(dir)).toBe(false);
  agree(env, T0); lately("sent", env);
  expect(existsSync(dir)).toBe(true);
  refuse(env); lately("sent", env);
  expect(existsSync(dir)).toBe(false);
});

test("Claude, Codex, both or neither", () => {
  agree(env, T0);
  const e = env as NodeJS.ProcessEnv, ai = () => JSON.parse(view(env, T0, admin).next!).ai;
  choose(e, { id: "ollama", model: "secret-model" }); expect(ai()).toBe("none");
  choose(e, { id: "claude" }); expect(ai()).toBe("claude");
  note(e, "reply", { id: "codex" }, undefined, Date.now() - DAY - HOUR); expect(ai()).toBe("claude");
  note(e, "reply", { id: "codex" }, undefined); expect(ai()).toBe("both");
  choose(e, { id: "ollama", model: "x" }); expect(ai()).toBe("codex");
});

test("the furthest step stays, also when everything is disconnected later", async () => {
  agree(env, T0);
  const f = join(env.HOME!, ".shikigami", "oncall", "desk.sqlite"); mkdirSync(dirname(f), { recursive: true });
  const db = new Database(f); db.exec("create table local(k text primary key, v text)");
  const plan = (p: object | null) => { db.query("insert or replace into local values('plan',?)").run(JSON.stringify(p)); return JSON.parse(view(env, T0 + DAY, admin).next!).step; };
  expect([plan({ allSince: 0, targets: {} }), plan({ allSince: 5, targets: {} })]).toEqual(["connected", "oncall"]);
  await send(T0 + DAY);
  expect(plan(null)).toBe("oncall");
  db.close();
});

test("what is new is explained in every language, and that no error text goes out", () => {
  for (const l of LOCALES) { expect(words[l].items.length).toBe(10); expect(words[l].items.at(-1)).toContain("Codex"); }
  for (const p of [privacyZh, privacyEn, privacyJa, privacyEs, privacyKo]) expect(p.parts[0]![1].join()).toContain("Codex");
});
