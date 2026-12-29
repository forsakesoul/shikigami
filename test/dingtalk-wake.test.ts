// Waking on DingTalk replies: sends that can be repeated, the badge, whose message it is, and events as a doorbell.
// Fakes only. What a real account does is listed in docs/platforms.md.
import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { setMark } from "../src/mark.ts";
import { selfIds, send } from "../src/platforms/dingtalk/cli.ts";
import { DINGTALK_CHAT } from "../src/platforms/dingtalk/chat.ts";
import { ANY, listenDingtalk, sourceId } from "../src/platforms/dingtalk/events.ts";
import type { CliResult } from "../src/platforms/types.ts";
import { pause } from "../src/wake-cli.ts";
import { pollOnce, registerWatch, updateState, type PollDeps, type Watch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const CHAT = "cidAbCdEf0123456789==", GROUP = "cidGroup0123456789==", ME = "0123456789", OPEN = "openMe0001";
const ok = (x: unknown): CliResult => ({ code: 0, stdout: JSON.stringify(x), stderr: "" });
const value = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1];
async function quietly<T>(work: () => Promise<T>): Promise<{ got: T; said: string }> {
  const error = console.error, write = process.stdout.write, code = process.exitCode;
  let said = "";
  console.error = (...x: unknown[]) => { said += x.join(" ") + "\n"; };
  process.stdout.write = (() => true) as typeof process.stdout.write;
  try { return { got: await work(), said }; } finally { console.error = error; process.stdout.write = write; process.exitCode = code ?? 0; }
}
const said = async (work: () => Promise<unknown>) => { const error = console.error, lines: string[] = []; const r = await quietly(async () => { const inner = console.error; console.error = (...x: unknown[]) => { lines.push(x.join(" ")); inner(...x); }; return work(); }); console.error = error; return { got: r.got, text: lines.join("\n") }; };

test("a send carries a key and the badge follows the setting for AI messages", async () => {
  const env = { OCS_HOME: tempDir("ding-send-") }, calls: string[][] = [];
  const run = async (args: readonly string[]) => { calls.push([...args]); return ok({ openMessageId: "msgSent0001", openConversationId: CHAT }); };
  const go = (...extra: string[]) => quietly(() => send(run, "send", ["--group", CHAT, "--text", "hi", ...extra, "--yes"], "en", env));
  expect((await go()).got).toMatchObject({ id: "msgSent0001", chat: CHAT });
  await go();
  expect(calls[0]).toContain("--ai-tag=false");
  const keys = calls.map((c) => value(c, "--uuid"));
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).not.toBe(keys[0]);
  // The user's setting decides, not the session.
  await go("--ai-tag=true", "--uuid", "mine");
  expect(calls[2]!.filter((a) => a.startsWith("--ai-tag"))).toEqual(["--ai-tag=false"]);
  expect(calls[2]!.filter((a) => a === "--uuid")).toHaveLength(1);
  setMark("all", [], true, env);
  await go("--idempotency-key=k");
  expect(calls[3]).toContain("--ai-tag=true");
  expect(calls[3]).not.toContain("--uuid");
  expect(value(calls[3]!, "--text")).toBe("[sent by AI] hi");
});

test("a send without an answer is not called failed, and says how to repeat it safely", async () => {
  const env = { OCS_HOME: tempDir("ding-send-") };
  const lost = await said(() => send(async () => ({ code: null, stdout: "", stderr: "" }), "send", ["--group", CHAT, "--text", "hi", "--uuid", "k1"], "en", env));
  expect(lost.got).toBeNull();
  expect(lost.text).toContain("may have been sent");
  expect(lost.text).toContain("--uuid k1");
  const refused = await said(() => send(async () => ({ code: 3, stdout: JSON.stringify({ error: { category: "validation", reason: "confirmation_required" } }), stderr: "" }), "send", ["--group", CHAT, "--text", "hi"], "en", env));
  expect(refused.text).toContain("nothing was registered");
  expect(refused.text).not.toContain("--uuid");
});

