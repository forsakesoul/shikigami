import { beforeEach, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { who } from "../src/live.ts";
import { channels, parked } from "../src/sessions/parked.ts";
import { digest, Keeper, notes, script, timed, typed, type KeepDeps } from "../src/sessions/put-away.ts";
import { changePuts, reaches, readPuts } from "../src/sessions/put-state.ts";
import { Sessions } from "../src/sessions/index.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const U = (n: number) => n + "2222222-2222-4222-8222-222222222222", addr = (n: number) => "claude-" + U(n).slice(0, 8), B = (n: number) => "block:00000000-0000-0000-0000-00000000000" + n;
const RULE = "─".repeat(40), screen = (box: string) => "\x1b[1mhello\x1b[0m\n" + RULE + "\n" + box + "\n" + RULE + "\n  ? for shortcuts";
let root: string, env: NodeJS.ProcessEnv, home: string, app: string, claude: string, now: number;
/** Programs that run, by number: what ps says, and their arguments. */
let procs: Record<number, { ps: string; argv: string[]; env: string[] }>, blocks: Record<string, { fg: number; child: number; screen: string }>, front: string;
let calls: string[][], sent: [string, string][], told: string[], spawned: string, server: string, starts: boolean, hears: boolean, tight: boolean, deps: KeepDeps, keeper: Keeper;

const file = (n: number) => join(claude, "projects", app.replace(/[^a-zA-Z0-9]/g, "-"), U(n) + ".jsonl");
const reg = (pid: number, n: number, more: object = {}) => writeFileSync(join(claude, "sessions", pid + ".json"), JSON.stringify({ pid, sessionId: U(n), cwd: app, status: "idle", kind: "interactive", entrypoint: "cli", statusUpdatedAt: now - 7_200_000, promptedAt: now - 7_200_000, messagingSocketPath: "/x", ...more }));
/** Session n runs as 10n in block n. */
function runs(n: number, more: object = {}) {
  const pid = n * 10;
  procs[pid] = { ps: "77 ttys001 claude --verbose REX_BLOCK=" + B(n), argv: ["claude", "--verbose"], env: ["CLAUDE_X=1", "PATH=a"] };
  blocks[B(n)] = { fg: pid, child: pid, screen: screen("❯ ") };
  reg(pid, n, more);
  mkdirSync(join(file(n), ".."), { recursive: true });
  const said = (type: string, content: unknown) => JSON.stringify({ type, message: { role: type, content }, timestamp: new Date(now - 7_200_000).toISOString(), cwd: app, entrypoint: "cli", origin: { kind: "human" }, promptSource: "typed" }) + "\n";
  writeFileSync(file(n), said("user", "job " + n) + said("user", "more"));
}
/** A message that ocs kept, as it writes it for one that is not there. */
function mail(n: number, from: string, body: string, more: { level?: string; at?: number; channel?: string; receipt?: boolean } = {}) {
  const channel = more.channel ?? "dm-" + from + n, path = join(home, "channels", channel + ".jsonl");
  let seq = 1;
  try { seq = readFileSync(path, "utf8").split("\n").filter((l) => l.includes('"body"')).length + 1; } catch { /* the first */ }
  const at = more.at ?? now, rows: object[] = [{ type: "route", seq, from_identity: from, to_identity: "name:" + addr(n) }, { seq, ts: new Date(at).toISOString(), from, body, mentions: [] }];
  if (more.level) rows.push({ type: "level", seq, level: more.level });
  if (more.receipt) rows.push({ type: "receipt", seq, to: addr(n), status: "accepted", ts: new Date(at).toISOString() });
  appendFileSync(path, rows.map((r) => JSON.stringify(r) + "\n").join(""));
}
/** What Return does in the tab of a placeholder: the same program becomes the session. */
function wakes(block: string) {
  const b = blocks[block]!, id = /([0-9a-f-]{36})\.sh/.exec(procs[b.fg]!.argv[1]!)![1]!;
  procs[b.fg] = { ps: "77 ttys001 claude --resume " + id, argv: ["claude", "--resume", id], env: [] };
  reg(b.fg, Number(id[0]), { statusUpdatedAt: now, promptedAt: undefined });
}
const end = (pid: number) => { delete procs[pid]; rmSync(join(claude, "sessions", pid + ".json"), { force: true }); };
const put = (n: number) => readPuts(env).puts.find((p) => p.id === U(n));
const entered = () => calls.filter((c) => c[1] === "send-key").map((c) => c[c.indexOf("-b") + 1]);

beforeEach(() => {
  root = realpathSync(tempDir("put-away-")); app = join(root, "work"); claude = join(root, "claude"); home = join(root, "ocs"); env = { OCS_HOME: home, SHIKIGAMI_HOME: join(root, "home") };
  for (const d of [app, join(claude, "sessions"), join(home, "channels"), join(root, "home")]) mkdirSync(d, { recursive: true });
  now = Date.now(); procs = {}; blocks = {}; front = "window:other"; calls = []; sent = []; told = []; spawned = "[]"; server = "one"; starts = true; hears = true; tight = false;
  let next = 500;
  deps = {
    env, roots: { claude, codex: join(root, "codex"), db: join(root, "home", "sessions.sqlite") }, now: () => now, mac: true, has: (p) => p === "rex", sleep: async (ms) => { now += ms; }, lang: "en", tight: () => tight,
    start: async (pid) => ({ id: U(pid / 10), pid, cwd: app, args: ["--verbose"] }), kill: (pid) => { const b = Object.entries(blocks).find(([, x]) => x.child === pid); end(pid); if (b) delete blocks[b[0]]; },
    alive: (pid) => procs[pid] !== undefined, argv: async (pid) => procs[pid]?.argv ?? null, envOf: async (pid) => procs[pid]?.env ?? null, wake: () => {}, usual: () => ["CLAUDE_X=1", "PATH=b"],
    ocs: async (...a) => (a[0] === "spawned" ? spawned : JSON.stringify({ entries: Object.keys(procs).map((p) => ({ id: addr(Number(p) / 10), kind: "claude", name: "own-" + Number(p) / 10, pid: Number(p), status: "idle" })) })),
    dm: async (owner, text) => { sent.push([owner, text]); if (hears) appendFileSync(file(Number(owner[7])), JSON.stringify({ type: "user", message: { role: "user", content: text } }) + "\n"); return true; },
    tell: async (_p, _t, text) => { told.push(text); }, log: () => {},
    look: (_c, ...args) => { const only = args.includes("-p") ? args.at(-1)!.split(",").map(Number) : Object.keys(procs).map(Number); return only.filter((p) => procs[p]).map((p) => p + " " + procs[p]!.ps).join("\n"); },
    run: async (...c) => {
      calls.push(c);
      const b = blocks[c[c.indexOf("-b") + 1]!] ?? blocks[c[3]!];
      if (c[1] === "server") return JSON.stringify({ instance_id: server });
      if (c[1] === "session") return JSON.stringify({ active_window_id: front, sessions: [] });
      if (c[1] === "block" && c[2] === "inspect") return b ? JSON.stringify({ session_id: "session:1", block: { window_id: "window:" + c[3] } }) : null;
      if (c.includes("format")) return b ? JSON.stringify({ content: b.screen }) : null;
      if (c.includes("process")) return b && procs[b.fg] ? JSON.stringify({ child: { pid: b.child, name: "x" }, foreground: { pid: b.fg, name: procs[b.fg]!.argv[0]!.split("/").pop(), cwd: app } }) : null;
      if (c[1] === "split") { const pid = ++next, id = B(9).slice(0, -3) + pid; procs[pid] = { ps: "77 ttys002 " + c.slice(-2).join(" "), argv: c.slice(-2), env: [] }; blocks[id] = { fg: pid, child: pid, screen: "" }; return JSON.stringify({ block_ids: [id] }); }
      if (c[1] === "send-key") { if (starts) wakes(c[c.indexOf("-b") + 1]!); return ""; }
      return "";
    },
  };
  keeper = new Keeper(deps);
});

test("the input box tells whether something was typed, and says so when it cannot tell", () => {
  expect(typed(screen("❯ "))).toBe(false);
  expect(typed(screen("❯ \x1b[2mTry \"fix the test\"\x1b[0m"))).toBe(false);
  expect(typed(screen("❯ half\x1b[1Ca thought"))).toBe(true);
  for (const s of ["", "$ ls", screen("! ls"), screen("❯ one\n  two"), screen("❯ ") + "\n stashed (ctrl+s)"]) expect(typed(s), s).toBeNull();
});

test("a timer in the conversation is found, whichever way it was set", () => {
  runs(1);
  expect(timed(file(1))).toBe(false);
  appendFileSync(file(1), "x".repeat(5 << 20) + JSON.stringify({ name: "CronCreate" }));
  expect(timed(file(1))).toBe(true);
});

test("settings are compared, whatever their order, and nothing else is", () => {
  expect(digest(["CLAUDE_A=1", "ANTHROPIC_B=2", "PATH=x"])).toBe(digest(["ANTHROPIC_B=2", "PATH=y", "CLAUDE_A=1"]));
  expect(digest(["CLAUDE_A=1"])).not.toBe(digest(["CLAUDE_A=2"]));
});

test("what waits in the tab becomes the session, and not when it is open elsewhere", () => {
  const bin = join(root, "bin"), sh = join(root, "p.sh"), dir = join(root, "it's here");
  mkdirSync(bin); mkdirSync(dir);
  writeFileSync(join(bin, "claude"), '#!/bin/sh\nprintf "%s|" "$PWD" "$@"\n', { mode: 0o755 });
  writeFileSync(sh, script({ id: U(1), dir, title: "a 'b' $(touch no)\n" }, ["--model", "x y'z"], join(claude, "sessions"), "en"));
  const go = (input: string) => Bun.spawnSync(["/bin/sh", sh], { cwd: root, env: { PATH: bin + ":/usr/bin:/bin" }, stdin: Buffer.from(input) }).stdout.toString();
  expect(go("\n")).toContain(dir + "|--model|x y'z|--resume|" + U(1) + "|");
  expect(go("\n")).toContain("a 'b' $(touch no)");
  expect(go("")).not.toContain("--resume");
  writeFileSync(join(claude, "sessions", process.pid + ".json"), JSON.stringify({ sessionId: U(1) }));
  expect(go("\n\n")).toContain("already open");
  expect(go("\n\n")).not.toContain("--resume");
});

test("a session that only waits is put away, and is still there for everybody", async () => {
  runs(1);
  expect(await keeper.put(U(1))).toBeUndefined();
  expect(procs[10]).toBeUndefined();
  expect(put(1)).toMatchObject({ id: U(1), dir: app, holder: 501 });
  const s = new Sessions(deps);
  s.refresh();
  expect((await s.list("", false)).items.find((x) => x.id === U(1))).toMatchObject({ state: "idle", listening: true, app: "Rex" });
  expect((await who(env, async () => '{"entries":[]}'))!.entries).toMatchObject([{ id: addr(1), status: "idle", listening: true, pid: 501 }]);
});

test("who it is gets asked anew: the list others share may be from before it started", async () => {
  await who(env, async () => '{"entries":[]}', undefined, now);
  runs(1);
  expect(await keeper.put(U(1))).toBeUndefined();
  expect(put(1)!.names).toContain("own-1");
});

test("whatever may still be going on keeps it open", async () => {
  const why = async (more: object = {}) => { runs(1, more); return keeper.reason(U(1)); };
  expect(await why()).toBeUndefined();
  expect(await why({ status: "busy" })).toBe("busy");
  expect(await why({ status: "shell" })).toBe("busy");
  expect(await why({ status: "waiting" })).toBe("busy");
  expect(await why({ status: undefined })).toBe("busy");
  expect(await why({ kind: "bg" })).toBe("busy");
  expect(await why({ promptedAt: now - 60_000 })).toBe("recent");
  runs(1); blocks[B(1)]!.screen = screen("❯ wait");
  expect(await keeper.reason(U(1))).toBe("typed");
  runs(1); blocks[B(1)]!.screen = "something else";
  expect(await keeper.reason(U(1))).toBe("typed");
  front = "window:" + B(1);
  expect(await why()).toBe("seen");
  expect(await keeper.reason(U(1), true)).toBeUndefined();
  front = "";
  runs(1); procs[10]!.env = ["CLAUDE_X=2"];
  expect(await keeper.reason(U(1))).toBe("options");
  for (const [list, is] of [[[{ address: addr(1), state: "working" }], "others"], [[{ spawner: addr(1), address: "claude-9", state: "needs-user" }], "others"], [[{ spawner: addr(1), address: "claude-9", state: "done" }], undefined]] as const) {
    spawned = JSON.stringify(list);
    expect(await why()).toBe(is as never);
  }
  spawned = "no answer";
  expect(await why()).toBe("others");
  spawned = "[]";
  changePuts(env, (s) => { s.opened[U(1)] = [now, now, now]; });
  expect(await why()).toBe("often");
  changePuts(env, (s) => { s.opened = {}; });
  runs(1); appendFileSync(file(1), '{"name":"ScheduleWakeup"}\n');
  expect(await keeper.reason(U(1))).toBe("timer");
});

test("given something at the last moment it stays open, and nothing is left behind", async () => {
  runs(1);
  const run = deps.run;
  deps.run = async (...c) => { const r = await run(...c); if (c[1] === "split") reg(10, 1, { status: "busy", statusUpdatedAt: now }); return r; };
  expect(await keeper.put(U(1))).toBe("failed");
  expect(Object.keys(procs)).toEqual(["10"]);
  expect(readPuts(env).puts).toEqual([]);
});

test("one that ends late is put away all the same, and what came meanwhile reaches it", async () => {
  runs(1);
  const kill = deps.kill;
  deps.kill = () => {}; // told to end, and it takes its time
  expect(await keeper.put(U(1))).toBe("slow");
  expect(put(1)).toMatchObject({ holder: 501, pid: 10 });
  now += 300_000;
  await keeper.look();
  expect(procs[501]).toBeDefined();
  expect(put(1)!.closed).toBeUndefined();
  mail(1, "tab-7", "taken, not read", { receipt: true }); mail(1, "tab-8", "not taken");
  deps.kill = kill; kill(10);
  now += 1_000;
  await keeper.look();
  expect(entered()).toHaveLength(1);
  now += 2_000;
  await keeper.look(); await keeper.look();
  expect(sent).toHaveLength(1);
  for (const x of ["taken, not read", "not taken"]) expect(sent[0]![1]).toContain(x);
  expect(readPuts(env).puts).toEqual([]);
});

test("told to end, only one that was given work since and goes on is left alone", async () => {
  runs(1);
  const kill = deps.kill;
  deps.kill = () => {};
  await keeper.put(U(1));
  deps.kill = kill;
  now += 5_000;
  reg(10, 1, { promptedAt: now });
  await keeper.look();
  expect(put(1)).toBeDefined();
  now += 70_000;
  await keeper.look();
  expect(readPuts(env).puts).toEqual([]);
  expect(Object.keys(procs)).toEqual(["10"]);
});

test("a message opens it in its tab, and is handed over once, with its sender", async () => {
  runs(1);
  await keeper.put(U(1));
  now += 5_000;
  mail(1, "tab-7", "please look");
  await keeper.look();
  expect(entered()).toHaveLength(1);
  now += 2_000;
  await keeper.look(); await keeper.look();
  expect(sent).toHaveLength(1);
  expect(sent[0]![1]).toContain("From tab-7");
  expect(sent[0]![1]).toContain("please look");
  expect(sent[0]![1]).toContain("ocs send dm-tab-71 ");
  expect(readPuts(env).puts).toEqual([]);
  expect(Object.keys(procs)).toEqual(["501"]);
});

test("what was not heard is sent again, and in the end the user is told", async () => {
  runs(1);
  await keeper.put(U(1));
  now += 5_000; hears = false;
  mail(1, "tab-7", "please look");
  for (let i = 0; i < 6; i++) { await keeper.look(); now += 100_000; }
  expect(sent).toHaveLength(3);
  expect(told).toHaveLength(1);
});

test("many at once: two at a time, a person before a session, and what can wait waits", async () => {
  for (const n of [1, 2, 3, 4]) { runs(n); await keeper.put(U(n)); }
  now += 5_000; starts = false;
  mail(1, "tab-7", "a"); mail(2, "tab-7", "b", { level: "decision" }); mail(3, "lark", "c"); mail(4, "tab-7", "d", { level: "fyi" });
  const whose = new Map(readPuts(env).puts.map((p) => [p.block, p.id[0]])), order = () => entered().map((b) => whose.get(b!));
  await keeper.look(); await keeper.look();
  expect(order()).toEqual(["3", "2"]);
  for (const n of [3, 2]) wakes(put(n)!.block);
  now += 2_000;
  await keeper.look();
  expect(order()).toEqual(["3", "2", "1"]);
  now += 400_000;
  await keeper.look();
  expect(order()).toContain("4");
});

test("while memory is short they open one after the other", async () => {
  for (const n of [1, 2]) { runs(n); await keeper.put(U(n)); }
  now += 5_000; starts = false; tight = true;
  mail(1, "tab-7", "a"); mail(2, "lark", "b");
  await keeper.look(); await keeper.look();
  expect(entered()).toEqual([put(2)!.block]);
  wakes(put(2)!.block);
  now += 2_000;
  await keeper.look();
  expect(entered()).toEqual([put(2)!.block, put(1)!.block]);
});

test("one that does not open is told once, and its message is kept", async () => {
  runs(1);
  await keeper.put(U(1));
  now += 5_000; starts = false;
  mail(1, "tab-7", "a");
  for (let i = 0; i < 4; i++) { await keeper.look(); now += 70_000; }
  expect(told).toHaveLength(1);
  expect(entered()).toHaveLength(1);
  expect(put(1)).toBeDefined();
});

test("closed by the user it is forgotten; after a restart of Rex it goes on listening", async () => {
  for (const n of [1, 2]) { runs(n); await keeper.put(U(n)); }
  end(put(1)!.holder);
  await keeper.look();
  expect(put(1)).toBeUndefined();
  end(put(2)!.holder); server = "two";
  await keeper.look();
  expect(put(2)).toBeDefined();
});

test("opened somewhere else, what waited in the old tab ends", async () => {
  runs(1);
  await keeper.put(U(1));
  runs(1);
  now += 5_000;
  await keeper.look();
  expect(procs[501]).toBeUndefined();
  expect(procs[10]).toBeDefined();
  expect(readPuts(env).puts).toEqual([]);
});

test("one that Rex could not open keeps its tab, and that goes once the session is open elsewhere", async () => {
  runs(1);
  await keeper.put(U(1));
  const run = deps.run;
  deps.run = async () => null;
  now += 5_000;
  mail(1, "tab-7", "please look");
  await keeper.look();
  expect(put(1)!.holder).toBe(501);
  // As an earlier version left it.
  changePuts(env, (s) => { s.puts[0]!.holder = 0; });
  deps.run = run;
  runs(1);
  await keeper.look();
  expect(Object.keys(procs)).toEqual(["10"]);
});

test("put away again, it has one tab, whatever was left of the last time", async () => {
  runs(1);
  await keeper.put(U(1));
  procs[777] = { ...procs[501]!, env: ["REX_BLOCK=" + B(7)] };
  procs[770] = { ps: "1 ttys003 -zsh", argv: ["-zsh"], env: [] };
  procs[777]!.ps = procs[777]!.ps.replace("77 ", "770 ");
  blocks[B(7)] = { fg: 770, child: 770, screen: "" };
  runs(1);
  changePuts(env, (s) => { s.puts = []; });
  expect(await keeper.put(U(1))).toBeUndefined();
  expect(Object.values(procs).filter((p) => p.argv[1]?.endsWith(U(1) + ".sh"))).toHaveLength(1);
  // The one that was typed into a shell leaves an empty tab behind: that goes too.
  expect(calls).toContainEqual(["rex", "block", "close", B(7), "-s", B(7)]);
});

test("its directory gone and nothing followed, the tab goes, and the session is still found", async () => {
  for (const n of [1, 2, 3]) { runs(n); await keeper.put(U(n)); }
  mkdirSync(join(home, "slack"), { recursive: true });
  updateState(env, chatPlatform("slack"), (s) => { s.watches.push({ id: "D0123456789/1700000000.000100", chat: "D0123456789", as: "user", owner: addr(2), created: now, expires: now + 3_600_000, position: null, thread: null, replies: [] } as never); });
  now += 5_000;
  await keeper.look();
  expect(readPuts(env).puts).toHaveLength(3);
  rmSync(app, { recursive: true });
  mail(3, "tab-7", "for later", { level: "fyi" });
  await keeper.look();
  expect(readPuts(env).puts.map((p) => p.id)).toEqual([U(2), U(3)]);
  expect(procs[501]).toBeUndefined();
  expect(procs[502]).toBeDefined();
  const s = new Sessions(deps);
  s.refresh();
  expect((await s.list("", false)).items.find((x) => x.id === U(1))).toMatchObject({ state: "closed", missing: true });
});

test("switched on, the one that rested longest goes first, one a minute; switched off, none", async () => {
  runs(1); runs(2, { statusUpdatedAt: now - 9_000_000, promptedAt: 0 }); runs(3, { statusUpdatedAt: now - 60_000 });
  await keeper.rest();
  expect(readPuts(env).puts).toEqual([]);
  changePuts(env, (s) => { s.on = true; });
  await keeper.rest(); await keeper.rest();
  expect(readPuts(env).puts.map((p) => p.id)).toEqual([U(2)]);
  now += 61_000;
  await keeper.rest();
  now += 61_000;
  await keeper.rest();
  expect(readPuts(env).puts.map((p) => p.id)).toEqual([U(2), U(1)]);
});

test("a message for one that is put away is not sent again", async () => {
  const kept = JSON.stringify({ v: 1, command: "dm", stored: true, wake: "parked", exit: 0 });
  expect(reaches(kept, addr(1), env)).toBe(false);
  runs(1); await keeper.put(U(1));
  expect(reaches(kept, addr(1), env)).toBe(true);
  expect(reaches(kept, "own-1", env)).toBe(true);
  expect(reaches(null, addr(1), env)).toBe(false);
});

test("messages from before it closed count only when nobody else brings them", () => {
  const whom = { id: U(1), names: [addr(1)] };
  mail(1, "a", "seen before", { at: now - 5_000 }); mail(1, "b", "on its way as it closed", { at: now - 5_000, receipt: true }); mail(1, "c", "after"); mail(1, "d", "brought", { receipt: true }); mail(2, "e", "for another");
  const got = (heard: string) => parked(channels(home), whom, now - 1_000, () => heard).map((m) => m.body);
  expect(got("")).toEqual(["on its way as it closed", "after"]);
  expect(got("#dm-c1 (seq 1)")).toEqual(["on its way as it closed"]);
});

test("long messages are cut where a character ends, and many go in several wakes", () => {
  const m = (seq: number, body: string) => ({ channel: "dm-x", seq, from: "tab-7", at: now, body });
  const long = notes([m(4, "字".repeat(3_000))], "zh");
  expect(long).toHaveLength(1);
  expect(Buffer.byteLength(long[0]!)).toBeLessThan(4_096);
  expect(long[0]).toContain("ocs read dm-x --since 3 --peek");
  expect(long[0]).not.toContain(String.fromCodePoint(0xfffd));
  const many = notes(Array.from({ length: 9 }, (_, i) => m(i + 1, "y".repeat(900))), "en");
  expect(many.length).toBeGreaterThan(2);
  for (let i = 1; i <= 9; i++) expect(many.filter((n) => n.includes("#dm-x (seq " + i + ")"))).toHaveLength(1);
});
