import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runsThis, serviceRecord, taskName, taskXml } from "../src/platforms/lark/oncall-task.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("the task belongs to one user, needs no administrator, and neither three days nor a battery end it", () => {
  const xml = taskXml("S-1-5-21-1", "C:\\a & b\\shikigami-service.exe", "C:\\状态\\service.json", "C:\\x", true);
  for (const x of ["<LogonTrigger><UserId>S-1-5-21-1</UserId>", "<Interval>PT5M</Interval>", "InteractiveToken", "LeastPrivilege", "IgnoreNew", "<ExecutionTimeLimit>PT0S<", "<DisallowStartIfOnBatteries>false<", "<StopIfGoingOnBatteries>false<", "C:\\a &amp; b\\shikigami-service.exe", "&quot;C:\\状态\\service.json&quot;"]) expect(xml).toContain(x);
  expect(taskXml("S-1", "s", "r", "d", false)).not.toContain("LogonTrigger");
  expect(taskName("a\\b:c")).toBe("Shikigami on-call (a_b_c)");
});

test("only the program that the service runs is refreshed", () => {
  const home = tempDir("task-"), bin = join(home, "shikigami.exe");
  expect(serviceRecord(home)).toBeNull();
  mkdirSync(join(home, "other")); writeFileSync(bin, ""); writeFileSync(join(home, "other", "shikigami.exe"), "");
  writeFileSync(join(home, "service.json"), JSON.stringify({ program: bin, home, path: "" }));
  expect(runsThis(serviceRecord(home)!, bin)).toBe(true);
  expect(runsThis(serviceRecord(home)!, join(home, "other", "shikigami.exe"))).toBe(false);
  writeFileSync(join(home, "service.json"), "{");
  expect(serviceRecord(home)).toBeNull();
});
