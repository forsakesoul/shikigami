// All names, ids and texts are invented.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { begin, deliveries, deliveriesPath, dm, dmNow, end, endSoon, stateOf, track, type State } from "../src/deliver.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { wakeCommands, type WakeCli } from "../src/wake-cli.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ID = "claude-0badcafe", CH = "dm-abc--claude-0badcafe-1f2", NOW = 1_800_000_000_000, MIN = 60_000;
let env: NodeJS.ProcessEnv, record: string;
beforeEach(() => {
  const home = tempDir("deliver-");
  env = { PATH: process.env.PATH, HOME: home, SHIKIGAMI_HOME: join(home, "s"), OCS_HOME: join(home, "ocs"), CLAUDE_CONFIG_DIR: join(home, "claude"), CODEX_HOME: join(home, "codex") };
  mkdirSync(join(home, "ocs", "channels"), { recursive: true });
  mkdirSync(join(home, "claude", "projects", "p"), { recursive: true });
  record = join(home, "claude", "projects", "p", "0badcafe-0000-4000-8000-000000000000.jsonl");
});
const said = (wake: string, seq = 4) => JSON.stringify({ v: 1, channel: CH, seq, wake });
const all = () => deliveries(env)!, states = () => all().map((r) => r.state);
const channel = (...receipts: [number, string][]) => writeFileSync(join(env.OCS_HOME!, "channels", CH + ".jsonl"), receipts.map(([seq, status]) => JSON.stringify({ v: 1, type: "receipt", seq, status, to: ID }) + "\n").join(""));
const heard = (...lines: object[]) => writeFileSync(record, lines.map((l) => JSON.stringify(l) + "\n").join(""));

