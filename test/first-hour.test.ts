// Somebody who has just installed this and set nothing up yet gets told what to do, in their language.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { larkHelp } from "../src/platforms/lark/cli.ts";
import { larkSetup } from "../src/platforms/lark/lark-setup.ts";
import { LOCALES, type Locale } from "../src/i18n.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

const run = (lang: Locale, ...args: string[]) => {
  const home = tempDir("first-hour-");
  const r = spawnSync(process.execPath, [join(import.meta.dir, "../src/cli.ts"), ...args], { encoding: "utf8", timeout: 20_000,
    env: { ...process.env, HOME: home, SHIKIGAMI_HOME: join(home, ".shikigami"), OCS_HOME: join(home, ".ocs"), SHIKIGAMI_LANG: lang, SHIKIGAMI_NO_UPDATE_CHECK: "1" } });
  return { code: r.status, text: r.stdout + r.stderr };
};

test("without a configuration it says so, and a typo is a typo", () => {
  const none = run("en", "runs"), typo = run("en", "statsu");
  expect([none.code, typo.code]).toEqual([1, 1]);
  expect(none.text).toContain("shikigami oncall status");
  expect(typo.text).toContain("Unknown command: statsu");
  expect(none.text + typo.text).not.toContain("ENOENT");
}, 30_000);

test("without a configuration doctor looks at on-call", () => {
  const r = run("en", "doctor");
  expect(r.code).toBe(2);
  expect(r.text).toContain("Run: shikigami oncall prepare");
  expect(r.text).toContain("shikigami telegram connect");
}, 30_000);

test("the help of on-call is about on-call", () => {
  for (const lang of LOCALES) {
    const help = larkHelp(["oncall"], lang);
    expect(help).toContain("shikigami oncall install");
    expect(help).not.toContain("lark desk");
  }
  expect(larkHelp(["oncall"], "en")).toStartWith("usage: shikigami oncall ");
  expect(larkHelp(["oncall"], "en")).toContain("Shikigami cover Alex");
});

test("Enter takes Lark, and Feishu only for those who read Chinese", () => {
  for (const lang of LOCALES) {
    const script = larkSetup(lang, "/usr/bin:/bin"), choice = /read -r n; .*$/m.exec(script)![0];
    const brand = (n: string) => spawnSync("/bin/sh", ["-c", choice + '; echo "$brand"'], { input: n + "\n", encoding: "utf8" }).stdout.trim();
    expect([lang, brand(""), brand("1"), brand("2")]).toEqual(lang === "zh" ? [lang, "feishu", "feishu", "lark"] : [lang, "lark", "lark", "feishu"]);
    expect(script).toMatch(lang === "zh" ? /1 飞书/ : /1 Lark/);
  }
});
