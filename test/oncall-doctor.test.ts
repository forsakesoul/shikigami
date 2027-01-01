// `shikigami doctor` for on-call: each cause gets one line and one thing to do, and nothing private is in it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES } from "../src/i18n.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { checkup, runs, type Seen } from "../src/platforms/oncall-doctor.ts";
import { readRexStatus, rexCheck, rexServer } from "../src/platforms/rex-server.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let main: Desk, side: Desk, env: NodeJS.ProcessEnv;
const NOW = Date.now(), codex = { id: "codex" as const, name: "Codex", ready: true };
const plan = (chat?: string) => ({ owner: "U_ACCOUNT", epoch: 1, allSince: 0, excluded: [], targets: chat ? { [chat]: { chat, name: "Alex Example", scope: "person", since: NOW } } : {} });
const seen = (x: Partial<Seen> = {}): Seen => ({ running: true, apps: [{ app: "slack", connected: true, state: "ready" }], ais: [codex], now: NOW, os: "linux x64", ...x });
const look = (x?: Partial<Seen>) => checkup(main, seen(x), "en", env);
beforeEach(() => {
  const home = tempDir("doctor-"), dir = join(home, "oncall");
  env = { HOME: home, SHIKIGAMI_HOME: home };
  mkdirSync(join(dir, "slack"), { recursive: true });
  main = new Desk(new OncallApi(), dir);
  side = new Desk(new OncallApi(), join(dir, "slack"));
  (side as { app: string }).app = "slack";
  main.others.push(side);
  main.set("heartbeat", Date.now()); main.set("lastPoll", Date.now());
  side.set("plan", plan("D_CHAT"));
});
afterEach(() => { main.db.close(); side.db.close(); });

test("all is well, in every language", () => {
  for (const l of LOCALES) {
    const r = checkup(main, seen(), l, env);
    expect(r.ok).toBe(true);
    expect(r.text.split("\n").filter((x) => x.startsWith("✓"))).toHaveLength(3);
    expect(r.text).not.toMatch(/[✗·] (?!.* x64)/);
  }
});

test("the service: not running, and running without getting anywhere", () => {
  expect(look({ running: false })).toMatchObject({ ok: false, text: expect.stringContaining("Run: shikigami oncall prepare") });
  main.set("lastPoll", Date.now() - 10 * 60_000);
  expect(look()).toMatchObject({ ok: false, text: expect.stringContaining("gets nowhere, last look for messages 10 min ago") });
});

test("a chat app that was signed out is a fault only where on-call uses it", () => {
  const r = look({ apps: [{ app: "slack", connected: true, state: "signin" }, { app: "dingtalk", connected: false, state: "signin" }, { app: "wechat", connected: false, state: "unfit" }, { app: "telegram", connected: false, state: "missing" }] });
  expect(r.ok).toBe(false);
  expect(r.text).toContain("✗ Slack: not signed in, or not any more\n  Run: shikigami slack connect");
  expect(r.text).toContain("· DingTalk: not signed in");
  expect(r.text).not.toMatch(/WeChat|Telegram/);
  expect(look({ apps: [{ app: "slack", connected: true, state: "ready", unclear: true }] }).text).toContain("✗ Slack: gives no answer just now");
});

test("what the user chose themselves is said and is no fault", () => {
  side.set("trial", true);
  expect(look()).toMatchObject({ ok: true, text: expect.stringContaining("drafts only, nothing is sent\n  Run: shikigami slack oncall trial off") });
  side.set("plan", plan());
  expect(look().text).toContain("covers no chat\n  Run: shikigami slack oncall cover <name>");
  side.set("paused", { groups: [] });
  expect(look().text).toContain("paused\n  Run: shikigami oncall resume");
});

test("the AI: none, not signed in, out of reach in the keychain", () => {
  expect(look({ ais: [] }).text).toContain("Install Claude Code or Codex");
  expect(look({ ais: [{ id: "claude", name: "Claude Code", ready: false, why: "signin" }] })).toMatchObject({ ok: false, text: expect.stringContaining("Run: claude auth login") });
  expect(look({ ais: [{ ...codex, ready: false, why: "keychain" }] }).text).toContain("/oncall/codex\" codex login");
  expect(look({ ais: [{ ...codex, ready: false, why: "keychain" }], os: "win32 x64" }).text).toContain("shikigami oncall prepare");
});

test("the allowance ran out: said while the chat waits, and not for a day-old one", () => {
  const room = (at: number, status = "review") => side.set("room:D_CHAT", { own: [], status, since: at, at, turns: 0, why: "quota", target: { chat: "D_CHAT", name: "Alex Example", scope: "person", since: at } });
  room(NOW - 60_000);
  expect(look()).toMatchObject({ ok: false, text: expect.stringContaining("your AI allowance is used up") });
  room(NOW - 60_000, "delivered");
  expect(look().ok).toBe(true);
  room(NOW - 2 * 864e5);
  expect(look().ok).toBe(true);
});

