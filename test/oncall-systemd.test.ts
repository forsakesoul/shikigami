// On-call as a service of the user's systemd. With the real one it is tried in test/linux/oncall.sh.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { installUnit, lingers, removeUnit, unitPath, unitProgram, unitState, unitText } from "../src/platforms/lark/oncall-systemd.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const at = { cwd: "/home/kim/my 100% project", path: "/usr/bin:/home/kim/a b", dir: "/home/kim/.shikigami/oncall" };
test("folders with a blank, a percent and a dollar sign are taken as they are", () => {
  const home = tempDir("unit-"), bin = "/home/kim/$tools/50% \"new\"/shikigami", text = unitText([bin, "lark", "oncall", "serve"], at);
  expect(text).toContain('ExecStart="/home/kim/$$tools/50%% \\"new\\"/shikigami" "lark" "oncall" "serve"\n');
  expect(text).toContain("WorkingDirectory=/home/kim/my 100%% project\n");
  expect(text).toContain('Environment="PATH=/usr/bin:/home/kim/a b" "SHIKIGAMI_HOME=/home/kim/.shikigami"\n');
  mkdirSync(dirname(unitPath(home)), { recursive: true });
  writeFileSync(unitPath(home), text);
  expect(unitProgram(home)).toBe(bin);
});
test("it is registered and removed, and a unit of somebody else is not ours", () => {
  const home = tempDir("unit-"), ran: string[] = [];
  const exec = (cmd: string, args: readonly string[]) => { ran.push([cmd, ...args].join(" ")); return { status: 0, stdout: "no\n" }; };
  expect([unitState(home), unitProgram(home)]).toEqual(["none", null]);
  installUnit(unitText(["/bin/shikigami", "lark", "oncall", "serve"], at), home, exec);
  expect(ran).toEqual(["systemctl --user daemon-reload", "systemctl --user enable shikigami-oncall.service", "systemctl --user restart shikigami-oncall.service"]);
  expect([unitState(home), lingers(exec)]).toEqual(["ours", false]);
  removeUnit(home, exec);
  expect(unitState(home)).toBe("none");
  writeFileSync(unitPath(home), "[Service]\nExecStart=/bin/other\n");
  expect([unitState(home), unitProgram(home)]).toEqual(["foreign", null]);
  expect(readFileSync(join(unitPath(home)), "utf8")).toContain("/bin/other");
});
test("a systemd that refuses is an error, and an unknown answer about signing out is no answer", () => {
  expect(() => installUnit("x", tempDir("unit-"), () => ({ status: 1, stdout: "" }))).toThrow("systemd did not start");
  expect(lingers(() => ({ status: 1, stdout: "" }))).toBeUndefined();
});
