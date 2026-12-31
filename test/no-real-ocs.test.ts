import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { exec } from "../src/platforms/lark/oncall-jump.ts";
import { calls, realOcs } from "./no-real-ocs.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("a call of the real ocs is stopped and noted, whichever way it is made", async () => {
  expect(() => spawnSync("ocs", ["dm", "x"])).toThrow("real ocs");
  expect(() => Bun.spawnSync(["ocs", "who"])).toThrow("real ocs");
  expect(await exec("ocs", "dm", "x")).toBeNull(); // swallows the error, as in the service
  expect(calls()).toEqual(["ocs dm x", "ocs who", "ocs dm x"]);
});

test.skipIf(process.platform === "win32")("an ocs that the test made is called, with the settings of now", async () => {
  const dir = tempDir("fake-ocs-"), path = process.env.PATH, home = process.env.OCS_HOME;
  writeFileSync(join(dir, "ocs"), '#!/bin/sh\necho "$OCS_HOME"\n');
  chmodSync(join(dir, "ocs"), 0o755);
  try {
    process.env.PATH = dir + delimiter + path;
    process.env.OCS_HOME = join(dir, "own");
    expect(realOcs("ocs", process.env)).toBeFalse();
    expect((await exec("ocs", "who"))?.trim()).toBe(join(dir, "own"));
  } finally { process.env.PATH = path; process.env.OCS_HOME = home; }
  expect(calls()).toEqual([]);
});