test("nothing connected yet lists the ways, and one that is signed in is not asked to connect again", () => {
  side.set("plan", null);
  expect(look({ apps: [{ app: "slack", connected: false, state: "missing" }] })).toMatchObject({ ok: false, text: expect.stringContaining("shikigami telegram connect") });
  expect(look({ apps: [{ app: "slack", connected: false, state: "ready" }] }).text).not.toContain("shikigami telegram connect");
});

test("no name, chat, account or error text is in it", () => {
  side.set("error", "Slack answered: secret-error for U_ACCOUNT");
  main.set("error", "secret-error");
  side.set("room:D_CHAT", { own: [], status: "review", since: NOW, at: NOW, turns: 0, why: "net", target: { chat: "D_CHAT", name: "Alex Example", scope: "person", since: NOW } });
  const r = look({ apps: [{ app: "slack", connected: true, state: "signin", how: "secret-error" }], ais: [{ ...codex, ready: false, why: "key", lacks: "SECRET_NAME" } as never] });
  expect(r.text).not.toMatch(/secret|Alex|U_ACCOUNT|D_CHAT/i);
});

test("right after a restart it is starting, and one that is just being replaced is waited for", async () => {
  main.set("started", NOW - 3000); main.set("heartbeat", 0); main.set("lastPoll", NOW - 5 * 60_000);
  expect(look()).toMatchObject({ ok: true, text: expect.stringContaining("has just started") });
  main.set("started", NOW - 10 * 60_000); main.set("lastPoll", NOW - 11 * 60_000);
  expect(look()).toMatchObject({ ok: false, text: expect.stringContaining("gets nowhere") });
  let n = 0, slept = 0;
  const wait = async () => { slept++; };
  main.set("heartbeat", Date.now());
  expect([await runs(main, () => ++n > 4, wait), slept]).toEqual([true, 4]);
  slept = 0; main.set("heartbeat", Date.now() - 10 * 60_000);
  expect([await runs(main, () => false, wait), slept]).toEqual([false, 0]);
});

test("names the apps in which learning stands still because of the pause", () => {
  side.set("paused", { groups: [] });
  expect(look().text).not.toContain("Learning");
  main.set("know", { on: true, at: 0, total: 0, queue: [] });
  expect(look()).toMatchObject({ ok: true, text: expect.stringContaining("Reading chats to know people is paused as well: Slack\n  Run: shikigami oncall resume") });
});

test("the Rex server: since when, and in whose name, which is no fault of on-call", () => {
  const since = new Date(2026, 11, 30, 9, 5).getTime(), rex = { version: "1.0.1", since, owner: null };
  expect(look({ rex }).text).toContain("✓ Rex: server 1.0.1, running since 2026-12-30 09:05, macOS counts it as its own program");
  for (const l of LOCALES) expect(checkup(main, seen({ rex: { ...rex, owner: "shikigami" } }), l, env)).toMatchObject({ ok: true, text: expect.stringMatching(/· Rex.*1\.0\.1.*2026-12-30 09:05.*shikigami/) });
  for (const owner of ["Shikigami", "shikigami-arm64", "shikigami-x64"]) {
    const result = look({ rex: { ...rex, owner } });
    expect(result.ok).toBe(true);
    expect(result.text).toContain("wait for all sessions to end");
    expect(result.text).toContain("does not explain a slowdown");
  }
  for (const owner of [null, "?", "launchd", "not-shikigami"]) expect(look({ rex: { ...rex, owner } }).text).not.toContain("restart the Rex server");
  expect(look({ rex: "silent" })).toMatchObject({ ok: true, text: expect.stringContaining("· Rex: the server does not answer") });
});

test.if(process.platform === "darwin")("the Rex server is asked and never started", async () => {
  const dir = tempDir("rex-"), rex = join(dir, "rex");
  const fake = (does: string) => { writeFileSync(rex, '#!/bin/sh\necho "$REX_SERVER|$*" > "' + dir + '/asked"\n' + does + "\n"); chmodSync(rex, 0o755); };
  const answer = "echo '" + JSON.stringify({ pid: 42, started_at: "2026-12-30T01:05:00Z", rex_version: "1.0.1" }) + "'";
  const before = process.env.REX_SERVER;
  process.env.REX_SERVER = "tailnet://elsewhere";
  try {
    fake(answer);
    const since = Date.parse("2026-12-30T01:05:00Z");
    expect(await rexServer(rex, async (pid) => pid)).toEqual({ version: "1.0.1", since, owner: null });
    expect(readFileSync(join(dir, "asked"), "utf8")).toBe("|--autostart=false server status --json\n");
    expect(await rexServer(rex, async () => null)).toMatchObject({ owner: "?" });
    fake("exit 1"); expect(await rexServer(rex)).toBeUndefined();
    fake("exec sleep 5"); expect(await rexServer(rex, undefined, 200)).toBe("silent");
  } finally { if (before === undefined) delete process.env.REX_SERVER; else process.env.REX_SERVER = before; }
});

