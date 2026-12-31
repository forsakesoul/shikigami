// On-call does not stand in a folder that macOS asks about, and still knows the project it was set up in.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loginItem } from "../src/platforms/lark/oncall-cli.ts";
import { project } from "../src/platforms/lark/oncall-session.ts";
import type { Desk } from "../src/platforms/lark/oncall.ts";
import { moveOut, SET_UP_IN, standsIn } from "../src/platforms/lark/service-place.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const notes = () => { const kept = new Map<string, unknown>(); return { kept, get: (k: string) => kept.get(k) ?? null, set: (k: string, v: unknown) => { kept.set(k, v); } }; };
const item = (cwd: string) => loginItem(["/Users/ann/.local/bin/shikigami", "lark", "oncall", "serve"], { cwd, path: "/usr/bin:/bin", dir: "/Users/ann/.shikigami/oncall" });

test("set up in Documents it stands in the home folder, elsewhere in the project", () => {
  const desk = notes(), home = "/Users/ann";
  expect(standsIn(desk, home + "/Documents/shop", home, true)).toBe(home);
  expect(desk.get(SET_UP_IN)).toBe(home + "/Documents/shop");
  expect(standsIn(desk, home + "/code/shop", home, true)).toBe(home + "/code/shop");
  expect(desk.get(SET_UP_IN)).toBeNull();
  expect(standsIn(desk, home + "/Documents/shop", home, false)).toBe(home + "/Documents/shop"); // Linux and Windows do not ask
});

test("an update moves a login item from before out of there, and changes nothing else in it", () => {
  const dir = tempDir("service-place-"), home = join(dir, "R&D"), docs = join(home, "Documents", "a&b <shop>"), plist = join(dir, "item.plist"), desk = notes();
  writeFileSync(plist, item(docs));
  expect(moveOut(desk, plist, home, true)).toBeTrue();
  expect(readFileSync(plist, "utf8")).toBe(item(home));
  expect(statSync(plist).mode & 0o777).toBe(process.platform === "win32" ? 0o666 : 0o600);
  expect(desk.get(SET_UP_IN)).toBe(docs);
  // The next update finds nothing to do and forgets nothing.
  expect(moveOut(desk, plist, home, true)).toBeFalse();
  expect(desk.get(SET_UP_IN)).toBe(docs);
});

test("a login item elsewhere, or somebody else's, stays as it is", () => {
  const dir = tempDir("service-place-"), plist = join(dir, "item.plist"), desk = notes();
  for (const text of [item("/Users/ann/code/shop"), item("/Users/ann/Documents/shop").replace("Shikigami oncall", "mine")]) {
    writeFileSync(plist, text);
    expect(moveOut(desk, plist, "/Users/ann", true)).toBeFalse();
    expect(readFileSync(plist, "utf8")).toBe(text);
  }
  expect(desk.kept.size).toBe(0);
});

test("sessions still start in the project it was set up in, unless the user chose another", () => {
  const dir = tempDir("service-place-"), shop = join(dir, "shop"), other = join(dir, "other"), desk = notes(), at = () => project(desk as unknown as Desk);
  mkdirSync(shop); mkdirSync(other);
  expect(at()).toBe(process.cwd());
  desk.set(SET_UP_IN, shop);
  expect(at()).toBe(shop);
  desk.set("project", other);
  expect(at()).toBe(other);
});
