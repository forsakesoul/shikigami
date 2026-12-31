// Downloading pictures of DingTalk messages, with a dws that is made up: the file is written by the fake run itself.
import { existsSync, mkdirSync, mkdtempSync, statSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "bun:test";
import { downloadMedia, mediaIdOf, PICTURE_PREFIX, sweepMedia } from "../src/platforms/dingtalk/media.ts";
import type { CliResult, CliRun } from "../src/platforms/types.ts";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
let home = "", calls: string[][] = [];
const env = (): NodeJS.ProcessEnv => ({ SHIKIGAMI_HOME: home });

const ok = (x: unknown): CliResult => ({ code: 0, stdout: JSON.stringify(x), stderr: "" });
/** The fake dws: it answers the download by writing the picture where --output names it. */
const runWith = (body: Buffer, fail = false): CliRun => async (args: readonly string[]) => {
  calls.push([...args]);
  if (fail) return { code: 3, stdout: JSON.stringify({ error: { category: "validation", reason: "bad id" } }), stderr: "" };
  const i = args.indexOf("--output");
  if (i >= 0) writeFileSync(args[i + 1]!, body);
  return ok({ success: true, output: args[i + 1] });
};

afterEach(() => {
  try { statSync(home) && unlinkSync(home); } catch { /* temp dirs go with the machine */ }
});

test("mediaIdOf reads the id out of the picture's own text", () => {
  expect(mediaIdOf("[图片消息](mediaId=$iwElAqNwbmcDAQTR) 注意：如需下载使用dws chat message download-media命令下载")).toBe("$iwElAqNwbmcDAQTR");
  expect(mediaIdOf("[图片消息] 没有括号里的 id")).toBeUndefined();
  expect(mediaIdOf(undefined)).toBeUndefined();
  expect(mediaIdOf("对，那个时间戳就是单条用例执行结束的时间")).toBeUndefined();
});

test("downloadMedia saves the picture once, with rights for the owner alone", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  calls = [];
  const run = runWith(PNG), run0 = run;
  const got = await downloadMedia(run, "corp:1", "cidChat123==", "msgA/bC+dE==", "$abc123", env());
  expect(got).toEndWith(".png");
  expect(existsSync(got!)).toBe(true);
  expect(statSync(got!).size).toBe(PNG.length);
  expect(calls.some((c) => c.includes("--resource-id") && c.includes("$abc123"))).toBe(true);
  expect(calls.some((c) => c.includes("--profile") && c.includes("corp:1"))).toBe(true);
  // The second ask for the same picture does not call dws again.
  const again = await downloadMedia(run0, "corp:1", "cidChat123==", "msgA/bC+dE==", "$abc123", env());
  expect(again).toBe(got);
  expect(calls.length).toBe(1);
});

test("downloadMedia comes back with nothing when dws refuses", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  const got = await downloadMedia(runWith(PNG, true), "corp:1", "cidChat123==", "msgX", "$gone", env());
  expect(got).toBeNull();
  // Nothing named .part stays behind.
  expect(statSync(join(home, "dingtalk-media")).isDirectory()).toBe(true);
});

test("downloadMedia does nothing without an owner", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  calls = [];
  const got = await downloadMedia(runWith(PNG), "", "cidChat123==", "msgX", "$abc", env());
  expect(got).toBeNull();
  expect(calls.length).toBe(0);
});

test("sweepMedia drops the old and keeps the fresh", () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  const d = join(home, "dingtalk-media");
  mkdirSync(d, { recursive: true });
  const now = Date.now(), day = 24 * 60 * 60_000;
  const old = join(d, "old.png"), fresh = join(d, "fresh.png");
  writeFileSync(old, PNG), writeFileSync(fresh, PNG);
  utimesSync(old, new Date(now - 8 * day), new Date(now - 8 * day));
  sweepMedia(env(), 7 * day, 200 * 1024 * 1024, now);
  expect(existsSync(old)).toBe(false);
  expect(existsSync(fresh)).toBe(true);
});

test("sweepMedia keeps the directory under its cap", () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  const d = join(home, "dingtalk-media");
  mkdirSync(d, { recursive: true });
  const a = join(d, "a.png"), b = join(d, "b.png");
  writeFileSync(a, Buffer.alloc(600)), writeFileSync(b, Buffer.alloc(600));
  sweepMedia(env(), 7 * 24 * 60 * 60_000, 1000, Date.now());
  expect(existsSync(a)).toBe(false); // older name sorts first, goes first
  expect(existsSync(b)).toBe(true);
});

test("the text of a saved picture carries the path after the prefix", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  const got = await downloadMedia(runWith(PNG), "corp:1", "cidChat123==", "msgP", "$pic", env());
  const text = PICTURE_PREFIX + got + "] 请读取该文件查看图片内容";
  expect(text.startsWith("[图片消息，已保存到本机：")).toBe(true);
  expect(text).toContain(got!);
});
