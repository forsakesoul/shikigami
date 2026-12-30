// The program that the Mac app brings along puts itself into place. Programs are scripts here, in a home of their own.
import { beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cmdPlace, NOT_OLDER, OF_BREW, type PlaceDeps } from "../src/bundled.ts";
import { OTHER_RUNS } from "../src/upgrade.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();

let home: string, inApp: string, bin: string, said: string[];
/** Says its version, and writes down what else it is asked. */
const program = (at: string, version: string) => {
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, `#!/bin/sh\n[ "$1" = --version ] && { echo "shikigami ${version}"; exit; }\necho "${version} $*" >> "${home}/calls"\n`);
  chmodSync(at, 0o755);
};
const calls = () => (existsSync(join(home, "calls")) ? readFileSync(join(home, "calls"), "utf8").trim().split("\n") : []);
const place = (args: string[] = [], more: PlaceDeps = {}) => cmdPlace("0.9.0", args, { env: { HOME: home, PATH: "/usr/bin:/bin" }, execPath: inApp, err: (s) => said.push(s), working: () => false, wait: 50, pause: 5, ...more });
beforeEach(() => {
  home = tempDir("shikigami-place-"); said = [];
  inApp = join(home, "Shikigami.app/Contents/Resources/bin/shikigami-arm64"); bin = join(home, ".local/bin/shikigami");
  program(inApp, "0.9.0");
});
const windows = process.platform === "win32"; // the app for Windows brings nothing along

test.skipIf(windows)("where there is none it is installed as by install.sh, and starts no service", async () => {
  expect(await place()).toBe(0);
  expect(readFileSync(bin, "utf8")).toBe(readFileSync(inApp, "utf8"));
  expect(lstatSync(bin).isSymbolicLink()).toBe(false); // the app may go
  expect(readlinkSync(join(dirname(bin), "shiki"))).toBe("shikigami");
  expect(calls()).toEqual(["0.9.0 skill install"]);
  expect(readdirSync(dirname(bin)).sort()).toEqual(["shiki", "shikigami"]);
});

test.skipIf(windows)("an older one is replaced and the services move on; the same or a newer one stays", async () => {
  program(bin, "0.8.9");
  expect(await place([bin])).toBe(0);
  expect(calls()).toEqual(["0.9.0 lark _refresh", "0.9.0 skill install"]);
  for (const v of ["0.9.0", "0.10.0"]) {
    program(bin, v);
    const before = readFileSync(bin, "utf8");
    expect(await place([bin])).toBe(NOT_OLDER);
    expect(readFileSync(bin, "utf8")).toBe(before);
  }
});

test.skipIf(windows)("one that Homebrew looks after is not touched", async () => {
  const keg = join(home, "brew/Cellar/shikigami/0.1.0/bin/shikigami");
  program(keg, "0.1.0");
  mkdirSync(dirname(bin), { recursive: true });
  symlinkSync(keg, bin);
  expect(await place([bin])).toBe(OF_BREW);
  expect(await place()).toBe(OF_BREW);
  expect(readlinkSync(bin)).toBe(keg);
  expect(calls()).toEqual([]);
});

test.skipIf(windows)("a copy that does not run leaves the old one", async () => {
  program(bin, "0.8.0"); program(inApp, "");
  expect(await place([bin])).toBe(2);
  expect(readFileSync(bin, "utf8")).toContain("0.8.0");
  expect(readdirSync(dirname(bin))).toEqual(["shikigami"]);
});

test.skipIf(windows)("quietly it waits while on-call writes, and gives up for now", async () => {
  program(bin, "0.8.0");
  expect(await place(["--quietly", bin], { working: () => true })).toBe(OTHER_RUNS);
  expect(readFileSync(bin, "utf8")).toContain("0.8.0");
  let left = 2;
  expect(await place(["--quietly", bin], { working: () => left-- > 0, wait: 5000 })).toBe(0);
});

test.skipIf(windows)("somebody else's shiki stays, and what is no installed shikigami is left alone", async () => {
  mkdirSync(dirname(bin), { recursive: true });
  symlinkSync("/nowhere", join(dirname(bin), "shiki"));
  expect(await place()).toBe(0);
  expect(readlinkSync(join(dirname(bin), "shiki"))).toBe("/nowhere");
  program(join(home, "own/tool"), "0.1.0");
  expect(await place([join(home, "own/tool")])).toBe(2);
  expect(await cmdPlace("0.9.0", [], { env: { HOME: home }, execPath: "/opt/homebrew/bin/bun", err: () => {} })).toBe(2);
});
