// What the first pass rests on: how much of the allowance is left, how a chat is cut, and what WeChat tells. All invented.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { allowance, noteAllowance } from "../src/ai-use.ts";
import { OTHERS } from "../src/confined-others.ts";
import { partsFor, partsOf } from "../src/platforms/lark/friends.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { WechatApi } from "../src/platforms/oncall-wechat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();
// Whether this computer's WeChat is closed for maintenance just now is none of the tests' business.
const home = process.env.HOME;
beforeAll(() => { process.env.HOME = tempDir("first-pass-home-"); });
afterAll(() => { if (home === undefined) delete process.env.HOME; else process.env.HOME = home; });

test("Claude says how much of the allowance is used, until it is full again", () => {
  const at = Date.now(), until = Math.floor(at / 1000) + 3600, say = (utilization: number) => OTHERS.claude.read(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { utilization, resetsAt: until }, five_hour: { utilization: 0.1, resetsAt: until - 60 } } } })).allowance;
  expect(say(0.92)).toEqual({ used: 0.92, until: until * 1000 });
  const env = { ...process.env, HOME: tempDir("allowance-"), SHIKIGAMI_HOME: tempDir("allowance-home-") };
  expect(allowance(env, "claude", at)).toBeUndefined();
  noteAllowance(env, "claude", say(0.92));
  expect([allowance(env, "claude", at)?.used, allowance(env, "codex", at), allowance(env, "claude", until * 1000 + 1)]).toEqual([0.92, undefined, undefined]);
});
test("a short chat is one question however many the days, and a long one has its first and its last lines", () => {
  const rows = (n: number, size: number) => Array.from({ length: n }, (_, i) => ({ message_id: "m" + i, content: i + " " + "a".repeat(size) }) as LarkMessage);
  expect([1, 5, 12, 25, 45].map(partsFor)).toEqual([1, 2, 3, 4, 5]);
  expect(partsOf(rows(100, 10), 5)).toHaveLength(1);
  const long = partsOf(rows(1000, 200), 3);
  expect([long.length, long[0]![0]!.m.message_id, long[2]!.at(-1)!.m.message_id]).toEqual([3, "m999", "m0"]);
  expect(partsOf(rows(1000, 200), 1)[0]!.at(-1)!.m.message_id).toBe("m0");
});
test("WeChat tells what was said, once for the time asked about, and that some of it cannot be opened", async () => {
  const calls: string[][] = [], out = (rows: object[], stderr = "") => ({ code: 0, stdout: JSON.stringify(rows), stderr });
  const row = (id: string, kind: string, media?: object) => ({ server_id: id, create_time: 100, message_kind: kind, display_text: "x", sender_wxid: "wxid_lin", ...(media ? { media } : {}) });
  const api = new WechatApi("/bin/false", async (args) => { calls.push([...args]); return args.includes("--since") ? out([row("1", "audio", { transcript: "周日看展", transcript_status: "cached" }), row("2", "audio", {}), row("3", "text")]) : out([row("3", "text")], '[history] meta: {"unavailable_shards":["message_3.db"]}'); }, () => ({ expected_account: "wxid_me" }));
  api.owner = "wxid_me";
  await api.aside(async () => {
    expect(await api.spoken("wxid_lin", 100_000, 101_000)).toEqual(new Map([["1", "周日看展"]]));
    expect((await api.past("wxid_lin", 5000) as { partial?: true }).partial).toBe(true);
  });
  expect(calls[0]).not.toContain("--no-transcribe");
  expect(calls[1]).toContain("--no-transcribe");
});
test("a slow WeChat is read in smaller pieces, and nothing is lost or twice", async () => {
  const now = Math.floor(Date.now() / 1000), all = Array.from({ length: 1300 }, (_, i) => ({ server_id: String(i), create_time: now - 60 - i * 3600 - (i > 900 ? 60 * 86_400 : 0), message_kind: "text", display_text: "第" + i + "句", sender_wxid: "wxid_lin" }));
  let slow = 0; const sizes: number[] = [], of = (args: readonly string[], k: string) => { const i = args.indexOf(k); return i < 0 ? undefined : Number(args[i + 1]); };
  const api = new WechatApi("/bin/false", async (args) => {
    const n = of(args, "-n")!, since = of(args, "--since") ?? 0, until = of(args, "--until") ?? Infinity;
    expect(args).toContain("--no-images");
    if (n > 60) { slow++; return { code: null, stdout: "", stderr: "" }; }
    sizes.push(n);
    return { code: 0, stdout: JSON.stringify(all.filter((r) => r.create_time >= since && r.create_time < until).slice(0, n)), stderr: "" };
  }, () => ({ expected_account: "wxid_me" }));
  api.owner = "wxid_me";
  const got = await api.aside(() => api.past("wxid_lin", 5000));
  expect([got.length, new Set(got.map((m) => m.message_id)).size, slow, Math.max(...sizes)]).toEqual([1300, 1300, 2, 55]);
  // One that is slow however little is asked for makes all of them wait. It is not taken for a chat that cannot be read.
  const dead = new WechatApi("/bin/false", async () => ({ code: null, stdout: "", stderr: "" }), () => ({ expected_account: "wxid_me" }));
  dead.owner = "wxid_me";
  expect(await dead.aside(() => dead.past("wxid_lin", 5000)).catch((e) => (e as { later?: boolean }).later)).toBe(true);
});
