// What goes into the released command has to go with our licence, which is MIT. Everything that package.json's dependencies
// bring is looked at, as any of it can end up in there.
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
const ROOT = join(import.meta.dir, "..");
/** Those under the LGPL, each with where its source is. None so far: Bun's own JavaScriptCore does not come from npm. */
const LGPL: Record<string, string> = {};
const FREE = /^(MIT|ISC|0BSD|Unlicense|Zlib|BlueOak-1\.0\.0|Apache-2\.0|BSD-[23]-Clause)$/;
/** Every part of "A AND B" has to do, and one of "A OR B". */
export function fits(licence: string, name: string): boolean {
  const l = licence.replace(/[()]/g, "").trim();
  if (l.includes(" OR ")) return l.split(" OR ").some((x) => fits(x, name));
  return l.split(" AND ").every((x) => FREE.test(x.trim()) || (/^LGPL-/.test(x.trim()) && name in LGPL));
}
export function shipped(root = ROOT): { name: string; version: string; licence: string }[] {
  const seen = new Map<string, { name: string; version: string; licence: string }>();
  const read = (at: string) => JSON.parse(readFileSync(join(at, "package.json"), "utf8"));
  const find = (name: string, from: string): string | null => { for (let d = from; ; d = dirname(d)) { const at = join(d, "node_modules", name); if (existsSync(join(at, "package.json"))) return at; if (d === root || d === dirname(d)) return null; } };
  const take = (name: string, from: string, optional: boolean) => {
    const at = find(name, from);
    if (at === null) { if (optional) return; throw Error(name + " is not installed"); }
    if (seen.has(at)) return;
    const p = read(at);
    seen.set(at, { name: p.name, version: p.version, licence: typeof p.license === "string" ? p.license : "" });
    for (const n of Object.keys(p.dependencies ?? {})) take(n, at, false);
    for (const n of Object.keys(p.optionalDependencies ?? {})) take(n, at, true);
  };
  for (const n of Object.keys(read(root).dependencies)) take(n, root, false);
  return [...seen.values()];
}
test("nothing under the GPL or AGPL, or without a licence, goes into the command", () => {
  const all = shipped();
  expect(all.length).toBeGreaterThan(20);
  expect(all.filter((p) => !fits(p.licence, p.name))).toEqual([]);
});
test("which licences do", () => {
  expect(["MIT", "(MIT AND Zlib)", "(GPL-3.0-or-later OR MIT)", "Apache-2.0"].map((l) => fits(l, "x"))).toEqual([true, true, true, true]);
  expect(["GPL-3.0-or-later", "AGPL-3.0", "LGPL-2.1", "MIT AND GPL-2.0-only", "", "UNLICENSED"].map((l) => fits(l, "x"))).toEqual([false, false, false, false, false, false]);
});
