// What the first pass rests on: how much of the allowance is left, how a chat is cut, and what WeChat tells. All invented.
import { expect, test } from "bun:test";
import { nearlyUsed, noteAllowance } from "../src/ai-use.ts";
import { OTHERS } from "../src/confined-others.ts";
import { partsFor, partsOf } from "../src/platforms/lark/friends.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { WechatApi } from "../src/platforms/oncall-wechat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("Claude says how much of the allowance is used, and little left is left to the user", () => {
  const at = Date.now(), until = Math.floor(at / 1000) + 3600, say = (utilization: number) => OTHERS.claude.read(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { utilization, resetsAt: until }, five_hour: { utilization: 0.1, resetsAt: until - 60 } } } })).allowance;
  expect(say(0.92)).toEqual({ used: 0.92, until: until * 1000 });
  const env = { ...process.env, HOME: tempDir("allowance-"), SHIKIGAMI_HOME: tempDir("allowance-home-") };
  expect(nearlyUsed(env, "claude", at)).toBeUndefined();
  noteAllowance(env, "claude", say(0.5));
  expect(nearlyUsed(env, "claude", at)).toBeUndefined();
  noteAllowance(env, "claude", say(0.92));
  expect([nearlyUsed(env, "claude", at), nearlyUsed(env, "codex", at), nearlyUsed(env, "claude", until * 1000 + 1)]).toEqual([until * 1000, undefined, undefined]);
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