test("agy follows normal detection and signs in through Settings", () => {
  const ais = [{ id: "agy", name: "Antigravity CLI", ready: true }] as const;
  expect(look({ ais })).toMatchObject({ ok: true, text: expect.stringContaining("Antigravity CLI") });
  expect(look({ ais: [{ ...ais[0], ready: false, why: "signin" }] }).text).toContain("Settings");
});

test("the last errors in the app are listed without their reasons, and old ones are not", () => {
  const at = (ms: number) => new Date(NOW - ms).toISOString();
  writeFileSync(join(env.SHIKIGAMI_HOME!, "oncall", "app.log"), at(30 * 864e5) + " act:pause old x\n" + at(1_000) + " act:pp-set failed Alex Example said no\nnonsense\n" + at(500) + " confirm late\n");
  const { text, ok } = look();
  expect(ok).toBe(true); // they do not keep on-call from answering
  expect(text).toContain("What went wrong last in the app:");
  expect(text).toMatch(/ act:pp-set failed\n.* confirm late/);
  expect(text).not.toMatch(/Alex|said no|old|nonsense/);
});

test("Rex report only exposes versions, elapsed minutes and attribution categories", async () => {
  const since = Date.UTC(2026, 11, 30), clock = () => since + 125_000;
  const read = {
    mac: true, app: () => "0.47.0", macOS: () => "15.6",
    server: async () => ({ since, version: "1.2.3", owner: "Shikigami-arm64" }),
  };
  expect(await rexCheck("0.103.0", read, clock)).toEqual({
    shikigami: "0.103.0", installedApp: "0.47.0", macOS: "15.6",
    status: "responding", rex: "1.2.3", uptimeMinutes: 2, attribution: "shikigami",
  });
  const rex = { since, version: "1.2.3\nPRIVATE", owner: "/private/PRIVATE" };
  const result = await rexCheck("PRIVATE", { ...read, app: () => "v1.2-PRIVATE", macOS: () => { throw Error("PRIVATE"); }, server: async () => rex }, () => since - 1);
  expect(result).toEqual({ shikigami: null, installedApp: null, macOS: null, status: "responding", rex: null, uptimeMinutes: null, attribution: "other" });
  for (const l of LOCALES) expect(checkup(main, seen({ rex }), l, env).text).not.toContain("PRIVATE");
});

test("Rex report distinguishes a timeout, missing information and unsupported systems", async () => {
  const fail = () => { throw Error("PRIVATE"); };
  const read = { mac: true, app: fail, macOS: fail, server: async () => fail() };
  expect(await rexCheck("1.2.3", read)).toMatchObject({ status: "unavailable", attribution: "unknown", uptimeMinutes: null });
  expect(await rexCheck("1.2.3", { ...read, server: async () => "silent" as const })).toMatchObject({ status: "timeout" });
  let calls = 0;
  const unused = () => { calls++; return undefined; };
  expect(await rexCheck("1.2.3", { mac: false, server: async () => unused(), macOS: unused, app: unused })).toMatchObject({ status: "unsupported" });
  expect(calls).toBe(0);
});

test("Rex status requests no autostart and rejects malformed PIDs before attribution", async () => {
  const looked: number[] = [];
  const read = (pid: number) => readRexStatus(async (args) => {
    expect(args).toEqual(["--autostart=false", "server", "status", "--json"]);
    return { code: 0, stdout: JSON.stringify({ pid, started_at: "2026-12-30T01:05:00Z", rex_version: "1.0.1" }), stderr: "PRIVATE" };
  }, async (p) => { looked.push(p); return p; }, () => { throw Error("unexpected lookup"); });
  for (const pid of [0, -1, 0.5, 2 ** 31]) expect(await read(pid)).toBeUndefined();
  expect(await read(42)).toMatchObject({ owner: null, version: "1.0.1" });
  expect(looked).toEqual([42]);
  const other = await readRexStatus(async () => ({
    code: 0, stdout: JSON.stringify({ pid: 42, started_at: "2026-12-30T01:05:00Z", rex_version: "1.0.1" }), stderr: "",
  }), async () => 81, (pid) => pid === 81 ? "launchd" : "?");
  expect(other).toEqual({ version: "1.0.1", since: Date.parse("2026-12-30T01:05:00Z"), owner: "launchd" });
});