test("our own id comes from a message we sent, else from the directory entry of exactly this user", async () => {
  const env = { OCS_HOME: tempDir("ding-self-") }, asked: string[] = [];
  let people: unknown[] = [{ userId: "77", openDingTalkId: "openOther" }, { userId: ME, openDingTalkId: OPEN }];
  const run = async (args: readonly string[]) => {
    const key = args.slice(0, 3).join(" ");
    asked.push(key);
    if (key === "contact user get-self") return ok({ result: { userId: ME, orgUserName: "Me" } });
    if (key === "contact user search") return ok({ result: people });
    if (key === "chat +messages-mget --msg-ids") return ok({ messages: [{ messageId: "msgSent0001", conversationId: CHAT, senderId: OPEN }, { messageId: "msgOther001", conversationId: CHAT, senderId: "openOther" }] });
    return ok({ openMessageId: "msgSent0001", openConversationId: CHAT });
  };
  expect((await quietly(() => selfIds(run, env))).got).toEqual({ user: [ME, OPEN], open: true });
  // Somebody of the same name is not the user.
  people = [{ userId: "77", openDingTalkId: "openOther" }];
  expect((await quietly(() => selfIds(run, env))).got).toEqual({ user: [ME] });
  await quietly(() => send(run, "send", ["--group", CHAT, "--text", "hi"], "en", env));
  asked.length = 0;
  expect((await quietly(() => selfIds(run, env))).got).toEqual({ user: [ME, OPEN], open: true });
  expect(asked).not.toContain("contact user search");
});

/** Stands in for `dws event +listen-im`. */
function fakeStreams() {
  const all: { args: string[]; env: NodeJS.ProcessEnv; child: EventEmitter & { stdin: PassThrough; stdout: PassThrough; stderr: PassThrough; exitCode: number | null; kill: (s: string) => void }; signals: string[] }[] = [];
  const start = ((_bin: string, args: string[], o: { env: NodeJS.ProcessEnv }) => {
    const signals: string[] = [];
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null as number | null, kill: (s: string) => { signals.push(s); child.exitCode = 0; child.emit("close", 0); } });
    all.push({ args, env: o.env, child, signals });
    return child;
  }) as never;
  return { all, start };
}
const w = (chat: string, p2p: boolean, created = 0) => ({ chat, p2p, created, as: "user" }) as Watch;
const tick = () => new Promise((r) => setTimeout(r, 5));

test("listening to everybody: an event of any chat counts, for the account that was named", async () => {
  const f = fakeStreams();
  let now = 1_000_000;
  const ears = listenDingtalk({ bin: "/x/dws", env: {}, profile: "corp:me", log: () => {}, ring: () => {}, now: () => now, start: f.start });
  ears.follow([], true);
  expect(f.all.map((s) => s.args.slice(2))).toEqual([["--kind", "all-direct", "--profile", "corp:me"]]);
  f.all[0]!.child.stderr.write("[event] ready event_key=x\n");
  await tick();
  expect(ears.rest(ANY, now)).toBeTrue();
  now += 10_000;
  f.all[0]!.child.stdout.write(JSON.stringify({ data: { conversation_id: GROUP } }) + "\n");
  await tick();
  expect(ears.rest(ANY, now)).toBeFalse();
  await ears.stop();
  expect(f.all[0]!.signals).toEqual(["SIGTERM"]);
});

test("an event only rings; a covered chat rests until one comes, for a minute at most", async () => {
  const f = fakeStreams(), logs: string[] = [];
  let now = 1_000_000, rings = 0;
  const ears = listenDingtalk({ bin: "/x/dws", env: {}, log: (l) => logs.push(l), ring: () => { rings++; }, now: () => now, start: f.start });
  ears.follow([w(CHAT, true), w(GROUP, false)]);
  expect(f.all.map((s) => s.args.slice(2))).toEqual([["--kind", "all-direct"], ["--kind", "group", "--chat-id", GROUP]]);
  expect(f.all[0]!.env.DWS_STREAM_SOURCE_ID).toBe(sourceId());
  expect(ears.rest(CHAT, now)).not.toBeTrue(); // not ready yet
  f.all[0]!.child.stderr.write("[event] ready event_key=x\n");
  await tick();
  expect(ears.rest(CHAT, now - 1)).not.toBeTrue(); // what came before the stream began is unknown
  expect(ears.rest(CHAT, now)).toBeTrue();
  expect(ears.rest(GROUP, now)).not.toBeTrue(); // its own stream is not ready
  const read = now;
  now += 30_000;
  expect(ears.rest(CHAT, read)).toBeTrue();
  f.all[0]!.child.stdout.write(JSON.stringify({ conversation_id: "cidSomebodyElse==", content: "private" }) + "\n" + JSON.stringify({ conversation_id: CHAT, content: "secret" }).slice(0, 20));
  await tick();
  expect(ears.rest(CHAT, read)).toBeTrue();
  f.all[0]!.child.stdout.write(JSON.stringify({ conversation_id: CHAT, content: "secret" }).slice(20) + "\n");
  await tick();
  expect(ears.rest(CHAT, read)).not.toBeTrue();
  expect(ears.rest(CHAT, now + 1000)).toBe(false); // the history may lag behind the event
  await new Promise((r) => setTimeout(r, 600));
  expect(rings).toBe(1);
  now += 10_000;
  expect(ears.rest(CHAT, now)).toBeTrue();
  now += 60_000;
  expect(ears.rest(CHAT, now - 60_000)).not.toBeTrue();
  expect(logs.join()).not.toMatch(/secret|private/);
  await ears.stop();
  expect(f.all.map((s) => s.signals)).toEqual([["SIGTERM"], ["SIGTERM"]]);
});

