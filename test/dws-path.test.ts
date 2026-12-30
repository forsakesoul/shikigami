import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { dwsPath } from "../src/platforms/dingtalk/dws.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("on Windows DingTalk's program is dws.exe, and a script of that name is none", () => {
  const dir = tempDir("dws-"), env = { PATH: dir };
  writeFileSync(join(dir, "dws"), "");
  expect(dwsPath(env, undefined, "dws")).toBe(join(dir, "dws"));
  expect(dwsPath(env, undefined, "dws.exe")).not.toBe(join(dir, "dws"));
  writeFileSync(join(dir, "dws.exe"), "");
  expect(dwsPath(env, undefined, "dws.exe")).toBe(join(dir, "dws.exe"));
});
