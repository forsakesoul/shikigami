// Colleagues in Lark after a move to another computer, where everybody has another ID. All names are made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { dailyPath, Ledger } from "../src/daily.ts";
import { Matters, memoryPath } from "../src/matters.ts";
import { adopt, asColleagues, brought, colleagues, meetAgain, meetNext, movedView, renameIn } from "../src/platforms/lark/moved.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { packAll } from "../src/platforms/oncall-backup.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const kit = { id: "ou_oldkit", chat: "oc_kit", name: "Kit" }, robin = { id: "ou_oldrobin", chat: "oc_robin", name: "Robin" };
let env: NodeJS.ProcessEnv, desk: Desk, asked: string[][], people: Record<string, object[]>;
const user = (open_id: string, p2p_chat_id: string, localized_name: string) => ({ open_id, p2p_chat_id, localized_name });
const all = async () => { for (let i = 0; i < 50 && await meetNext(desk, env); i++); };
const come = (...who: (typeof kit)[]) => { brought(desk, "ou_oldme", "oc_self", who, 5); expect(adopt(desk, "ou_me", "oc_self")).toBe(true); };
beforeEach(() => {
  const root = tempDir("colleagues-");
  env = { HOME: root, SHIKIGAMI_HOME: join(root, "shiki"), OCS_HOME: join(root, "ocs") };
  mkdirSync(join(root, "shiki", "oncall"), { recursive: true });
  desk = new Desk(new OncallApi(), join(root, "shiki", "oncall"));
  desk.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, excluded: [], targets: {} });
  desk.api.identity = () => "ou_me";
  asked = []; people = {};
  desk.api.get = async (...a: string[]) => { asked.push(a); const q = a[a.indexOf("--query") + 1]!; const r = people[q]; if (!r) throw Error("no network"); return { users: r }; };
});
afterEach(() => desk.db.close());

test("who has the same direct chat gets what was noted, everywhere", async () => {
  desk.set("who:ou_oldkit", { id: "ou_oldkit", boss: "ou_oldrobin" });
  const l = new Ledger(dailyPath(env)); l.db.run("insert into sent(id,day,who) values('1','2026-05-20','ou_oldkit')"); l.close();
  const m = new Matters(memoryPath(env), { reports: () => [], people: () => [], notes: () => [], sessions: () => [] } as never);
  m.db.run("insert into link values('m','person','ou_oldkit','lark','Kit',1,'with')"); m.db.run("insert into words values('person','ou_oldkit','kit','plans')"); m.close();
  people = { Kit: [user("ou_other", "oc_other", "Kit"), user("ou_newkit", "oc_kit", "Kit")], Robin: [user("ou_newrobin", "oc_robin", "Robin")] };
  come(kit, robin);
  expect(movedView(desk)).toEqual({ met: 0, all: 5, busy: true });
  await all();
  expect(movedView(desk)).toEqual({ met: 2, all: 5, busy: false });
  expect([desk.get<object>("who:ou_newkit"), desk.get("who:ou_oldkit")]).toEqual([{ id: "ou_newkit", boss: "ou_newrobin" }, undefined]);
  const one = (path: string, q: string) => { const db = new Database(path, { readonly: true }); try { return db.query(q).values().flat(); } finally { db.close(); } };
  expect(one(dailyPath(env), "select who from sent")).toEqual(["ou_newkit"]);
  expect(one(memoryPath(env), "select ref from link")).toEqual(["ou_newkit"]);
  expect(one(memoryPath(env), "select ref from words where words match 'plans'")).toEqual(["ou_newkit"]);
});

test("a name alone is nobody", async () => {
  desk.set("who:ou_oldkit", { id: "ou_oldkit" });
  people = { Kit: [user("ou_newkit", "oc_else", "Kit")], Robin: [{ open_id: "ou_newrobin", localized_name: "Robin" }] };
  come(kit, robin);
  await all();
  expect(movedView(desk)).toEqual({ met: 0, all: 5, busy: false });
  expect([desk.get<object>("who:ou_oldkit"), desk.get("who:ou_newkit")]).toEqual([{ id: "ou_oldkit" }, undefined]);
});