test("nobody else calls ocs dm", () => {
  const src = join(import.meta.dir, "..", "src"), files = readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith(".ts"));
  const found = files.flatMap((f) => readFileSync(join(src, f), "utf8").split("\n").filter((l) => /["'`]dm["'`]/.test(l)).map((l) => f.replaceAll("\\", "/") + ": " + l.trim()));
  // What ocs can do is asked of its help, and a session that sleeps is woken before the call.
  expect(found.filter((l) => !l.startsWith("deliver.ts: ") && !l.includes('["dm", "--help"]') && !l.includes('command[1] === "dm"'))).toEqual([]);
  expect(found.length).toBeGreaterThan(2);
});

test("a message is a line: which, to whom and what became of it, not what it says", async () => {
  const ran: string[][] = [], run = async (...c: string[]) => { ran.push(c); return said("accepted"); };
  expect(await dm(run, ID, "Bring the contract", { about: { chat: "oc_1", ids: ["om_1", "om_2"], sent: 5 }, env })).toBe(said("accepted"));
  expect(ran).toEqual([["ocs", "dm", "--json", "--as", "shikigami", "--", ID, "Bring the contract"]]);
  expect(all()).toMatchObject([{ app: "shikigami", chat: "oc_1", ids: ["om_1", "om_2"], owner: ID, sent: 5, state: "handed", tries: 1, channel: CH, seq: 4 }]);
  expect(readFileSync(deliveriesPath(env)).includes("contract")).toBeFalse();
  if (process.platform !== "win32") expect(statSync(deliveriesPath(env)).mode & 0o777).toBe(0o600);
  expect(await dm(async () => null, ID, "x", { env })).toBeNull();
  await expect(dm(async () => { throw Error("no ocs"); }, ID, "x", { env })).rejects.toThrow("no ocs");
  expect(dmNow(() => ({ status: 0, stdout: said("deferred", 5) }), ID, "x", { env }).status).toBe(0);
  expect(dmNow(() => ({ status: 3, stdout: said("accepted", 6) }), ID, "x", { env }).status).toBe(3);
  expect(states()).toEqual(["handed", "unknown", "unknown", "waiting", "unknown"]);
});

test("what ocs said is one of six states", () => {
  const of = (wake: string, code?: Parameters<typeof stateOf>[3]) => stateOf(env, ID, said(wake), code);
  const want: [State, State][] = [[of("accepted", 0), "handed"], [of("deferred", "deferred"), "waiting"], [of("parked", 0), "nobody"], [of("failed"), "nobody"], [of("unknown", 3), "unknown"],
    [of("unknown", 0), "handed"], [of("failed", "held"), "held"], [of("failed", "refused"), "nobody"], [stateOf(env, ID, "", "timeout"), "unknown"], [stateOf(env, ID, "", 1), "waiting"], [stateOf(env, ID, null, null), "waiting"], [stateOf(env, ID, null), "unknown"]];
  for (const [got, state] of want) expect(got).toBe(state);
  // Its session is put away and opens again for this.
  mkdirSync(join(env.OCS_HOME!, "lark"), { recursive: true });
  writeFileSync(join(env.OCS_HOME!, "lark", "put-away.json"), JSON.stringify({ on: true, puts: [{ id: "x", names: [ID], closed: 1, tries: 0 }] }));
  expect(of("parked", 0)).toBe("waiting");
});

test("a record that cannot be written holds nothing up", async () => {
  const run = async () => said("accepted");
  await dm(run, ID, "one", { env });
  const other = new Database(deliveriesPath(env));
  other.exec("begin exclusive");
  try {
    const since = performance.now();
    expect(await dm(run, ID, "two", { env })).toBe(said("accepted"));
    expect(performance.now() - since).toBeLessThan(3_000);
    expect(deliveries(env)).toBeUndefined();
    track(env, NOW, 0);
  } finally { other.exec("rollback"); other.close(); }
  expect(states()).toEqual(["handed"]);
  // No room, or a place that cannot be written to: here the file is a folder.
  const home = tempDir("deliver-full-"), full = { ...env, SHIKIGAMI_HOME: home };
  mkdirSync(join(home, "deliveries.db"));
  expect(await dm(run, ID, "three", { env: full })).toBe(said("accepted"));
  expect(dmNow(() => ({ status: 0, stdout: said("accepted") }), ID, "four", { env: full }).status).toBe(0);
  writeFileSync(join(tempDir("deliver-broken-"), "x"), "");
  const broken = tempDir("deliver-broken-");
  writeFileSync(join(broken, "deliveries.db"), "not a database, but long enough to be looked at as one".repeat(40));
  expect(await dm(run, ID, "five", { env: { ...env, SHIKIGAMI_HOME: broken } })).toBe(said("accepted"));
});

test("one that ocs never stored stays the same line when it goes out again", () => {
  const about = { chat: "oc_1", ids: ["om_1"] }, first = begin(env, "lark", ID, about, NOW);
  end(env, first, ID, null, null, NOW);
  expect(begin(env, "lark", ID, about, NOW + 1_000)).toBe(first);
  end(env, first, ID, said("accepted"), 0, NOW + 1_000);
  expect(all()).toMatchObject([{ tries: 2, state: "handed" }]);
  expect(begin(env, "lark", ID, about, NOW + 2_000)).not.toBe(first); // it was stored: this is another one
  expect(begin(env, "slack", ID, about, NOW)).not.toBe(first);
  // Without the messages nobody can tell whether it is the same.
  const loose = begin(env, "lark", ID, {}, NOW);
  end(env, loose, ID, null, 1, NOW);
  expect(begin(env, "lark", ID, {}, NOW)).not.toBe(loose);
  track(env, NOW + 20 * MIN, 0);
  expect(all().find((r) => r.id === loose)!.state).toBe("nobody");
});

test("afterwards: let in, turned away, read, and forgotten after a week", () => {
  const put = (seq: number, code: Parameters<typeof end>[4], wake: string) => { const t = begin(env, "lark", ID, {}, NOW); end(env, t, ID, said(wake, seq), code, NOW); };
  put(1, "held", "failed"); put(2, "held", "failed"); put(3, "deferred", "deferred"); put(4, 0, "accepted"); put(5, "timeout", "unknown"); put(14, 0, "accepted");
  expect(states()).toEqual(["held", "held", "waiting", "handed", "unknown", "handed"]);
  channel([1, "held"], [2, "held"], [1, "accepted"], [2, "dropped"], [3, "accepted"], [5, "accepted"]);
  // In its queue, in the output of a command and in its own words it was not said to the session yet.
  const wake = (seq: number) => "[ocs wake] lark mentioned you in #" + CH + " (seq " + seq + ")\n\nhello";
  heard({ type: "queue-operation", operation: "enqueue", content: wake(1) }, { type: "user", message: { role: "user", content: [{ type: "tool_result", content: wake(1) }] } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: wake(1) }] } });
  track(env, NOW + MIN, 0);
  expect(states()).toEqual(["handed", "nobody", "handed", "handed", "handed", "handed"]);
  heard({ type: "user", message: { role: "user", content: wake(4) } }, { type: "attachment", attachment: { type: "queued_command", prompt: "[ocs 唤醒] lark 在 #" + CH + " 提到了你（seq 3，回复 seq 1）" } });
  track(env, NOW + 2 * MIN, 0);
  expect(states()).toEqual(["handed", "nobody", "read", "read", "handed", "handed"]); // 14 is not 4
  end(env, all()[3]!.id, ID, said("unknown"), "timeout", NOW + 3 * MIN);
  expect(states()[3]).toBe("read"); // a late word does not take that back
  track(env, NOW + 8 * 24 * 60 * MIN, 0);
  expect(all()).toEqual([]);
});

