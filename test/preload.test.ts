import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { look, turnOn } from "../src/dates.ts";
import { home } from "../src/platforms/lark/oncall.ts";
import { ocsHome } from "../src/store.ts";
import { accountHome, reaches } from "./apart.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("without a directory of its own a test gets a temporary one, not the user's", () => {
  expect(home()).toContain("shikigami-test-home-");
  expect(ocsHome()).toContain("shikigami-test-home-");
  expect(homedir()).not.toBe(accountHome());
});

test("settings that forget one of the directories do not lead to the user's either", () => {
  const env = { SHIKIGAMI_HOME: tempDir("apart-") };
  expect(ocsHome(env)).toContain("shikigami-test-home-");
  turnOn(env, ["lark"], "en", Date.now());
  expect(look(env, Date.now()).on?.sources).toEqual(["lark"]);
  expect(existsSync(join(homedir(), ".ocs", "dates", "plans.json"))).toBeTrue();
});

test("the real directories are known also through a link, and nothing else is taken for them", () => {
  const root = tempDir("apart-"), mine = join(root, "me"), ok = { OCS_HOME: join(root, "o"), SHIKIGAMI_HOME: join(root, "s"), HOME: root };
  mkdirSync(join(mine, ".ocs"), { recursive: true });
  symlinkSync(join(mine, ".ocs"), join(root, "link"));
  expect(reaches(ok, mine)).toEqual([]);
  expect(reaches({ ...ok, OCS_HOME: join(root, "link", "new") }, mine).length).toBeGreaterThan(0);
  expect(reaches({ ...ok, SHIKIGAMI_HOME: join(mine, ".shikigami") }, mine).length).toBeGreaterThan(0);
  expect(reaches({ ...ok, OCS_HOME: join(mine, ".ocs-other") }, mine)).toEqual([]);
});

test("a script gets directories of its own, and is not run on the real ones", () => {
  const root = tempDir("apart-"), script = join(root, "s.ts"), bun = process.execPath, dir = import.meta.dir;
  writeFileSync(script, 'import { homedir } from "node:os"; import { ocsHome } from ' + JSON.stringify(join(dir, "../src/store.ts")) + '; console.log("ran", homedir(), ocsHome(), ocsHome({}), process.argv[2]);');
  const good = spawnSync(bun, [join(dir, "apart.ts"), script, "word"], { encoding: "utf8", cwd: root });
  expect(good.stdout).toMatch(/^ran (\S+shikigami-apart-\S+ ){3}word\n$/);
  const bad = spawnSync(bun, ["--preload", join(dir, "insist.ts"), script], { encoding: "utf8", cwd: root, env: { ...process.env, HOME: accountHome(), OCS_HOME: "", SHIKIGAMI_HOME: join(root, "s") } });
  expect(bad.status).toBe(1);
  expect(bad.stdout).toBe("");
});
