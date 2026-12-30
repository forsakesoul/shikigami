// What the background took of the allowance: once for each question, what every AI says of it, and nothing that was said.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { note, spent } from "../src/ai-use.ts";
import { OTHERS } from "../src/confined-others.ts";
import { asking, confinedRuns, readRun } from "../src/confined.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let root: string, env: NodeJS.ProcessEnv;
const DAY = 864e5, dir = () => join(root, "shiki", "oncall", "ai-use");
const kept = () => readdirSync(dir()).map((f) => readFileSync(join(dir(), f), "utf8")).join("");
const program = (name: string, script: string) => { writeFileSync(join(root, "bin", name), "#!/bin/sh\n" + script); chmodSync(join(root, "bin", name), 0o755); };
beforeEach(() => {
  root = tempDir("ai-use-");
  for (const d of ["bin", "home"]) mkdirSync(join(root, d));
  env = { PATH: join(root, "bin") + ":/usr/bin:/bin", HOME: join(root, "home"), SHIKIGAMI_HOME: join(root, "shiki") };
});
afterEach(() => { env = {}; });

test("each AI says it in its own way, and one that says nothing is not guessed at", () => {
  expect(readRun('{"type":"turn.completed","usage":{"input_tokens":100,"cached_input_tokens":60,"output_tokens":5}}').used).toEqual({ in: 40, read: 60, out: 5 });
  expect(readRun('{"type":"turn.completed"}').used).toBeUndefined();
  expect(OTHERS.claude.read('{"type":"result","usage":{"input_tokens":2,"cache_creation_input_tokens":30,"cache_read_input_tokens":600,"output_tokens":4}}').used).toEqual({ in: 32, read: 600, out: 4 });
  expect(OTHERS.pi.read('{"type":"message_end","message":{"role":"assistant","content":[],"stopReason":"stop","usage":{"input":20,"output":3,"cacheRead":7,"cacheWrite":1}}}').used).toEqual({ in: 21, read: 7, out: 3 });
  const step = '{"type":"step_finish","part":{"reason":"stop","tokens":{"input":10,"output":2,"reasoning":1,"cache":{"read":5,"write":0}}}}';
  expect(OTHERS.opencode.read(step + "\n" + step).used).toEqual({ in: 20, read: 10, out: 6 });
  expect(OTHERS.ollama.read('{"message":{"content":"x"},"done":true,"prompt_eval_count":9,"eval_count":2}').used).toEqual({ in: 9, read: 0, out: 2 });
  expect(OTHERS.lmstudio.read('{"choices":[{"message":{"content":"x"}}],"usage":{"prompt_tokens":8,"completion_tokens":1}}').used).toEqual({ in: 8, read: 0, out: 1 });
  for (const x of [OTHERS.claude, OTHERS.pi, OTHERS.opencode, OTHERS.magpie]) expect(x.read("{}").used).toBeUndefined();
});

const CLAUDE = "--safe-mode --tools --strict-mcp-config --disable-slash-commands --no-session-persistence --no-chrome --output-format";
test("a question is counted once, for its feature and with its model, and no text of it is kept", async () => {
  program("claude", `case "$*" in *--help) echo "${CLAUDE}"; exit;; esac
cat >/dev/null
echo '{"type":"system","subtype":"init","tools":[],"mcp_servers":[]}'
echo '{"type":"result","subtype":"success","is_error":false,"result":"SECRETANSWER","usage":{"input_tokens":100,"output_tokens":20}}'`);
  const run = confinedRuns(() => env, () => ({ id: "claude" })), none = new AbortController().signal;
  expect(await asking(run, 5_000, true, "daily")("SECRETQUESTION", {}, none)).toMatchObject({ ok: true });
  run("spawn", "/", "--for", "reply", "--run-id", "use-run-1", "--", "SECRETQUESTION");
  for (let i = 0; i < 200 && run("result", "use-run-1").state === "running"; i++) await Bun.sleep(25);
  run("result", "use-run-1"); run("status", "use-run-1");
  expect(spent(env)).toEqual({ today: { n: 2, tokens: 240, unknown: 0, top: "daily" }, week: [
    { for: "daily", n: 1, tokens: 120, unknown: 0, with: ["Haiku"] }, { for: "reply", n: 1, tokens: 120, unknown: 0, with: ["Claude Code"] }] });
  expect(kept()).not.toContain("SECRET");
});

test("one that was stopped took something nobody knows; one that never got to the AI took nothing", async () => {
  program("claude", `case "$*" in *--help) echo "${CLAUDE}"; exit;; esac
sleep 20`);
  const run = confinedRuns(() => env, () => ({ id: "claude" })), none = new AbortController().signal;
  expect(await asking(run, 300, false, "mail")("x", {}, none)).toEqual({ ok: false, why: "slow" });
  expect(spent(env).today).toEqual({ n: 1, tokens: 0, unknown: 1, top: "mail" });
  program("claude", `case "$*" in *--help) echo "${CLAUDE}"; exit;; esac
echo '{"type":"result","is_error":true,"result":"Not logged in"}'; exit 1`);
  expect(await asking(run, 5_000, false, "mail")("x", {}, none)).toMatchObject({ ok: false });
  expect(spent(env).today.n).toBe(1);
});

test("seven days are kept, the feature that took most comes first, and a broken line is passed over", () => {
  const now = new Date(2026, 4, 20, 9).getTime(), ai = { id: "codex" as const };
  note(env, "reply", ai, { in: 900, read: 0, out: 100 }, now - 7 * DAY);
  note(env, "dates", ai, { in: 10, read: 5, out: 1 }, now - 6 * DAY);
  note(env, "reply", { id: "ollama", model: "m" }, undefined, now);
  writeFileSync(join(dir(), "2026-05-19.jsonl"), 'broken\n{"at":1,"for":"gone","ai":"codex","in":50,"out":0}\n');
  expect(readdirSync(dir()).sort()).toEqual(["2026-05-14.jsonl", "2026-05-19.jsonl", "2026-05-20.jsonl"]);
  expect(spent(env, now)).toEqual({ today: { n: 1, tokens: 0, unknown: 1, top: "reply" }, week: [
    { for: "other", n: 1, tokens: 50, unknown: 0, with: ["Codex"] }, { for: "dates", n: 1, tokens: 11, unknown: 0, with: ["Codex"] }, { for: "reply", n: 1, tokens: 0, unknown: 1, with: ["Ollama m"] }] });
});
