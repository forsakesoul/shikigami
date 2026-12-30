// A chat app that cannot be read: who hears of it, how often, and what a command that failed says.
import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CUT_MS, outageHint, outageRound, WELL_MS } from "../src/outage.ts";
import { TELEGRAM_CHAT } from "../src/platforms/telegram/chat.ts";
import { WECHAT_CHAT } from "../src/platforms/wechat/chat.ts";
import { wechatWake } from "../src/platforms/wechat/cli.ts";
import type { ChatPlatform } from "../src/platforms/types.ts";
import { pollerPath, readState, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = Date.now();
let env: NodeJS.ProcessEnv, told: [string, string][];
beforeEach(() => { env = { ...process.env, OCS_HOME: tempDir("outage-") }; told = []; });
const live = new Map([["claude-aaaa0001", "a"], ["claude-bbbb0002", "b"], ["claude-cccc0003", "c"]]);
const round = (P: ChatPlatform, now: number, failing?: number, why = "WeChat history failed (receive_unavailable)") =>
  outageRound({ env, P, name: "App", ...(failing === undefined ? {} : { failing }), why, now, lang: "en", live: async () => live, deliver: async (o, t) => { told.push([o, t]); return 0; } });
const senders = (P: ChatPlatform) => updateState(env, P, (s) => { s.senders = {
  "1": { owner: "claude-aaaa0001", chat: "c", at: START - 10 * MIN }, "2": { owner: "claude-aaaa0001", chat: "d", at: START - 5 * MIN },
  "3": { owner: "claude-bbbb0002", chat: "c", at: START - 90 * MIN }, "4": { owner: "claude-cccc0003", chat: "c", at: START - 5 * MIN, got: true }, "5": { owner: "claude-dddd0004", chat: "c", at: START - 5 * MIN } }; });

for (const P of [WECHAT_CHAT, TELEGRAM_CHAT]) test(P.id + ": who wrote there in the last hour hears it once, and once more when it works", async () => {
  senders(P);
  await round(P, START + MIN, START);
  expect(told).toEqual([]);
  for (let at = START + CUT_MS; at < START + 20 * MIN; at += MIN) await round(P, at, START);
  // Not who only waits, who wrote long ago, who was passed a message, or who is closed.
  expect(told.map(([o]) => o)).toEqual(["claude-aaaa0001"]);
  expect(told[0]![1]).toContain("for 3 min (WeChat history failed (receive_unavailable))");
  await round(P, START + 20 * MIN);
  expect(told).toHaveLength(1);
  // It broke again at once: that is still the same one.
  await round(P, START + 20 * MIN + 10_000, START + 20 * MIN + 10_000);
  await round(P, START + 21 * MIN);
  await round(P, START + 21 * MIN + WELL_MS);
  await round(P, START + 30 * MIN);
  expect(told).toHaveLength(2);
  expect(told[1]).toEqual(["claude-aaaa0001", expect.stringContaining("Read what came meanwhile first")]);
  expect(readState(env, P).outage).toBeUndefined();
});

test("a short one passes without a word", async () => {
  senders(WECHAT_CHAT);
  await round(WECHAT_CHAT, START + 2 * MIN, START);
  await round(WECHAT_CHAT, START + 3 * MIN);
  await round(WECHAT_CHAT, START + 6 * MIN);
  expect(told).toEqual([]);
});

test("signed out has its own words, so nobody hears it twice", async () => {
  senders(TELEGRAM_CHAT);
  updateState(env, TELEGRAM_CHAT, (s) => { s.authNotified = START + 1_000; });
  await round(TELEGRAM_CHAT, START + 4 * MIN, START);
  await round(TELEGRAM_CHAT, START + 5 * MIN);
  await round(TELEGRAM_CHAT, START + 7 * MIN);
  expect(told).toEqual([]);
});

test("a command that failed says why only while nothing can be read", async () => {
  const hint = (now: number) => outageHint(env, WECHAT_CHAT, "WeChat", "en", now), path = pollerPath(env, "wechat");
  const poller = (more: object) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify({ pid: process.pid, started: START, lastPoll: START + 4 * MIN, ...more })); };
  poller({ failing: START });
  expect(hint(START + 4 * MIN)).toBeUndefined();
  await round(WECHAT_CHAT, START + 4 * MIN, START);
  expect(hint(START + 5 * MIN)).toContain("could not be read for 5 min");
  poller({});
  expect(hint(START + 5 * MIN)).toBeUndefined();
});

test.skipIf(process.platform === "win32")("a poller that is started anew does not take the end of an outage for granted", async () => {
  updateState(env, WECHAT_CHAT, (s) => { s.outage = { since: START - 30 * MIN, why: "x", told: ["claude-aaaa0001"] }; });
  const bin = join(tempDir("outage-cli-"), "wechat-use");
  // The list of accounts is there without WeChat.
  writeFileSync(bin, "#!/bin/sh\n[ \"$1\" = accounts ] && echo '[]' && exit 0\nexit 1\n", { mode: 0o755 });
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "..", "src", "cli.ts"), "wechat", "serve", "--once"], { env: { ...env, OCS_WECHAT_CLI: bin }, stdout: "ignore", stderr: "ignore" });
  await child.exited;
  expect(readState(env, WECHAT_CHAT).outage).toEqual({ since: START - 30 * MIN, why: "x", told: ["claude-aaaa0001"] });
}, 20_000);
test("a WeChat in which nobody writes, and one that wechat-use works on, are no outage", () => {
  const { excused } = wechatWake("en"), home = process.env.HOME, r = (stderr: string) => excused!({ code: 1, stdout: "", stderr });
  try {
    process.env.HOME = tempDir("outage-home-");
    expect([r("（错误码：wechat_progress_unconfirmed）"), r("（错误码：wechat_ui_timeout）"), r("WeChat is not running")]).toEqual([true, false, false]);
    mkdirSync(join(process.env.HOME, ".wx-rs"));
    writeFileSync(join(process.env.HOME, ".wx-rs", "maintenance.json"), JSON.stringify({ schema: "wechat-use/maintenance/v1", until_unix_ms: Date.now() + MIN }));
    expect(r("WeChat is not running")).toBeTrue();
  } finally { if (home === undefined) delete process.env.HOME; else process.env.HOME = home; }
});
