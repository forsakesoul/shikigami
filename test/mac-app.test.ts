// The Mac app comes along when somebody switches on-call on. Nothing is downloaded or installed here: Homebrew and the installer are made up.
import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bringApp, cmdApp, installApp, offerApp } from "../src/mac-app.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const one = (more: object = {}) => {
  const said: string[] = [], env = { SHIKIGAMI_HOME: tempDir("mac-app-"), SHIKIGAMI_LANG: "en" };
  const at = { installs: 0, code: 0, there: false };
  const deps = { mac: true, installed: true, app: () => at.there, screen: () => true, open: () => false, install: () => { at.installs++; return at.code; }, say: (s: string) => { said.push(s); }, ...more };
  const mark = join(env.SHIKIGAMI_HOME, "app-offered");
  return { said, env, at, mark, offer: (args: string[], extra: object = {}) => offerApp(args, { ...env, ...extra }, deps), bring: (args: string[], extra: object = {}) => bringApp(args, { ...env, ...extra }, deps) };
};
const cover = ["lark", "oncall", "cover", "all"];

test("who only asks is told once on a computer, and nothing is installed", () => {
  const { said, at, offer, bring } = one();
  for (const args of [["lark", "oncall", "status"], ["lark", "oncall"], ["wechat", "oncall", "status"]]) { offer(args); bring(args); }
  expect(said).toHaveLength(1);
  expect(said[0]).toContain("shikigami app install");
  expect(at.installs).toBe(0);
});
test("switching on-call on in any chat app brings it, once, also after it was mentioned", () => {
  for (const args of [["lark", "oncall", "install"], cover, ["slack", "oncall", "cover", "x"], ["wechat", "oncall", "resume"]]) {
    const { said, at, mark, offer, bring } = one();
    offer(["lark", "oncall", "status"]);
    bring(args); bring(args);
    expect(at.installs).toBe(1);
    expect(said.at(-1)).toContain("installed and open");
    expect(readFileSync(mark, "utf8")).toStartWith("had ");
  }
});
test("a failure is said with the way to try again, and tried again only the next day", () => {
  const { said, at, mark, bring } = one();
  at.code = 1;
  bring(cover); bring(cover);
  expect(at.installs).toBe(1);
  expect(said.at(-1)).toContain("shikigami app install");
  writeFileSync(mark, "tried " + new Date(Date.now() - 25 * 3_600_000).toISOString() + "\n");
  bring(cover);
  expect(at.installs).toBe(2);
  const broken = one({ install: () => { throw Error("x"); } });
  expect(() => broken.bring(cover)).not.toThrow();
});
test("never after a no, nor again for somebody who removed it", () => {
  const no = one();
  expect(cmdApp(["no"], no.env)).toBe(0);
  no.offer(["lark", "oncall", "status"]); no.bring(cover);
  const gone = one();
  gone.at.there = true; gone.bring(cover);
  gone.at.there = false; gone.bring(cover); gone.offer(["lark", "oncall", "status"]);
  for (const x of [no, gone]) { expect(x.said).toEqual([]); expect(x.at.installs).toBe(0); }
});
test("a no from before 0.85 counts, a mention from then does not stop it", () => {
  for (const [later, installs] of [[0, 1], [60, 0]] as const) {
    const { at, mark, bring } = one();
    writeFileSync(mark, new Date().toISOString() + "\n");
    if (later) { const t = Date.now() / 1000 + later; utimesSync(mark, t, t); }
    bring(cover);
    expect(at.installs).toBe(installs);
  }
});
test("not on another system, without a screen, beside an open app, from the source, a server or CI, with an update, or in the service's own commands", () => {
  for (const more of [{ mac: false }, { screen: () => false }, { open: () => true }, { installed: false }]) { const x = one(more); x.bring(cover); expect(x.at.installs).toBe(0); expect(existsSync(x.mark)).toBeFalse(); }
  const { said, at, offer, bring } = one();
  for (const extra of [{ SSH_CONNECTION: "x" }, { CI: "1" }, { SHIKIGAMI_NO_UPDATE_CHECK: "1" }, { SHIKIGAMI_INSTALL_APP: "0" }]) { bring(cover, extra); offer(["lark", "oncall", "status"], extra); }
  for (const args of [...["app", "serve", "bar", "prepare", "supervise", "uninstall"].map((op) => ["lark", "oncall", op]), ["lark", "_refresh"], ["lark", "send", "x"], [""]]) { bring(args); offer(args); }
  expect(at.installs).toBe(0);
  expect(said).toEqual([]);
});
for (const [name, cask, fails] of [["new", false, false], ["known to Homebrew, but gone", true, false], ["failing", false, true]] as const)
  test("Homebrew's command gets Homebrew's app: " + name, () => {
    const prefix = realpathSync(tempDir("mac-app-brew-")), log = join(prefix, "log"), bin = join(prefix, "Cellar", "shikigami", "0.3.0", "bin");
    mkdirSync(bin, { recursive: true }); mkdirSync(join(prefix, "bin"));
    writeFileSync(join(bin, "shikigami"), "");
    if (cask) mkdirSync(join(prefix, "Caskroom", "shikigami-app"), { recursive: true });
    writeFileSync(join(prefix, "bin", "brew"), '#!/bin/sh\necho "$*" >> "' + log + '"\ncase "$1" in *install) exit ' + (fails ? 1 : 0) + " ;; esac\n");
    chmodSync(join(prefix, "bin", "brew"), 0o755);
    let opened = 0;
    expect(installApp({ PATH: "/usr/bin:/bin", HOME: prefix }, join(bin, "shikigami"), () => { opened++; }, false)).toBe(fails ? 1 : 0);
    expect(readFileSync(log, "utf8").trim().split("\n").at(-1)).toBe((cask ? "reinstall" : "install") + " --cask --adopt leeguooooo/tap/shikigami-app");
    expect(opened).toBe(fails ? 0 : 1);
    // One that is there updates itself: Homebrew writing into it would have macOS ask.
    const before = readFileSync(log, "utf8");
    expect(installApp({ PATH: "/usr/bin:/bin", HOME: prefix }, join(bin, "shikigami"), () => { opened++; }, true)).toBe(0);
    expect([readFileSync(log, "utf8"), opened]).toEqual([before, fails ? 1 : 2]);
  });
