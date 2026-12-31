import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { carry, givingOf, givings, lookAtGivings, note, openFor, type Giving } from "../src/platforms/give.ts";
import { AppSession, PROTOCOL, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { move } from "../src/platforms/lark/people.ts";
import { trace } from "../src/platforms/trace.ts";
import { registerWatch, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: 1 };
const before = process.env.OCS_HOME, home = process.env.SHIKIGAMI_HOME;
let desk: Desk, s: AppSession, now: number, went: string[], fails: string, tabs: Record<string, object>;
type Live = { id: string; name: string; busy: boolean; keys: string[] };
const live = (...busy: string[]) => { (s as unknown as { live: Live[] }).live = ["claude-a", "claude-b"].map((id) => ({ id, name: id, busy: busy.includes(id), keys: [id] })); };
beforeEach(async () => {
  process.env.OCS_HOME = tempDir("give-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("give-home-");
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.get = async () => { throw Error("offline"); }; // never the real account
  desk = new Desk(api, tempDir("give-"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] } satisfies Plan);
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  now = Date.now(); went = []; fails = ""; tabs = {};
  const done = async (line: string) => { if (fails) throw Error(fails); went.push(line); };
  s = new AppSession(desk, { now: () => now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => tabs, hasRex: () => true, sessions: () => ({}),
    give: { host: async (app: string, chat: string, to: string | null) => { await done(app + " " + chat + " > " + to); return { from: null }; }, matter: async (app: string, id: string, to: string) => { await done(app + " " + id + " > " + to); return { from: "" }; },
      open: { start: async () => ({ error: "no" }), live: async () => new Map() } } } as unknown as Deps);
  live();
});
afterEach(() => { desk.db.close(); for (const [k, v] of [["OCS_HOME", before], ["SHIKIGAMI_HOME", home]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const send = (x: object) => s.handle(JSON.stringify({ id: 1, ...x })) as Promise<any>;
const act = (what: string, id: string, to = "", more: object = {}) => send({ do: "act", act: { do: what, app: "lark", id, text: to, ...more } });
const chat = (id = "oc_lin") => (s.state() as any).chats.find((c: { id: string }) => c.id === id);
/** A session has the whole chat. */
const hold = (owner: string) => updateState(process.env, (x) => { x.watches.push({ id: "om_said00001", chat: "oc_lin", as: "user", owner, created: now, expires: now + 9e8, replies: [], p2p: true, sole: { name: "小林", since: now } } as never); });
const thing = (id: string, owner: string) => updateState(process.env, (x) => { x.things = { ...x.things, [id]: { id, chat: "oc_lin", owner, title: "登录超时", since: now, at: now, waits: "them", asked: "Wi-Fi 试了吗？" } }; });

test("a chat of on-call goes to a session, and the answer says how to undo it", async () => {
  expect(chat()).toMatchObject({ by: "oncall" });
  expect((await act("mv-host", "oc_lin", "claude-a")).ok).toEqual({ from: "oncall" });
  expect(went).toEqual(["lark oc_lin > claude-a"]);
  hold("claude-a");
  expect(chat()).toMatchObject({ by: "claude-a" });
  expect((await act("mv-host", "oc_lin", "oncall")).ok).toEqual({ from: "claude-a" });
  expect(went.at(-1)).toBe("lark oc_lin > null");
});

test("only to a session that runs, only for a chat that is known, and what went wrong is said", async () => {
  expect(await act("mv-host", "oc_lin", "claude-z")).toMatchObject({ error: "gone" });
  expect(await act("mv-host", "oc_nobody", "claude-a")).toMatchObject({ error: "gone" });
  fails = "没能告诉那个会话，已经退回原样。";
  expect(await act("mv-host", "oc_lin", "claude-a")).toMatchObject({ error: "unclear", message: fails });
  desk.set("plan", { ...desk.plan(), excluded: ["oc_lin"], exceptions: { oc_lin: { ...lin, byUser: true } } });
  fails = "";
  expect(await act("mv-host", "oc_lin", "claude-a")).toMatchObject({ error: "failed" });
  expect(went).toEqual([]);
});

test("a session at work finishes first; the user can go ahead or leave it", async () => {
  hold("claude-a"); live("claude-a");
  expect((await act("mv-host", "oc_lin", "claude-b")).ok).toEqual({ from: "claude-a", later: true });
  expect(went).toEqual([]);
  expect(chat()).toMatchObject({ by: "claude-a", giving: { to: "claude-b", state: "after" } });
  await act("mv-no", "oc_lin");
  expect(chat().giving).toBeUndefined();
  await act("mv-host", "oc_lin", "claude-b");
  expect((await act("mv-now", "oc_lin")).ok).toEqual({ from: "claude-a" });
  expect(went).toEqual(["lark oc_lin > claude-b"]);
  expect(await act("mv-now", "oc_lin")).toMatchObject({ error: "gone" });
});

test("the service goes on once that session is done, once, and says what went wrong", async () => {
  const g: Giving = { kind: "host", app: "lark", chat: "oc_lin", id: "oc_lin", to: "claude-b", from: "claude-a", state: "after", at: now }, move = async (x: Giving) => { went.push(x.to); };
  note(desk, g);
  await lookAtGivings(desk, async () => undefined, move);
  await lookAtGivings(desk, async () => (o) => o === "claude-a", move);
  expect(went).toEqual([]);
  await lookAtGivings(desk, async () => () => false, move);
  await lookAtGivings(desk, async () => () => false, move);
  expect(went).toEqual(["claude-b"]);
  await carry(desk, g, async () => { throw Error("没有改动"); });
  expect(chat().giving).toEqual({ to: "claude-b", state: "trouble", why: "没有改动" });
  expect(givings(desk, now + 2 * 3_600_000)).toEqual([]);
});

test("a matter goes by its id, and a phone gets no words of it", async () => {
  thing("t1", "claude-a");
  await send({ do: "hello", protocol: PROTOCOL, people: true });
  expect(chat()).toMatchObject({ by: "oncall", things: [{ id: "t1", session: "claude-a", waits: "them", title: "登录超时", asked: "Wi-Fi 试了吗？" }] });
  expect((await act("mv-thing", "t1", "claude-b")).ok).toEqual({ from: "claude-a" });
  expect(went).toEqual(["lark t1 > claude-b"]);
  expect(await act("mv-thing", "t9", "claude-b")).toMatchObject({ error: "gone" });
  expect(await act("mv-thing", "t1", "oncall")).toMatchObject({ error: "gone" });
  await send({ do: "hello", protocol: PROTOCOL });
  expect(JSON.stringify(s.state())).not.toMatch(/登录超时|Wi-Fi/);
  expect(chat().things).toMatchObject([{ id: "t1", session: "claude-a" }]);
});

test("back to on-call where that does not cover the chat asks first, and only the yes changes something", async () => {
  desk.set("plan", { ...desk.plan(), targets: {} });
  hold("claude-a");
  const got = await act("mv-host", "oc_lin", "oncall");
  expect(got.ask).toMatchObject({ why: "cover" });
  expect(went).toEqual([]);
  expect((await send({ do: "confirm", question: got.ask.question })).error).toBeUndefined();
  expect(went).toEqual(["lark oc_lin > null"]);
  expect(desk.plan().targets.oc_lin).toMatchObject({ chat: "oc_lin" });
});

test("a chat from private life asks before a session gets it", async () => {
  move(desk, "ou_lin", "life");
  const got = await act("mv-host", "oc_lin", "claude-a");
  expect(got.ask).toMatchObject({ why: "life" });
  expect(went).toEqual([]);
  await send({ do: "confirm", question: got.ask.question });
  expect(went).toEqual(["lark oc_lin > claude-a"]);
});

test("a new session: opened where no question comes, waited for, and nothing changes without it", async () => {
  const live = new Map<string, string>(), open = { start: async (_t: string, _k: string, dir: string) => { went.push(dir); live.set("claude-n", "claude-n"); return { address: "claude-n" }; }, live: async () => live, sleep: async () => {} };
  expect(await openFor("小林", ["/a", "/b"], "zh", open, (d) => d === "/b")).toBe("claude-n");
  expect(went).toEqual(["/b"]);
  expect(openFor("小林", ["/a"], "zh", open, () => false)).rejects.toThrow("信不信任");
  let t = 0;
  expect(openFor("小林", ["/a"], "zh", { ...open, live: async () => new Map(), now: () => (t += 50_000) }, () => true)).rejects.toThrow("没有开起来");
  went = [];
  expect((await act("mv-host", "oc_lin", "new")).ok).toEqual({ from: "oncall", later: true });
  for (let i = 0; i < 50 && chat().giving?.state === "opening"; i++) await Bun.sleep(10);
  expect(chat()).toMatchObject({ by: "oncall", giving: { to: "new", state: "trouble" } });
  expect(went).toEqual([]);
});

test("a closed session keeps its chat while it can be opened again; else on-call has it, or nobody", async () => {
  hold("claude-c");
  tabs = { "claude-c": { gone: true, start: { cwd: "/w/login", args: [], id: "c0000000-0000-4000-8000-000000000000" } } };
  expect(chat()).toMatchObject({ by: "claude-c", session: "closed" });
  tabs = {};
  expect(chat()).toMatchObject({ by: "oncall" });
  desk.set("plan", { ...desk.plan(), targets: {} });
  expect(chat().by).toBeUndefined();
});

test("a newer completed chat outcome hides a stale host handoff error without deleting its history", async () => {
  const other: Target = { chat: "oc_other", scope: "group", name: "Ops Group", since: 1 };
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin, oc_other: other }, excluded: [] } satisfies Plan);
  const hostTrouble = (at: number, why = "Handoff failed"): Giving => ({ kind: "host", app: "lark", chat: "oc_lin", id: "oc_lin", to: "new", from: "", state: "trouble", why, at });

  // 1. Newer quiet outcome hides stale handoff error, while keeping underlying history intact.
  note(desk, hostTrouble(now));
  expect(chat().giving).toEqual({ to: "new", state: "trouble", why: "Handoff failed" });
  trace(desk, "oc_lin", "silent", undefined, ["om_1"], "No reply needed", undefined, now + 1_000);
  expect(chat().giving).toBeUndefined();
  expect(chat().ending).toMatchObject({ is: "quiet" });
  expect(givingOf(desk, { kind: "host", app: "lark", id: "oc_lin" })).toMatchObject({ state: "trouble", why: "Handoff failed" });
  expect(givings(desk, now + 1_000)).toHaveLength(1);

  // 2. Newer sent, you, and trouble outcomes also hide stale handoff error (and preserve phone privacy: no note text).
  trace(desk, "oc_lin", "delivered", undefined, ["om_2"], undefined, "om_sent_2", now + 2_000);
  expect(chat().giving).toBeUndefined();
  expect(chat().ending).toMatchObject({ is: "sent" });
  expect(Object.keys(chat().ending)).toEqual(["is", "at"]);

  trace(desk, "oc_lin", "silent", "open", ["om_2b"], "Needs confirmation", undefined, now + 2_200);
  expect(chat().giving).toBeUndefined();
  expect(chat().ending).toMatchObject({ is: "you" });

  trace(desk, "oc_lin", "unread", "run", ["om_2c"], undefined, undefined, now + 2_400);
  expect(chat().giving).toBeUndefined();
  expect(chat().ending).toMatchObject({ is: "trouble" });

  // Once hidden by a newer completed outcome, subsequent in-progress or handoff traces must not resurrect the stale error.
  trace(desk, "oc_lin", "starting", undefined, ["om_2d"], undefined, undefined, now + 2_600);
  expect(chat().giving).toBeUndefined();
  trace(desk, "oc_lin", "handoff", undefined, ["om_2e"], undefined, undefined, now + 2_800);
  expect(chat().giving).toBeUndefined();

  // 3. Outcome on another chat does not hide current chat's handoff error.
  note(desk, hostTrouble(now + 3_000, "Still failing"));
  trace(desk, "oc_other", "delivered", undefined, ["om_other"], undefined, "om_sent_other", now + 4_000);
  expect(chat("oc_lin").giving).toEqual({ to: "new", state: "trouble", why: "Still failing" });

  // 4. In-progress outcomes (starting -> write, changed -> again, waiting -> later) do not override the error.
  for (const [idx, status] of (["starting", "changed", "waiting"] as const).entries()) {
    trace(desk, "oc_lin", status, undefined, ["om_3_" + idx], undefined, undefined, now + 5_000 + idx * 100);
    expect(chat("oc_lin").giving).toEqual({ to: "new", state: "trouble", why: "Still failing" });
  }

  // 5. Same-timestamp or newer handoff failure is retained.
  trace(desk, "oc_lin", "delivered", undefined, ["om_4"], undefined, "om_sent_4", now + 6_000);
  note(desk, hostTrouble(now + 6_000, "Same-time error"));
  expect(chat("oc_lin").giving).toEqual({ to: "new", state: "trouble", why: "Same-time error" });
  note(desk, hostTrouble(now + 7_000, "Newer error"));
  expect(chat("oc_lin").giving).toEqual({ to: "new", state: "trouble", why: "Newer error" });

  // 6. Active handoff states (opening, after) are never hidden by a newer outcome.
  trace(desk, "oc_lin", "delivered", undefined, ["om_5"], undefined, "om_sent_5", now + 10_000);
  for (const state of ["opening", "after"] as const) {
    note(desk, { kind: "host", app: "lark", chat: "oc_lin", id: "oc_lin", to: "claude-b", from: "claude-a", state, at: now + 8_000 });
    expect(chat("oc_lin").giving).toEqual({ to: "claude-b", state });
  }

  // 7. Matter (thing) handoff trouble is unaffected by a newer chat-level outcome.
  thing("t1", "claude-a");
  note(desk, { kind: "thing", app: "lark", chat: "oc_lin", id: "t1", to: "claude-b", from: "claude-a", state: "trouble", why: "Matter failed", at: now + 8_000 });
  expect(chat("oc_lin").things).toMatchObject([{ id: "t1", giving: { to: "claude-b", state: "trouble", why: "Matter failed" } }]);
});

test("async handoff failure records failure time rather than start time so it is not hidden by an earlier reply", async () => {
  const g: Giving = { kind: "host", app: "lark", chat: "oc_lin", id: "oc_lin", to: "new", from: "", state: "opening", at: now };
  note(desk, g);
  let clock = now;
  const move = async () => {
    clock += 1_000;
    trace(desk, "oc_lin", "delivered", undefined, ["om_mid"], undefined, "om_sent_mid", clock);
    clock += 1_000;
    throw Error("Async handoff failed");
  };
  await carry(desk, g, move, () => clock);
  now = clock;
  expect(givingOf(desk, { kind: "host", app: "lark", id: "oc_lin" })).toMatchObject({ state: "trouble", why: "Async handoff failed", at: clock });
  expect(chat("oc_lin").giving).toEqual({ to: "new", state: "trouble", why: "Async handoff failed" });

  // lookAtGivings also forwards the clock function to carry().
  const queued: Giving = { kind: "host", app: "lark", chat: "oc_lin", id: "oc_lin", to: "claude-b", from: "claude-a", state: "after", at: clock };
  note(desk, queued);
  await lookAtGivings(desk, async () => () => false, async () => {
    clock += 1_000;
    trace(desk, "oc_lin", "delivered", undefined, ["om_mid_2"], undefined, "om_sent_mid_2", clock);
    clock += 1_000;
    throw Error("Queued handoff failed");
  }, () => clock);
  now = clock;
  expect(givingOf(desk, { kind: "host", app: "lark", id: "oc_lin" })).toMatchObject({ state: "trouble", why: "Queued handoff failed", at: clock });
  expect(chat("oc_lin").giving).toEqual({ to: "claude-b", state: "trouble", why: "Queued handoff failed" });
});

test("openFor passes only the directory argument to its trust callback", async () => {
  const seen: unknown[][] = [];
  const started: string[] = [];
  const live = new Map<string, string>();
  const open = {
    start: async (_t: string, _k: string, dir: string) => {
      started.push(dir);
      live.set("claude-n", "claude-n");
      return { address: "claude-n" };
    },
    live: async () => live,
    sleep: async () => {},
  };
  const check = (...args: unknown[]): boolean => {
    seen.push(args);
    const [dir, home = "/mock/home"] = args;
    if (typeof home !== "string") throw new TypeError('The "paths[0]" property must be of type string, got ' + typeof home);
    return dir === "/candidate/trusted-first";
  };

  const addr = await openFor(
    "小林",
    ["/candidate/untrusted", "/candidate/trusted-first", "/candidate/trusted-second"],
    "zh",
    open,
    check as unknown as (dir: string) => boolean,
  );
  expect(addr).toBe("claude-n");
  expect(started).toEqual(["/candidate/trusted-first"]);
  expect(seen).toEqual([["/candidate/untrusted"], ["/candidate/trusted-first"]]);
});

test("openFor with default trusted() selects the first trusted directory and rejects when none is trusted", async () => {
  const testHome = homedir();
  // Guard against ever touching a real user home if preload.ts was bypassed.
  const tmpRoots = [tmpdir(), realpathSync(tmpdir())];
  expect(tmpRoots.some((t) => testHome.startsWith(t))).toBe(true);

  const config = join(testHome, ".claude.json");
  const prior = existsSync(config) ? readFileSync(config) : null;
  const root = realpathSync(tempDir("give-trust-"));
  const untrusted = join(root, "untrusted");
  const trustedFirst = join(root, "trusted-first");
  const trustedSecond = join(root, "trusted-second");
  mkdirSync(untrusted, { recursive: true });
  mkdirSync(trustedFirst, { recursive: true });
  mkdirSync(trustedSecond, { recursive: true });

  const started: string[] = [];
  const live = new Map<string, string>();
  const open = {
    start: async (_t: string, _k: string, dir: string) => {
      started.push(dir);
      live.set("claude-n", "claude-n");
      return { address: "claude-n" };
    },
    live: async () => live,
    sleep: async () => {},
  };

  let rev = 0;
  const writeTrustConfig = (projects: Record<string, { hasTrustDialogAccepted: boolean }>) => {
    rev += 1;
    writeFileSync(config, JSON.stringify({ rev: "x".repeat(rev), projects }));
    const stamp = new Date(Date.now() + rev * 2_000);
    utimesSync(config, stamp, stamp);
  };

  try {
    writeTrustConfig({
      [trustedFirst]: { hasTrustDialogAccepted: true },
      [trustedSecond]: { hasTrustDialogAccepted: true },
    });

    expect(await openFor("小林", [untrusted, trustedFirst, trustedSecond], "zh", open)).toBe("claude-n");
    expect(started).toEqual([trustedFirst]);

    started.length = 0;
    writeTrustConfig({});
    await expect(openFor("小林", [untrusted, trustedFirst], "zh", open)).rejects.toThrow("信不信任");
    await expect(openFor("Lin", [untrusted], "en", open)).rejects.toThrow("trust the folder");
    expect(started).toEqual([]);
  } finally {
    if (prior === null) rmSync(config, { force: true });
    else writeFileSync(config, prior);
  }
});