test("the record of a Codex session, and one whose record is not known", () => {
  const at = Date.UTC(2026, 11, 20, 12), hex = Math.floor(at / 65_536).toString(16).padStart(8, "0"), d = new Date(at), two = (n: number) => String(n).padStart(2, "0");
  const dir = join(env.CODEX_HOME!, "sessions", String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate()));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rollout-2026-12-20T12-00-00-" + hex + "-0000-7000-8000-000000000000.jsonl"), JSON.stringify({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "[ocs wake] New mention in #" + CH + " (seq 4)" }] } }) + "\n");
  for (const owner of ["codex-" + hex, "pi-12345678", "claude-0badcafe@other"]) { const t = begin(env, "lark", owner, {}, NOW); end(env, t, owner, said("accepted"), 0, NOW); }
  track(env, NOW + MIN, 0);
  expect(states()).toEqual(["read", "handed", "handed"]);
});

test("it looks once a minute, and makes no file where nothing was sent", () => {
  track(env, NOW, MIN);
  expect(existsSync(deliveriesPath(env))).toBeFalse();
  const t = begin(env, "lark", ID, {}, NOW); end(env, t, ID, said("deferred"), "deferred", NOW);
  channel([4, "accepted"]);
  track(env, NOW + 30_000, MIN);
  expect(states()).toEqual(["waiting"]);
  track(env, NOW + 61_000, MIN);
  expect(states()).toEqual(["handed"]);
});

const wakeOf = (seq: number, channel = CH) => ({ type: "user", message: { role: "user", content: "[ocs wake] lark mentioned you in #" + channel + " (seq " + seq + ")" } });
const handed = (owner: string, seq: number, at: number) => { const t = begin(env, "lark", owner, {}, at); end(env, t, owner, said("accepted", seq), 0, at); };

test("a record is read again only when it or a line for it has changed, and for an hour", () => {
  const read: string[] = [], reader = (path: string) => { read.push(path); return readFileSync(path, "utf8").split("\n"); }, look = (at: number) => { track(env, at, 0, reader); return read.splice(0).length; };
  heard(wakeOf(9));
  handed(ID, 4, NOW);
  expect([look(NOW + MIN), look(NOW + 2 * MIN), look(NOW + 3 * MIN)]).toEqual([1, 0, 0]);
  // Its wake was in the record already when ocs answered.
  handed(ID, 9, NOW + 4 * MIN);
  expect([look(NOW + 5 * MIN), look(NOW + 6 * MIN)]).toEqual([1, 0]);
  expect(states()).toEqual(["handed", "read"]);
  heard(wakeOf(9), { type: "assistant" });
  expect(look(NOW + 59 * MIN)).toBe(1);
  heard(wakeOf(9), wakeOf(4), { type: "assistant" });
  expect(look(NOW + 61 * MIN)).toBe(0);
  expect(states()).toEqual(["handed", "read"]);
});

