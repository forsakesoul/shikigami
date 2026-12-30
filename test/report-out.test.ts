import { expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { A_DAY, settle, type OutDeps } from "../src/report-out.ts";
import { cmdReport, Reports, type Mode } from "../src/report.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

const T = Date.parse("2026-01-10T00:00:00Z");
function setup(o: { mode?: Mode; issues?: object[]; verdict?: object | null; login?: boolean } = {}) {
  const dir = tempDir("shikigami-report-out-"), gh = join(dir, "gh");
  writeFileSync(gh, ["#!/bin/sh", "d='" + dir + "'", 'if [ "$1" = auth ]; then exit ' + (o.login === false ? 1 : 0) + "; fi", 'if [ "$2" = list ]; then echo "[]"; exit 0; fi', 'if [ "$2" = view ]; then echo "{\\"comments\\":[]}"; exit 0; fi',
    'echo "$2 $3" >> "$d/calls"; cat > /dev/null; echo https://github.com/a/b/issues/7'].join("\n") + "\n");
  chmodSync(gh, 0o755);
  const env = { SHIKIGAMI_HOME: join(dir, "home"), HOME: dir, SHIKIGAMI_REPORT_GH: gh, SHIKIGAMI_REPORT_REPO: "a/b", PATH: process.env.PATH }, store = new Reports(env);
  if (o.mode) store.choose(o.mode);
  let now = T, asked = 0;
  const told: string[][] = [], urls: string[] = [];
  const deps: OutDeps = {
    fetch: async (url) => { urls.push(url); return Response.json(url.includes("/releases") ? [{ tag_name: "v2.0.0", published_at: "2026-01-05T00:00:00Z" }] : (o.issues ?? [])); },
    ask: async () => { asked++; return o.verdict === null ? { ok: false } as never : { ok: true, text: JSON.stringify(o.verdict ?? { same: 0, private: false }) } as never; },
    now: () => now, version: "1.0.0", lang: "en", me: () => "claude-0a1b2c3d", tell: (...x) => { told.push(x); },
  };
  const note = (text: string) => { cmdReport([text], { env, version: "1.0.0", lang: "en", log: () => {}, err: () => {}, names: () => [], now: () => now }); return store.all().at(-1)!.id; };
  return { store, note, told, urls, asked: () => asked, go: () => settle(env, deps), later: (ms: number) => { now += ms; }, calls: () => (existsSync(join(dir, "calls")) ? readFileSync(join(dir, "calls"), "utf8").trim().split("\n") : []) };
}
const issue = (more: object) => ({ number: 5, title: "party read stops at fifty messages", html_url: "https://github.com/a/b/issues/5", body: "", state: "open", ...more });

test("nothing goes out unless the user chose it, nor a word of the report to GitHub", async () => {
  for (const mode of ["ask", "local"] as const) {
    const s = setup({ mode }), id = s.note("party read stops at fifty messages.");
    await s.go();
    expect(s.calls()).toEqual([]);
    expect(s.store.load(id)).toMatchObject({ owner: "claude-0a1b2c3d", looked: T });
    expect(s.urls.join(" ")).not.toContain("fifty");
  }
});

test("auto: looked through first, a few a day, and each once", async () => {
  const s = setup({ mode: "auto" });
  for (const x of ["alpha breaks", "bravo hangs", "charlie is slow", "delta fails"]) { s.note(x); s.later(1); }
  await s.go(); await s.go();
  expect(s.calls()).toHaveLength(A_DAY);
  s.later(25 * 3_600_000);
  await s.go();
  expect(s.calls()).toHaveLength(4);
});

test("auto: private, a secret, no AI or no login keeps it here", async () => {
  for (const o of [{ verdict: { same: 0, private: true } }, { verdict: null }, { verdict: { same: 0 } }, { login: false }]) {
    const s = setup({ mode: "auto", ...o });
    s.note("alpha breaks");
    await s.go();
    expect(s.calls()).toEqual([]);
  }
  const s = setup({ mode: "auto" });
  s.note("alpha breaks with token=abcdef123456");
  await s.go();
  expect(s.calls()).toEqual([]);
});

test("what was looked through while the user looks first does not go out unseen by the AI later", async () => {
  const s = setup();
  s.note("alpha breaks");
  await s.go();
  expect(s.asked()).toBe(0);
  s.store.choose("auto");
  await s.go();
  expect(s.calls()).toEqual([]);
});

test("the same as an open issue is added to it", async () => {
  const s = setup({ mode: "auto", issues: [issue({})], verdict: { same: 5, private: false } });
  s.note("party read stops at fifty messages.");
  await s.go();
  expect(s.calls()).toEqual(["comment 5"]);
});

test("repaired in a newer version: the session hears it, nothing is reported", async () => {
  const s = setup({ mode: "auto", issues: [issue({ state: "closed", state_reason: "completed", closed_at: "2026-01-04T00:00:00Z" })], verdict: { same: 5, private: false } });
  const id = s.note("party read stops at fifty messages.");
  await s.go();
  expect(s.calls()).toEqual([]);
  expect(s.store.load(id)!.fixed).toBe("v2.0.0");
  expect(s.told[0]![0]).toBe("claude-0a1b2c3d");
  expect(s.told[0]![1]).toContain("v2.0.0");
});
