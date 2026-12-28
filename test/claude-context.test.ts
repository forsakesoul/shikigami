import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { claudeContext, claudeContextTokens, claudeMemory, firstContextTokens, lastContextTokens, turnOver } from "../src/claude-context.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const usage = (u: Record<string, number>) => JSON.stringify({ type: "assistant", message: { usage: u } });

test("context = fresh + cache read + cache write of the last assistant call", () => {
  const lines = [
    usage({ input_tokens: 5, cache_read_input_tokens: 1000, cache_creation_input_tokens: 10 }),
    JSON.stringify({ type: "user", message: { content: "hi \"usage\"" } }),
    usage({ input_tokens: 2, cache_read_input_tokens: 142735, cache_creation_input_tokens: 993, output_tokens: 102 }),
    "not json \"usage\"",
  ];
  expect(lastContextTokens(lines)).toBe(143730);
  expect(lastContextTokens([JSON.stringify({ type: "user" })])).toBeNull();
});

test("finds the one transcript for claude-<8hex>; none or two matches show nothing", () => {
  const root = tempDir("ocs-ctx-");
  const env = { OCS_CLAUDE_PROJECTS_DIR: root };
  mkdirSync(join(root, "p1"));
  mkdirSync(join(root, "p2"));
  const id = "32509db2-e18f-4ac2-b487-f45f36fa9725";
  writeFileSync(join(root, "p1", id + ".jsonl"), usage({ input_tokens: 1, cache_read_input_tokens: 99 }) + "\n");
  expect(claudeContextTokens("32509db2", env)).toBe(100);
  expect(claudeContextTokens("aaaaaaaa", env)).toBeNull();
  expect(claudeContextTokens("../../x", env)).toBeNull();
  writeFileSync(join(root, "p2", "32509db2-0000-4ac2-b487-f45f36fa9725.jsonl"), usage({ input_tokens: 7 }) + "\n");
  expect(claudeContextTokens("32509db2", env)).toBeNull(); // ambiguous
});

test("the start is the first model call, so the growth since then shows (#13)", () => {
  const root = tempDir("ocs-ctx-");
  mkdirSync(join(root, "p1"));
  const lines = [JSON.stringify({ type: "user" }), usage({ input_tokens: 3, cache_creation_input_tokens: 81600, cache_read_input_tokens: 13600 }),
    usage({ input_tokens: 1, cache_read_input_tokens: 271000 })];
  expect(firstContextTokens(lines)).toBe(95203);
  writeFileSync(join(root, "p1", "22222222-e18f-4ac2-b487-f45f36fa9725.jsonl"), lines.join("\n") + "\n");
  expect(claudeContext("22222222", { OCS_CLAUDE_PROJECTS_DIR: root })).toEqual({ now: 271001, start: 95203 });
});

test("a symlinked transcript is not followed", () => {
  const root = tempDir("ocs-ctx-");
  const other = tempDir("ocs-ctx-other-");
  mkdirSync(join(root, "p1"));
  writeFileSync(join(other, "t.jsonl"), usage({ input_tokens: 50 }) + "\n");
  symlinkSync(join(other, "t.jsonl"), join(root, "p1", "11111111-e18f-4ac2-b487-f45f36fa9725.jsonl"));
  expect(claudeContextTokens("11111111", { OCS_CLAUDE_PROJECTS_DIR: root })).toBeNull();
});

test("when the session was last compacted, though the last call is still the big one before it", () => {
  const root = tempDir("ocs-ctx-"), env = { OCS_CLAUDE_PROJECTS_DIR: root }, at = (s: string) => Date.parse("2026-01-01T00:00:" + s + "Z");
  mkdirSync(join(root, "p1"));
  const path = join(root, "p1", "33333333-e18f-4ac2-b487-f45f36fa9725.jsonl"), stamp = (s: string, x: object) => JSON.stringify({ ...x, timestamp: "2026-01-01T00:00:" + s + "Z" });
  const lines = [stamp("01", { type: "user", message: { content: 'talk about "compact_boundary"' } }), stamp("02", { type: "assistant", message: { usage: { input_tokens: 900 } } })];
  writeFileSync(path, lines.join("\n") + "\n");
  expect(claudeMemory("claude-33333333", env)).toEqual({ size: 900, compacted: 0, from: at("01") });
  writeFileSync(path, [...lines, stamp("03", { type: "system", subtype: "compact_boundary" })].join("\n") + "\n");
  expect(claudeMemory("claude-33333333", env)).toEqual({ size: 900, compacted: at("03"), from: at("01") });
  expect(claudeMemory("front-desk", env)).toBeNull();
});

test("the turn that read a message is over once it ended, whatever the session does since (#190)", () => {
  const root = tempDir("ocs-ctx-"), env = { OCS_CLAUDE_PROJECTS_DIR: root }, id = "om_msg1", path = join(root, "p1", "44444444-e18f-4ac2-b487-f45f36fa9725.jsonl");
  mkdirSync(join(root, "p1"));
  const over = (...lines: object[]) => { writeFileSync(path, lines.map((x) => JSON.stringify(x)).join("\n") + "\n"); return turnOver("claude-44444444", id, env); };
  const queued = { type: "queue-operation", operation: "enqueue", content: "woken for " + id }, read = { type: "user", message: { content: "woken for " + id } };
  const handed = { type: "attachment", attachment: { type: "queued_command", prompt: "woken for " + id } };
  const works = { type: "assistant", message: { stop_reason: "tool_use" } }, ends = { type: "assistant", message: { stop_reason: "end_turn" } }, over2 = { type: "system", subtype: "turn_duration" };
  const tool = { type: "user", message: { content: [{ type: "tool_result", content: "listed " + id }] } }, next = { type: "user", message: { content: "something else" } };
  expect(over(read, ends)).toBe(true);
  expect(over(read, works, over2, next, works)).toBe(true); // at work again, on something else
  expect(over(works, handed, works, ends)).toBe(true);
  expect(over(read, works)).toBe(false);
  expect(over(ends, read)).toBe(false);
  expect(over(queued, ends)).toBe(false); // the turn before it ended, and it is not read yet
  expect(over(queued, ends, read, works)).toBe(false);
  expect(over(tool, ends)).toBe(false); // only seen in a tool's output
  expect(over(read, { ...ends, isSidechain: true })).toBe(false); // a subagent's
  expect(turnOver("front-desk", id, env)).toBe(false);
});