test("a file that cannot be read stops neither the others nor the round", () => {
  const other = "claude-0badbeef", theirs = join(env.CLAUDE_CONFIG_DIR!, "projects", "p", "0badbeef-0000-4000-8000-000000000000.jsonl");
  heard(wakeOf(4)); writeFileSync(theirs, JSON.stringify(wakeOf(5)) + "\n");
  handed(ID, 4, NOW); handed(other, 5, NOW);
  const t = begin(env, "lark", "pi-1", {}, NOW); end(env, t, "pi-1", said("deferred", 6), "deferred", NOW);
  const refuse = (path: string) => { if (path === theirs) return readFileSync(path, "utf8").split("\n"); throw Object.assign(Error("not permitted"), { code: "EACCES" }); };
  track(env, NOW + MIN, 0, refuse);
  expect(states()).toEqual(["handed", "read", "waiting"]);
  track(env, NOW + 2 * MIN, 0); // it can be read again
  expect(states()).toEqual(["read", "read", "waiting"]);
  // Nothing at all works: still no error.
  const broken = Object.defineProperty({ ...env }, "SHIKIGAMI_HOME", { get() { throw Error("no"); } });
  expect(() => track(broken, NOW, 0)).not.toThrow();
});

test("whoever waits for ocs notes its answer before the line is written, and one cut off in between is not known", async () => {
  const t = begin(env, "lark", ID, { ids: ["om_1"] }, NOW);
  expect(states()).toEqual(["unknown"]);
  const noted: State[][] = [], waits = new Promise<void>((resolve) => { resolve(); endSoon(env, t, ID, said("accepted"), 0, NOW); }).then(() => {}).then(() => { noted.push(states()); });
  await waits;
  expect(noted).toEqual([["unknown"]]);
  await Bun.sleep(20);
  expect(states()).toEqual(["handed"]);
  begin(env, "lark", ID, { ids: ["om_2"] }, NOW);
  track(env, NOW + 20 * MIN, 0);
  expect(states()).toEqual(["handed", "unknown"]);
  // A command that ends at once still writes it down.
  const code = "import { begin, endSoon } from " + JSON.stringify(join(import.meta.dir, "..", "src", "deliver.ts")) + "; const t = begin(process.env, 'lark', 'x', {}); endSoon(process.env, t, 'x', null, 0); process.exit(0);";
  Bun.spawnSync([process.execPath, "-e", code], { env: { ...env, NODE_ENV: "test" } });
  expect(states()).toEqual(["handed", "unknown", "handed"]);
});

const path = process.env.PATH;
afterEach(() => { process.env.PATH = path; });
test.skipIf(process.platform === "win32")("what the poller hands over is a line too, whether ocs takes it or not", async () => {
  const dir = tempDir("fake-ocs-");
  writeFileSync(join(dir, "ocs"), "#!/bin/sh\n[ \"$2\" = --help ] && exit 0\n[ -f " + join(dir, "down") + " ] && exit 1\necho '" + said("accepted") + "'\n");
  chmodSync(join(dir, "ocs"), 0o755);
  env.PATH = process.env.PATH = dir + delimiter + path;
  const W = wakeCommands({ platform: chatPlatform("slack") } as WakeCli), about = { chat: "C1", ids: ["1.2"], sent: 7 };
  writeFileSync(join(dir, "down"), "");
  expect(await W.runDm(ID, "hello", env, false, undefined, false, about)).toBe(1);
  await Bun.sleep(20);
  expect(all()).toMatchObject([{ state: "waiting", channel: null }]);
  Bun.spawnSync(["rm", join(dir, "down")]);
  expect(await W.runDm(ID, "hello", env, false, undefined, false, about)).toBe(0);
  await Bun.sleep(20);
  expect(all()).toMatchObject([{ app: "slack", chat: "C1", ids: ["1.2"], sent: 7, state: "handed", tries: 2, channel: CH, seq: 4 }]);
});
