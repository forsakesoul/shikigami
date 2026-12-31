// Downloading pictures of DingTalk messages, with a dws that is made up: the file is written by the fake run itself.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "bun:test";
import { downloadMedia, mediaIdOf, sweepMedia } from "../src/platforms/dingtalk/media.ts";
import { PICTURE_BYTES, picturesIn, PICTURES_MAX } from "../src/platforms/pictures.ts";
import type { CliResult, CliRun, Message } from "../src/platforms/types.ts";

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
/** A dws that writes nothing and says nothing. */
const silent = (): CliRun => async () => ({ code: 1, stdout: "", stderr: "" });
const dir = (): string => join(home, "dingtalk-media");

afterEach(() => {
  try { statSync(home) && rmSync(home, { recursive: true, force: true }); } catch { /* nothing made */ }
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
  expect(statSync(got!).mode & 0o777).toBe(0o600);
  expect(calls.some((c) => c.includes("--resource-id") && c.includes("$abc123"))).toBe(true);
  expect(calls.some((c) => c.includes("--profile") && c.includes("corp:1"))).toBe(true);
  // The second ask for the same picture does not call dws again.
  const again = await downloadMedia(run0, "corp:1", "cidChat123==", "msgA/bC+dE==", "$abc123", env());
  expect(again).toBe(got);
  expect(calls.length).toBe(1);
});

test("downloadMedia comes back with nothing when dws refuses, and leaves no .part behind", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  const got = await downloadMedia(silent(), "corp:1", "cidChat123==", "msgX", "$gone", env());
  expect(got).toBeNull();
  expect(readdirSync(dir()).filter((f) => f.endsWith(".part"))).toEqual([]);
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
  mkdirSync(dir(), { recursive: true });
  const now = Date.now(), day = 24 * 60 * 60_000;
  const old = join(dir(), "old.png"), fresh = join(dir(), "fresh.png");
  writeFileSync(old, PNG), writeFileSync(fresh, PNG);
  utimesSync(old, new Date(now - 8 * day), new Date(now - 8 * day));
  sweepMedia(env(), 7 * day, 200 * 1024 * 1024, now);
  expect(existsSync(old)).toBe(false);
  expect(existsSync(fresh)).toBe(true);
});

test("sweepMedia keeps the directory under its cap, oldest first", () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  mkdirSync(dir(), { recursive: true });
  const a = join(dir(), "a.png"), b = join(dir(), "b.png"), now = Date.now();
  writeFileSync(a, Buffer.alloc(600)), writeFileSync(b, Buffer.alloc(600));
  utimesSync(a, new Date(now - 60_000), new Date(now - 60_000));
  sweepMedia(env(), 7 * 24 * 60 * 60_000, 1000, now);
  expect(existsSync(a)).toBe(false); // the older one goes first
  expect(existsSync(b)).toBe(true);
});

test("a download sweeps, so the cap holds while on-call runs for days", async () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  mkdirSync(dir(), { recursive: true });
  const old = join(dir(), "old.png"), now = Date.now();
  writeFileSync(old, PNG);
  utimesSync(old, new Date(now - 8 * 86_400_000), new Date(now - 8 * 86_400_000));
  await downloadMedia(runWith(PNG), "corp:1", "cidChat123==", "msgN", "$new", env());
  expect(existsSync(old)).toBe(false);
});

test("picturesIn takes what shikigami downloaded, oldest first, few and small enough", () => {
  home = mkdtempSync(join(tmpdir(), "ding-media-"));
  mkdirSync(dir(), { recursive: true });
  const file = (name: string, size: number) => { const p = join(dir(), name); writeFileSync(p, Buffer.alloc(size, 1)); return p; };
  const a = file("a.png", 10), b = file("b.png", 20), big = file("big.png", PICTURE_BYTES + 1);
  const gone = join(dir(), "gone.png");
  // Newest first, as a page is read; the oldest picture goes with the prompt first.
  const page: Message[] = [
    { message_id: "5", msg_type: "text", content: "[图片消息，已保存到本机：" + a + "] 请读取该文件查看图片内容" },
    { message_id: "4", msg_type: "text", content: "[图片]", picture: b },
    { message_id: "3", msg_type: "text", content: "[图片]", picture: big },
    { message_id: "2", msg_type: "text", content: "[图片]", picture: gone },
    { message_id: "1", msg_type: "text", content: "[图片]", picture: a },
  ];
  // A text that names a file is a text: only the field makes a picture.
  expect(picturesIn(page)).toEqual([a, b]);
  const many: Message[] = Array.from({ length: PICTURES_MAX + 2 }, (_, i) => ({ message_id: String(i), picture: a }));
  expect(picturesIn(many)).toHaveLength(PICTURES_MAX);
  expect(picturesIn([])).toEqual([]);
});
