// A new session of Codex opens in the terminal the user works in (#529, ocs #169).
import { expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Sessions } from "../src/sessions/index.ts";
import { taskSession } from "../src/sessions/task.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const at = (place: string | undefined) => ({ place: async () => place, begin: async () => "claude-aaaa0001" }) as unknown as Sessions;
/** An ocs that notes how it was called. `knows`: it has heard of Ghostty. */
function ocs(knows: boolean, fails = "") {
  const dir = tempDir("task-ocs-"), log = join(dir, "log");
  writeFileSync(join(dir, "ocs"), `#!/bin/sh
echo "$*" >> "${log}"
${knows ? "" : 'case "$*" in *"--via ghostty"*) echo "ocs spawn: unknown --via ghostty (rex, tmux)" >&2; exit 2;; esac'}
${fails ? 'echo "' + fails + '" >&2; exit 2' : 'echo \'{"address":"codex-bbbb0002","started":true}\''}
`);
  chmodSync(join(dir, "ocs"), 0o755);
  return { env: { ...process.env, PATH: dir + ":" + process.env.PATH }, calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

test("Codex goes to Ghostty when the user works there, and only then", async () => {
  const a = ocs(true);
  expect(await taskSession("t", "do it", "/", a.env, "codex", at("Ghostty"))).toEqual({ address: "codex-bbbb0002" });
  expect(a.calls()).toEqual(["spawn / --host codex --via ghostty --no-report --json --title t -- do it"]);
  const b = ocs(true);
  await taskSession("t", "do it", "/", b.env, "codex", at("Terminal"));
  await taskSession("t", "do it", "/", b.env, "codex", at(undefined));
  expect(b.calls().some((c) => c.includes("--via"))).toBeFalse();
});

test("an ocs that does not know Ghostty picks a terminal itself; another failure is not tried twice", async () => {
  const old = ocs(false);
  expect(await taskSession("t", "do it", "/", old.env, "codex", at("Ghostty"))).toEqual({ address: "codex-bbbb0002" });
  expect(old.calls().length).toBe(2);
  expect(old.calls()[1]).not.toContain("--via");
  const bad = ocs(true, "ocs spawn: could not open a ghostty terminal: no");
  expect(await taskSession("t", "do it", "/", bad.env, "codex", at("Ghostty"))).toEqual({ error: "ocs spawn: could not open a ghostty terminal: no" });
  expect(bad.calls().length).toBe(1);
});
