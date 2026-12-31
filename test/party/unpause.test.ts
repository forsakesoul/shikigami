// #197: the user paused everything and then says in a session that it goes on.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../../src/platforms/lark/oncall-api.ts";
import type { Say } from "../../src/platforms/lark/notify.ts";
import type { Plan } from "../../src/platforms/lark/oncall-policy.ts";
import { perform } from "../../src/platforms/lark/oncall-controls.ts";
import { Desk } from "../../src/platforms/lark/oncall.ts";
import { partyCommand, type PartyCore } from "../../src/platforms/lark/party/cli.ts";
import { joinParty } from "../../src/platforms/lark/party/party.ts";
import { heldBy } from "../../src/platforms/lark/routing.ts";
import { lastWord, unpause, WORD_MS } from "../../src/platforms/lark/unpause.ts";
import { readState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const CHAT = "oc_0123456789abcdef0123456789abcdef", ME = "ou_me", S = "claude-aaaa0001";
const plan: Plan = { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] };
const before = process.env.OCS_HOME;
let desk: Desk, told: string[] = [], sent: string[][] = [];
beforeEach(async () => {
  process.env.OCS_HOME = tempDir("unpause-ocs-");
  const api = new OncallApi(ME);
  api.identity = () => ME;
  desk = new Desk(api, tempDir("unpause-"));
  desk.activeService = true;
  sent = [];
  desk.exec = async (...command) => { sent.push(command); return ""; };
  desk.set("plan", plan);
  joinParty({ chat: CHAT, owner: S, cursor: 0, tenant: null, keep: true, title: "联调群" }, process.env);
  await perform(desk, { do: "pause" }, undefined);
  told = [];
});
afterEach(() => { desk.db.close(); process.exitCode = 0; if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const tell = async (t: string, about: Say) => { told.push(t); expect(about).toMatchObject({ tier: "fyi", title: "联调群" }); };
const why = () => heldBy(readState(), CHAT, ME);
const since = () => desk.plan().exceptions![CHAT]!.since;

test("a word typed in the session after the pause ends it, and the user is told", async () => {
  expect(why()).toBe("paused");
  expect(await unpause(desk, CHAT, "zh", { session: S, typed: since() + 1_000 }, tell, since() + 2_000)).toBeTrue();
  expect(why()).toBeUndefined();
  expect(desk.plan().excluded).toEqual([]);
  expect(desk.status().coverage.manual).toEqual([]);
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("联调群");
  expect(told[0]).toContain(S);
});

test("nothing typed, typed before the pause, or long ago: it stays paused", async () => {
  for (const [typed, now] of [[undefined, 2_000], [-1, 2_000], [1_000, 1_001 + WORD_MS], [9_000, 2_000]] as const)
    expect(await unpause(desk, CHAT, "zh", { session: S, ...(typed === undefined ? {} : { typed: since() + typed }) }, tell, since() + now)).toBeFalse();
  expect(why()).toBe("paused");
  expect(told).toEqual([]);
  expect(await unpause(desk, CHAT, "zh", {}, tell)).toBeTrue(); // the user's own terminal
  expect(why()).toBeUndefined();
  expect(told).toEqual([]);
});

test("a group that the user switched off is not a session's to open, whatever was typed there", async () => {
  desk.shut({ chat: CHAT, name: "联调群", scope: "group", since: 0 });
  expect(sent.map((c) => [c[1], c.at(-2)])).toEqual([["dm", S]]);
  expect(await unpause(desk, CHAT, "zh", { session: S, typed: since() + 1_000 }, tell, since() + 2_000)).toBeFalse();
  expect([why(), told]).toEqual(["paused", []]);
});

test("it also ends while the on-call service is down", async () => {
  desk.activeService = false;
  expect(await unpause(desk, CHAT, "zh", {}, tell)).toBeTrue();
  expect(why()).toBeUndefined();
});

test("party resume says what is true: still paused with exit 1, or it goes on", async () => {
  const run = async (yes: boolean | undefined, chat = CHAT) => {
    const out: string[] = [], err: string[] = [], log = console.log, error = console.error;
    console.log = (x: string) => { out.push(x); }; console.error = (x: string) => { err.push(x); };
    process.exitCode = 0;
    try { await partyCommand(["resume", chat], { positional: ["party", "resume", chat], flags: new Map() }, "zh", process.env, { unpause: yes === undefined ? undefined : async () => { if (yes) desk.admit(CHAT); return yes; } } as unknown as PartyCore); }
    finally { console.log = log; console.error = error; }
    const code = process.exitCode;
    process.exitCode = 0;
    return { out: out.join(), err: err.join(), code };
  };
  for (const yes of [undefined, false]) {
    const no = await run(yes);
    expect(no).toMatchObject({ code: 1, out: "" });
    expect(no.err).toContain("还是暂停");
  }
  expect(await run(true)).toMatchObject({ code: 0, err: "", out: expect.stringContaining("也能发") });
  expect(why()).toBeUndefined();
  expect(await run(false)).toMatchObject({ code: 0 }); // not paused: only the count starts again
});

test("when the user typed last, from what ocs prints", () => {
  expect(lastWord(JSON.stringify({ lastHuman: { known: true, at: "2026-12-28T10:00:00.000Z", text: "go on" } }))).toBe(Date.parse("2026-12-28T10:00:00.000Z"));
  for (const x of [null, "", "{}", JSON.stringify({ lastHuman: { known: false, reason: "none" } }), JSON.stringify({ lastHuman: { known: true } })]) expect(lastWord(x)).toBeUndefined();
});