test("a stream that ends is opened again later, and later still when it never worked", () => {
  const f = fakeStreams();
  let now = 0;
  const ears = listenDingtalk({ bin: "/x/dws", env: { DWS_STREAM_SOURCE_ID: "mine" }, log: () => {}, ring: () => {}, now: () => now, start: f.start });
  const at = (ms: number) => { now = ms; ears.follow([w(CHAT, true)]); return f.all.length; };
  expect(at(0)).toBe(1);
  expect(f.all[0]!.env.DWS_STREAM_SOURCE_ID).toBe("mine");
  f.all[0]!.child.emit("close", 1);
  expect(ears.rest(CHAT, 0)).not.toBeTrue();
  expect([at(59_000), at(60_000)]).toEqual([1, 2]);
  f.all[1]!.child.emit("close", 1);
  expect([at(300_000), at(360_000)]).toEqual([2, 3]);
  // Nothing is watched any more.
  ears.follow([]);
  expect(f.all[2]!.signals).toEqual(["SIGTERM"]);
});

test("the poller leaves a resting chat out, reads it when it rings, and reads it for a new watch", async () => {
  const env = { OCS_HOME: tempDir("ding-poll-") };
  let now = Date.parse("2026-12-01T02:00:00Z"), reads = 0, rests: boolean | undefined = true;
  const deps: PollDeps = {
    env, platform: DINGTALK_CHAT, now: () => now, log: () => {}, selfIds: { user: [OPEN] }, deliver: async () => 0, rest: () => rests,
    text: { replied: () => "", replyHint: "", quoted: "", onlyLark: "", stop: () => "", ended: "" },
    run: async (args) => {
      const key = args.slice(0, 2).join(" ");
      if (key === "chat +chat-messages") reads++;
      return key === "chat conversation-info" ? ok({ singleChat: true }) : ok({ messages: [] });
    },
  };
  const add = (id: string) => registerWatch({ id, chat: CHAT, as: "user", owner: "claude-0a1b2c3d", ttlMs: 3_600_000, chatWide: false, position: now }, env, now, DINGTALK_CHAT);
  add("msgSent0001");
  await pollOnce(deps);
  expect(reads).toBe(1);
  now += 5000; await pollOnce(deps);
  expect(reads).toBe(1);
  rests = false; await pollOnce(deps);
  expect(reads).toBe(2);
  rests = true; now += 5000; add("msgSent0002"); now += 1; await pollOnce(deps);
  expect(reads).toBe(3);
  updateState(env, DINGTALK_CHAT, (s) => { s.watches[0]!.thread = "thread0001"; });
  now += 5000; await pollOnce(deps);
  expect(reads).toBe(4); // events do not tell about threads
  // Quiet for hours and read a moment ago: news is read all the same.
  updateState(env, DINGTALK_CHAT, (s) => { s.watches[0]!.thread = null; s.watches = s.watches.map((x) => ({ ...x, expires: now + 1e9 })); });
  now += 3 * 3_600_000; rests = undefined; await pollOnce(deps);
  expect(reads).toBe(5);
  now += 1000; await pollOnce(deps);
  expect(reads).toBe(5);
  rests = false; await pollOnce(deps);
  expect(reads).toBe(6);
});

test("\"too often\" from DingTalk makes the poller wait", () => {
  expect(pause(20, 0, ["api: 操作频繁，请稍后再试"])).toBe(60_000);
  expect(pause(20, 0, ["430104: x"])).toBe(60_000);
});
