// The app's side of the copies: what it may ask for, and what it is told. All names are made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { sameUser } from "../src/platforms/lark/moved.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { backupPage, movedHere } from "../src/platforms/oncall-backup.ts";
import { makeCopy } from "../src/backup.ts";
import type { Sessions } from "../src/sessions/index.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const before = process.env.OCS_HOME, PASS = "seven green otters";
let env: NodeJS.ProcessEnv, desk: Desk, s: AppSession, may: boolean;
const place = () => { const root = tempDir("app-backup-"); mkdirSync(join(root, "shiki", "oncall"), { recursive: true }); return { HOME: root, SHIKIGAMI_HOME: join(root, "shiki"), OCS_HOME: join(root, "ocs") } as NodeJS.ProcessEnv; };
const start = async (people = true) => {
  s = new AppSession(desk, { now: () => Date.now(), mayAct: async () => may, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({ list: () => [] }) as unknown as Sessions, backup: backupPage(() => desk, env) });
  await send({ id: 1, do: "hello", protocol: PROTOCOL, people });
};
const send = (m: object) => s.handle(JSON.stringify(m)) as Promise<{ ok?: any; ask?: { question: string; name: string; detail?: string }; error?: string }>;
const act = (what: string, more: object = {}) => send({ id: 1, do: "act", act: { do: what, ...more } });
const yes = async (r: Awaited<ReturnType<typeof act>>) => send({ id: 1, do: "confirm", question: r.ask!.question });
beforeEach(async () => {
  env = place(); process.env.OCS_HOME = env.OCS_HOME; may = true;
  desk = new Desk(new OncallApi(), join(env.SHIKIGAMI_HOME!, "oncall"));
  desk.api.get = async () => ({ users: [] }); // nobody is asked for real
  desk.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, excluded: [], targets: { oc_kit: { chat: "oc_kit", name: "Kit", scope: "person", since: 1, peer: "ou_kit" } } });
  desk.set("self", "oc_self"); desk.set("leave:me", { from: "2020-01-01", to: "2099-01-01", by: "ou_me", at: 1, rules: [] });
  await start();
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("going back asks first, and is not there for a phone", async () => {
  const c = makeCopy("day", env)!;
  desk.set("fact:1", { id: "1" });
  expect((s.state() as any).backup.list).toMatchObject([{ id: c.id, why: "day" }]);
  const q = await act("bk-back", { id: c.id });
  expect(desk.get("paused")).toBeUndefined();
  await yes(q);
  expect(desk.get("fact:1")).toBeUndefined();
  expect((s.state() as any).backup.last).toMatchObject({ other: [] });
  expect(await act("bk-back", { id: "nope" })).toMatchObject({ error: "gone" });
  await start(false);
  expect((s.state() as any).backup).toBeUndefined();
  for (const x of ["bk-back", "bk-save", "bk-open"]) expect([x, (await act(x, { id: c.id, text: PASS })).error !== undefined]).toEqual([x, true]);
});

test("a file: what is wrong is said by its kind, and nothing is done for a build that may not act", async () => {
  const path = join(env.HOME!, "a.sgbackup");
  expect(await act("bk-save", { id: path, text: "short" })).toMatchObject({ error: "file" });
  may = false;
  expect(await act("bk-save", { id: path, text: PASS })).toMatchObject({ error: "readonly" });
  may = true;
  expect(await act("bk-save", { id: path, text: PASS })).toEqual({ id: 1, ok: {} } as object);
  const wrong = await act("bk-open", { id: path, text: "not that one" });
  expect(wrong).toMatchObject({ error: "password" });
  expect(JSON.stringify(wrong)).not.toContain("not that one");
  expect(await act("bk-open", { id: join(env.HOME!, "none"), text: PASS })).toMatchObject({ error: "file" });
});

test("on a new computer going on asks once whether the old one is stopped", async () => {
  const path = join(env.HOME!, "a.sgbackup");
  await act("bk-save", { id: path, text: PASS });
  desk.db.close();
  env = place(); process.env.OCS_HOME = env.OCS_HOME;
  desk = new Desk(new OncallApi(), join(env.SHIKIGAMI_HOME!, "oncall"));
  desk.api.get = async () => ({ users: [] });
  desk.prepare();
  await start();
  const q = await act("bk-open", { id: path, text: PASS });
  expect(q.ask!.detail).toContain("another computer");
  expect(desk.plan()).toBeUndefined();
  await yes(q);
  expect((s.state() as any).backup.last).toMatchObject({ moved: true });
  const stopped = await act("resume");
  expect(stopped.ask).toBeDefined();
  expect(Object.keys(desk.plan().targets)).toEqual([]);
  expect(await yes(stopped)).toMatchObject({ error: "failed" }); // not signed in to Lark here
  expect(movedHere(desk)).toBeDefined();
  // The app of this computer has another ID for the same user, and for everybody else.
  desk.api.identity = () => "ou_new";
  desk.api.self = (async () => [{ chat_id: "oc_self", message_id: "om_1" }]) as never;
  expect([await sameUser(desk, "ou_new")]).toEqual([true]);
  await desk.configure();
  expect(desk.get<any>("paused").targets.oc_kit).toEqual({ chat: "oc_kit", name: "Kit", scope: "person", since: 1 });
  expect(desk.get<any>("leave:me").by).toBe("ou_new");
  expect(await yes(await act("resume"))).toEqual({ id: 1, ok: {} } as object);
  expect([Object.keys(desk.plan().targets), movedHere(desk)]).toEqual([["oc_kit"], undefined]);
  await act("pause");
  expect((await act("resume")).ask).toBeUndefined();
});

test("somebody else who signs in there gets nothing of it", async () => {
  desk.set("moved-lark", { owner: "ou_me", self: "oc_self" }); desk.set("paused", { all: false, targets: { oc_kit: {} }, groups: [] });
  desk.api.identity = () => "ou_other";
  desk.api.self = (async () => [{ chat_id: "oc_another", message_id: "om_1" }]) as never;
  expect(await sameUser(desk, "ou_other")).toBeFalse();
  await desk.configure();
  expect(desk.get("paused")).toBeNull();
});
