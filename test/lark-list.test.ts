// #360: `list` answers for one chat, message or session, `status` says how much and what is wrong, and every command explains its own flags.
import { afterEach, expect, spyOn, test } from "bun:test";
import { cmdLark, LARK_FLAGS, larkHelp } from "../src/platforms/lark/cli.ts";
import { commandHelp, explained } from "../src/platforms/lark/help.ts";
import { joinParty } from "../src/platforms/lark/party/party.ts";
import { LOCALES } from "../src/i18n.ts";
import { registerWatch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();
const home = process.env.OCS_HOME;
afterEach(() => { if (home === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = home; });

const A = "claude-aaaa0001", B = "claude-bbbb0002";
async function setup() {
  const dir = tempDir("lark-list-"), env = { ...process.env, OCS_HOME: dir, PATH: dir }; // no ocs there: who runs is not known
  process.env.OCS_HOME = dir;
  const watch = (id: string, chat: string, owner: string) => registerWatch({ id, chat, as: "user", owner, ttlMs: 3_600_000, chatWide: false, position: 1 }, env, Date.now());
  watch("om_first0001", "oc_atlas0001", A); watch("om_second001", "oc_atlas0001", B); watch("om_third0001", "oc_starmap01", B);
  joinParty({ chat: "oc_atlas0001", owner: B, cursor: 0, tenant: null, keep: true }, env);
  return async (positional: string[], flags: [string, string | true][] = []) => {
    const out: string[] = [], log = spyOn(console, "log").mockImplementation((x: unknown) => { out.push(String(x)); }), error = spyOn(console, "error").mockImplementation(() => {});
    try { await cmdLark({ positional, flags: new Map(flags) }, "en", env); } finally { log.mockRestore(); error.mockRestore(); }
    return out.join("\n");
  };
}
const ids = (text: string) => [...new Set(text.match(/om_[a-z]+\d+/g) ?? [])].sort();

test("list, of everything, one chat, one message or one session", async () => {
  const lark = await setup();
  expect(ids(await lark(["list"]))).toEqual(["om_first0001", "om_second001", "om_third0001"]);
  const chat = await lark(["list", "oc_atlas0001"]);
  expect([ids(chat), chat.split("\n").length]).toEqual([["om_first0001", "om_second001"], 3]); // and who follows the group
  expect(ids(await lark(["list", "om_third0001"]))).toEqual(["om_third0001"]);
  expect(ids(await lark(["list", A.toUpperCase()]))).toEqual(["om_first0001"]);
  expect((JSON.parse(await lark(["list", "oc_starmap01"], [["json", true]])) as { id: string }[]).map((w) => w.id)).toEqual(["om_third0001"]);
  expect(await lark(["list", "oc_nobody001"])).toContain("nobody watches oc_nobody001");
});

test("a wrong flag is named, with what the command does take", async () => {
  const lark = await setup();
  const wrong = await lark(["list"], [["chat", "oc_atlas0001"]]).then(() => "", (e: Error) => e.message);
  expect(wrong).toStartWith("shikigami lark list has no --chat\n");
  expect(wrong).toContain("--json");
  expect(wrong).not.toContain("handoff");
});

test("status counts and does not list", async () => {
  const lark = await setup(), said = await lark(["status"]);
  expect(said).toContain("3 watched message(s) in 2 chat(s)");
  expect(ids(said)).toEqual([]);
  expect(JSON.parse(await lark(["status"], [["json", true]]))).toMatchObject({ watches: 3, members: [{ chat: "oc_atlas0001" }] });
});

test("every command explains each of its flags, in four languages", () => {
  const { desk, party, ...own } = LARK_FLAGS; // these two have pages of their own
  expect(Object.fromEntries(Object.entries(explained()).map(([k, f]) => [k, f.toSorted()]))).toEqual(Object.fromEntries(Object.entries(own).map(([k, f]) => [k, f.toSorted()])));
  for (const lang of LOCALES) for (const k of Object.keys(own)) expect(larkHelp([k], lang)).toBe(commandHelp(k, lang)!);
});
