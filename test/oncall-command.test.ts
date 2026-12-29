// On-call is not Lark's alone: `shikigami oncall` is the command, and `shikigami lark oncall` goes on working.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const home = () => tempDir("oncall-command-");
const run = (at: string, ...args: string[]) => {
  const p = Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), ...args], { env: { HOME: at, SHIKIGAMI_HOME: join(at, "s"), PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8", CI: "1" }, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};
test("both commands do the same, with flags too", () => {
  for (const args of [["help"], ["status"], ["board", "--json"], ["ask", "--help"]]) expect([args, run(home(), "oncall", ...args)]).toEqual([args, run(home(), "lark", "oncall", ...args)]);
  expect(run(home(), "help").out).toContain("| oncall …");
});
