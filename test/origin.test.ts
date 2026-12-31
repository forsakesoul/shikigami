// Who set a rule for a chat: the user or a session, taken back or kept, and told once where more goes out.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { looser, noteBack, noteOrigin, origins, takenBack } from "../src/origin.ts";
import { marksOf } from "../src/mark.ts";
import { joinParty, party } from "../src/platforms/lark/party/party.ts";
import { partyCommand, type PartyCore } from "../src/platforms/lark/party/cli.ts";
import { tellLooser } from "../src/platforms/lark/rule-news.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { readState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const CHAT = "oc_0123456789abcdef0123456789abcdef", ME = "claude-aaaa0001";
const place = () => {
  const env = { OCS_HOME: tempDir("origin-") } as NodeJS.ProcessEnv;
  const core: PartyCore = { resolveOwner: () => ME, selfUser: async () => "ou_me", reportPoller: async () => {}, autostartPlan: () => null };
  joinParty({ chat: CHAT, owner: ME, cursor: 0, tenant: null, keep: true }, env);
  const run = (...rest: string[]) => partyCommand([rest[0]!, CHAT, ...rest.slice(1)], { positional: [], flags: new Map() }, "en", env, core);
  return { env, run, limit: () => party(readState(env)).members[0]!.limit ?? null };
};

test("a rule shows its origin only while it is what was noted", () => {
  const { env } = place();
  expect(origins(env)("wish", "a", "x")).toBeUndefined();
  noteOrigin({ rule: "wish", chat: "a", was: "", now: "x", by: "user" }, env, 5);
  expect(origins(env)("wish", "a", "x")).toMatchObject({ by: "user", at: 5 });
  // Something that notes nothing changed it.
  expect(origins(env)("wish", "a", "y")).toBeUndefined();
  noteOrigin({ rule: "wish", chat: "a", was: "x", now: "z", by: "session", who: ME }, env, 6);
  expect(origins(env)("wish", "a", "z")).toMatchObject({ by: "session", who: ME, was: "x" });
  // The same again by a session is not its own; by the user it is theirs from now on.
  noteOrigin({ rule: "wish", chat: "a", was: "z", now: "z", by: "session", who: "claude-other" }, env, 7);
  expect(origins(env)("wish", "a", "z")).toMatchObject({ who: ME, at: 6 });
  noteBack("wish", "a", true, env);
  expect(origins(env)("wish", "a", "x")).toMatchObject({ by: "user", at: 5 });
  expect([takenBack("wish", "a", "z", env), takenBack("wish", "a", "x", env)]).toEqual([true, false]);
  noteOrigin({ rule: "wish", chat: "a", was: "x", now: "z", by: "user" }, env, 8);
  expect(takenBack("wish", "a", "z", env)).toBe(false);
});

test("a broken file costs the origins, never the change", async () => {
  const { env, run, limit } = place();
  writeFileSync(join(env.OCS_HOME!, "rule-origins.json"), "{");
  await run("limit", "12");
  expect([limit(), looser(env)]).toEqual([12, []]);
  expect(existsSync(join(env.OCS_HOME!, "rule-origins.json.lock"))).toBe(false);
});

test("a session may tighten and loosen; only the second is for the user to look at", async () => {
  const { env, run, limit } = place();
  await run("limit", "12"); // there was no limit before
  expect(origins(env)("limit", CHAT, 12)).toMatchObject({ by: "session", who: ME, was: null });
  expect(looser(env)).toEqual([]);
  await run("limit", "30");
  expect(looser(env)).toMatchObject([{ rule: "limit", chat: CHAT, looser: { from: 12, to: 30 } }]);
  await run("limit", "off");
  expect(looser(env)).toMatchObject([{ looser: { from: 30, to: null } }]);
  await run("label", "on");
  expect(looser(env)).toHaveLength(1);
  await run("label", "off");
  expect(looser(env).map((x) => [x.rule, x.looser])).toContainEqual(["mark", { from: true, to: false }]);
  await run("acks", "skip"); await run("results", "10");
  expect([origins(env)("acks", CHAT, true)?.by, origins(env)("results", CHAT, 10)?.by, limit()]).toEqual(["session", "session", null]);
});

test("what the user took back, no session sets again; another value it may", async () => {
  const { env, run, limit } = place();
  await run("limit", "12"); await run("limit", "30");
  noteBack("limit", CHAT, true, env);
  await run("limit", "12");
  await expect(run("limit", "30")).rejects.toThrow("The user took exactly this back");
  expect(limit()).toBe(12);
  await run("limit", "20");
  expect(limit()).toBe(20);
  await run("label", "on"); await run("label", "off");
  noteBack("mark", CHAT, true, env);
  await run("label", "on");
  await expect(run("label", "off")).rejects.toThrow("took exactly this back");
  expect(marksOf(env).chats[CHAT]).toBe(true);
});

test("the user is told once, and not about what no longer holds", async () => {
  const { env, run } = place(), desk = new Desk(new OncallApi("ou_me"), tempDir("origin-desk-"));
  await run("limit", "12"); await run("limit", "30");
  await tellLooser(desk, "zh", () => 12, env); // it was changed since
  expect(notices(desk)).toEqual([]);
  await tellLooser(desk, "zh", () => 30, env);
  await tellLooser(desk, "zh", () => 30, env);
  expect(notices(desk).map((n) => [n.title, n.body])).toEqual([["会话放宽了一条规则", "每小时最多发几条，从 12 条改成 30 条。可以在总览里撤掉。"]]);
  desk.db.close();
});
