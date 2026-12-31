import { expect, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { letsIn, shutInbound } from "../src/platforms/lark/inbound.ts";
import { followRules } from "../src/platforms/lark/party/follow.ts";
import type { LarkState } from "../src/platforms/lark/chat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("taking back that Claude takes in messages removes that one setting and keeps a copy", () => {
  const home = tempDir("inbound-"), dir = join(home, ".claude"), path = join(dir, "settings.json");
  expect(shutInbound(home)).toBeFalse(); // nothing there: nothing is made
  mkdirSync(dir);
  writeFileSync(path, "{ broken");
  expect(shutInbound(home)).toBeFalse();
  expect(readFileSync(path, "utf8")).toBe("{ broken");
  writeFileSync(path, JSON.stringify({ model: "x", crossSessionInbound: "accept", hooks: { a: 1 } }));
  expect(letsIn(home)).toBeTrue();
  expect(shutInbound(home, 5)).toBeTrue();
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ model: "x", hooks: { a: 1 } });
  expect(readdirSync(dir).sort()).toEqual(["settings.json", "settings.json.shikigami-backup-5"]);
});

test("how a session follows a group, with what it is told", () => {
  const state = { party: { members: [{ chat: "oc_a", owner: "claude-a", active: 1, all: true, words: ["发布"], bots: ["cli_1"], keep: true, trusted: 5 }, { chat: "oc_b", owner: "claude-b", active: 1 }], quietAcks: ["oc_a"], holds: { oc_a: 5 } } } as unknown as LarkState;
  const a = followRules(state, "oc_a", "zh")!, b = followRules(state, "oc_b", "zh")!;
  expect(a).toMatchObject({ wakes: "all", words: ["发布"], bots: "1", keep: true, acks: true, results: 5, trusted: true });
  expect(b).toMatchObject({ wakes: "mine", words: [], bots: "", keep: false, acks: false, results: 0, trusted: false });
  expect(b.told).toContain("shikigami lark party send oc_b");
  expect(a.told).not.toBe(b.told);
  expect(followRules(state, "oc_c", "zh")).toBeUndefined();
});
