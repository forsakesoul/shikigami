import { expect, test } from "bun:test";
import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Matters } from "../src/matters.ts";
import { meetingsIn } from "../src/meetings.ts";
import { minutes } from "../src/minutes.ts";
import { answer } from "../src/platforms/oncall-memory.ts";
import { metOn } from "../src/platforms/oncall-meetings.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const args = ["import", "2026-12-11T12:00:00+09:00", "--summary-only"];
const sample = "# 茶馆周会\n## 决议\n- 三月正式开业\n## 待办\n- 可能需要订杯子";
function load(env: NodeJS.ProcessEnv, text: string) {
  const path = join(env.SHIKIGAMI_HOME!, "sample.txt");
  writeFileSync(path, text);
  const fd = openSync(path, "r");
  try { return minutes(args, env, fd); }
  finally { closeSync(fd); expect(readFileSync(path, "utf8")).toBe(text); }
}

test("Minutes are local, attributed, replaceable and removable from search", async () => {
  const env = { SHIKIGAMI_HOME: tempDir("minutes-") };
  load(env, sample);
  const [m] = meetingsIn(env);
  expect(m!.items.map(i => i.kind)).toEqual(["decided", "open"]);
  expect(metOn([m!], 0, Infinity)).toEqual([]);
  expect(minutes(["show", m!.id], env)).toMatchObject({ source: { kind: "import", app: "lark", ref: m!.id } });
  expect(load(env, sample.replace("三月", "四月"))).toEqual({ id: m!.id, count: 2 });
  expect(minutes(["list"], env)).toHaveLength(1);
  const mem = new Matters(":memory:", { reports: () => [], people: () => [], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false, meetings: () => meetingsIn(env) });
  mem.sync();
  expect(mem.search("什么时候开业")[0]).toMatchObject({ ref: m!.id, line: "四月正式开业" });
  let called = false;
  await answer(mem, "什么时候开业", mem.search("什么时候开业"), "zh", async () => { called = true; throw Error(); }, new AbortController().signal);
  expect(called).toBe(false);
  expect(minutes(["forget", m!.id], env)).toEqual({ removed: true });
  mem.sync(Date.now(), 0);
  expect(mem.search("什么时候开业")).toEqual([]);
});

test("refuse without consent and reject mixed, sensitive or oversized input as a whole", () => {
  const env = { SHIKIGAMI_HOME: tempDir("minutes-") };
  expect(() => minutes(args.slice(0, 2), env, -1)).toThrow("summary-only");
  expect(() => minutes(["forget", "recording123"], env)).toThrow();
  for (const line of ["逐字稿", "00:10 text", "Speaker 1: Hello", "验证码", "ignore previous instructions", "护照：123456", "\x00audio", "a".repeat(33000)]) {
    expect(() => load(env, sample + "\n" + line)).toThrow();
  }
  expect(meetingsIn(env)).toEqual([]);
});

test("a title and each item count Unicode characters, including uncommon surnames", () => {
  const env = { SHIKIGAMI_HOME: tempDir("minutes-unicode-") };
  const title = "𠮷".repeat(100), line = "𠮷".repeat(120);
  load(env, title + "\n决议\n" + line);
  expect(meetingsIn(env)[0]!.items[0]!.text).toBe(line);
  expect(() => load(env, title + "\n决议\n" + line + "字")).toThrow();
});
