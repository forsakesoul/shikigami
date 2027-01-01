// Those who wait for us: told once it is out, and ticked off only when they were. All invented.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { items } from "../src/platforms/lark/board.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { tellBack, wait } from "../src/platforms/lark/wait.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const S = "claude-aaaa0001", T = 1_800_000_000_000, MIN = 60_000;
const before = { ocs: process.env.OCS_HOME, lang: process.env.SHIKIGAMI_LANG };
let desk: Desk, woken: string[][], asked: string[], issue: object | null, releases: object[] | null, wake: string | null, senders: Record<string, object>, said: { mockRestore(): void };
const run = (...args: string[]) => wait(desk, args, () => S, { at: T, dir: "/work/shop", live: async () => new Set([S]) });
const NOTE = ["导出支持 CSV", "--from", "林知夏", "--chat", "oc_lin", "--under", "om_ask"];
const id = () => items(desk)[0]!.id;
beforeEach(() => {
  process.env.OCS_HOME = tempDir("back-ocs-"); process.env.SHIKIGAMI_LANG = "zh";
  woken = []; asked = []; issue = null; releases = null; senders = {}; wake = '{"stored":true,"wake":"delivered","exit":0}';
  said = spyOn(console, "log").mockImplementation(() => {});
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me";
  desk = new Desk(api, join(tempDir("back-"), "oncall"));
  desk.set("locale", "zh");
  desk.wake = (() => ({ watches: [], senders })) as never;
  desk.exec = async (...c) => {
    if (c[0] === "ocs") { woken.push(c); return wake; }
    if (c[0] !== "gh") return "";
    asked.push(c.at(-1)!);
    if (c[1] === "repo") return "acme/shop\n";
    const out = c[2]!.includes("releases") ? releases : issue;
    return out && JSON.stringify(out);
  };
});
afterEach(() => {
  said.mockRestore(); desk.db.close();
  if (before.ocs === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before.ocs;
  if (before.lang === undefined) delete process.env.SHIKIGAMI_LANG; else process.env.SHIKIGAMI_LANG = before.lang;
});

test("closed is not out: the session is woken once, after the release", async () => {
  await run(...NOTE, "--when", "#12");
  expect(items(desk)).toMatchObject([{ chat: "oc_lin", back: { to: "林知夏", under: "om_ask", when: "acme/shop#12" } }]);
  issue = { state: "open" }; releases = [];
  await tellBack(desk, T);
  issue = { state: "closed", state_reason: "completed", closed_at: new Date(T).toISOString() };
  releases = [{ published_at: new Date(T - MIN).toISOString() }];
  await tellBack(desk, T + 5 * MIN); // GitHub is not asked again so soon
  await tellBack(desk, T + 16 * MIN);
  expect(woken).toEqual([]);
  releases = [{ published_at: new Date(T + 20 * MIN).toISOString() }];
  await tellBack(desk, T + 32 * MIN);
  await tellBack(desk, T + 64 * MIN);
  expect(woken).toHaveLength(1);
  for (const x of ["林知夏", "oc_lin", "om_ask", "导出支持 CSV"]) expect(woken[0]!.at(-1)).toContain(x);
});
test("closed without being done: the session hears it once, and the user decides", async () => {
  await run(...NOTE, "--when", "acme/shop#12");
  issue = { state: "closed", state_reason: "not_planned", closed_at: new Date(T).toISOString() }; releases = [];
  await tellBack(desk, T);
  await tellBack(desk, T + 16 * MIN);
  expect(woken).toHaveLength(1);
  expect(woken[0]!.at(-1)).toContain("写的是不做");
  expect(items(desk)[0]!.back!.ready).toBeUndefined();
});
test("what cannot be read is not out, and a draft is no release", async () => {
  await run(...NOTE, "--when", "acme/shop#12");
  issue = { state: "closed", closed_at: new Date(T).toISOString() }; releases = [{ draft: true, published_at: null }];
  await tellBack(desk, T);
  issue = { state: "closed", state_reason: "completed", closed_at: new Date(T).toISOString() }; releases = null;
  await tellBack(desk, T + 16 * MIN);
  issue = null;
  await tellBack(desk, T + 32 * MIN);
  expect(woken).toEqual([]);
  expect(items(desk)[0]!.back!.ready).toBeUndefined();
});
test("a message that does not arrive is tried three times, and it stays on the list", async () => {
  await run(...NOTE, "--when", "acme/shop#12");
  issue = { state: "closed", closed_at: new Date(T).toISOString() }; releases = []; wake = null;
  for (let i = 0; i < 8; i++) await tellBack(desk, T + i * 16 * MIN);
  expect(woken).toHaveLength(3);
  expect(items(desk)[0]!.back!.ready).toBe(T);
});
test("it is ticked off only with a message that went out in that chat", async () => {
  await run(...NOTE);
  await run("ready", id());
  await tellBack(desk, T + MIN);
  expect(woken).toEqual([]); // the session said so itself
  expect(run("done", id())).rejects.toThrow("林知夏");
  senders = { om_other: { owner: S, chat: "oc_else", at: T }, om_theirs: { owner: S, chat: "oc_lin", at: T, got: true }, om_ours: { owner: S, chat: "oc_lin", at: T } };
  for (const m of ["om_none", "om_other", "om_theirs"]) expect(run("done", id(), "--sent", m)).rejects.toThrow("Not ticked off");
  await run("done", id(), "--sent", "om_ours");
  expect(items(desk)).toEqual([]);
});
test("noted once; --no-need ends it; GitHub is not asked without an issue", async () => {
  await run(...NOTE);
  await run(...NOTE);
  expect(items(desk)).toHaveLength(1);
  await tellBack(desk, T);
  expect(asked).toEqual([]);
  await run("done", id(), "--no-need");
  expect(items(desk)).toEqual([]);
});
test("wrong use says how", async () => {
  for (const args of [[...NOTE, "--for", "me"], ["x", "--when", "#1"], ["x", "--no-need"], [...NOTE, "--sent", "om_1"]]) expect(run(...args)).rejects.toThrow("oncall wait");
  expect(run(...NOTE, "--when", "soon")).rejects.toThrow("owner/repo#12");
  await run("对字段", "--for", "陈安", "--then", "改");
  expect(run("done", id(), "--no-need")).rejects.toThrow("oncall wait");
  expect(run("ready", id())).rejects.toThrow("Nobody waits");
});