test("the user, or somebody who was met, is not taken for another; two with one chat are nobody", async () => {
  people = { Kit: [user("ou_me", "oc_kit", "Kit")], Robin: [user("ou_a", "oc_robin", "Robin"), user("ou_b", "oc_robin", "Robin")] };
  come(kit, robin);
  await all();
  expect(movedView(desk)!.met).toBe(0);
  people = { Kit: [user("ou_a", "oc_kit", "Kit")] };
  come(kit, { ...kit, id: "ou_oldtwin" });
  await all();
  expect(movedView(desk)!.met).toBe(1);
});

test("not reached is tried again, and given up some time", async () => {
  come(kit);
  await meetNext(desk, env);
  expect(movedView(desk)).toEqual({ met: 0, all: 5, busy: true });
  people = { Kit: [user("ou_newkit", "oc_kit", "Kit")] };
  await all();
  expect(movedView(desk)!.met).toBe(1);
  people = {}; asked = [];
  come(robin);
  await all();
  expect([asked.length, movedView(desk)!.busy]).toEqual([5, false]);
});

test("somebody else signed in: nobody is looked for", async () => {
  come(kit);
  desk.api.identity = () => "ou_stranger";
  expect([await meetNext(desk, env), asked.length]).toEqual([false, 0]);
  brought(desk, "ou_oldme", "oc_self", [kit], 1);
  expect([adopt(desk, "ou_stranger", "oc_theirs"), movedView(desk)]).toEqual([false, undefined]);
});

test("what is noted under the new ID stays, and an older copy is brought up again", async () => {
  desk.set("who:ou_oldkit", { from: "old" }); desk.set("who:ou_newkit", { from: "here" });
  people = { Kit: [user("ou_newkit", "oc_kit", "Kit")] };
  come(kit);
  await all();
  expect([desk.get<object>("who:ou_newkit"), desk.get("who:ou_oldkit")]).toEqual([{ from: "here" }, undefined]);
  desk.db.run("delete from local where k='who:ou_newkit'"); desk.set("who:ou_oldkit", { from: "copy" });
  meetAgain(desk, env);
  expect(desk.get<object>("who:ou_newkit")).toEqual({ from: "copy" });
});

test("the file has them with their direct chat, and is made without them when Lark cannot be reached", async () => {
  desk.set("self", "oc_self");
  desk.set("fact:1", { id: "1", who: "ou_kit", by: "ou_me", other: "ou_robin" });
  const plain = await packAll(() => desk, env);
  expect([plain.people, plain.self, plain.all! > 0]).toEqual([undefined, "oc_self", true]);
  desk.api.get = async () => ({ users: [user("ou_kit", "oc_kit", "Kit"), { open_id: "ou_robin", localized_name: "Robin" }, user("ou_stranger", "oc_x", "Lou")] });
  expect((await packAll(() => desk, env)).people).toEqual([{ id: "ou_kit", chat: "oc_kit", name: "Kit" }]);
  asked = [];
  desk.api.get = async (...a: string[]) => { asked.push(a); return { users: [] }; };
  await colleagues(desk, Array.from({ length: 45 }, (_, i) => "ou_" + i));
  expect(asked.length).toBe(3);
});

test("a file may say anything", () => {
  expect(asColleagues([kit, null, 1, { ...kit, id: "x' or 1" }, { ...kit, chat: "" }, { ...kit, name: 3 }])).toEqual([kit]);
  expect(asColleagues("no")).toEqual([]);
});

test("one ID that begins like another is left alone", () => {
  const db = new Database(":memory:");
  db.run("create table t(k text primary key, v text)"); db.run("insert into t values('a','ou_1 ou_12')");
  renameIn(db, [["ou_1", "ou_9"]]);
  expect(db.query("select v from t").values()).toEqual([["ou_9 ou_12"]]);
});
