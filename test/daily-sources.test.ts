// Where a day comes from, with stand-ins for Lark. Every name and message is made up.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { dayAt, Ledger, startOf, type Deps } from "../src/daily.ts";
import { dailyPage, dailyRound, decisions, firstDay, larkDay, opens } from "../src/platforms/oncall-daily.ts";
import { recordSent, sentBy } from "../src/platforms/lark/sent-log.ts";
import { tempDir } from "./tmp.ts";

const signal = new AbortController().signal, NOW = new Date(2026, 11, 29, 9, 0).getTime(), DAY = "2026-12-28", FROM = startOf(DAY), TO = startOf("2026-12-29");
const row = (id: string, chat: string, type: string, who: string, content: string, more = {}) => ({ message_id: id, chat_id: chat, chat_type: type, chat_name: type === "group" ? "Launch" : "", create_time: "2026-12-28 10:0" + id.at(-1), msg_type: "text", content, sender: { id: who, name: who.slice(3), sender_type: who.startsWith("ou_") ? "user" : "app" }, ...more });
const db = () => { const d = new Database(":memory:"); d.run("create table local(k text primary key, v text)"); return d; };
const deskWith = (messages: object[], calls: string[][] = []) => ({ db: db(), plan: () => ({ owner: "ou_me" }), get: (k: string) => (k === "self" ? "oc_self" : null), api: { get: async (...a: string[]) => { calls.push(a); return { messages }; } } });

test("Lark: only chats where an AI sent something are read, never the user's chat with themselves", async () => {
  const calls: string[][] = [], read: string[] = [];
  const own = [row("om_2", "oc_dm", "p2p", "ou_me", "fixed", { chat_partner: { open_id: "ou_mina" } }), row("om_4", "oc_typed", "p2p", "ou_me", "typed by hand"), row("om_5", "oc_self", "p2p", "ou_me", "a request"), row("om_6", "oc_g", "group", "ou_me", "on it")];
  const reader = { chats: async () => [], agent: (m: { message_id?: unknown }) => m.message_id !== "om_4", read: async (chat: string) => { read.push(chat); return (chat === "oc_dm" ? [row("om_2", chat, "", "ou_me", "fixed"), row("om_1", chat, "", "ou_mina", "it is broken")] : [row("om_6", chat, "", "ou_me", "on it"), row("om_7", chat, "", "cli_bot", "build 5 failed"), row("om_8", chat, "", "ou_lea", "", { msg_type: "image" })]) as never; } };
  const got = await larkDay(deskWith(own, calls) as never, FROM, TO, signal, reader, (id) => (id === "om_2" ? "claude-1a2b3c4d" : ""));
  expect(read).toEqual(["oc_dm", "oc_g"]);
  expect(got.map((w) => [w.id, w.who, w.name, w.mine, w.agent, w.by])).toEqual([
    ["om_2", "ou_mina", "mina", true, true, "claude-1a2b3c4d"], ["om_1", "ou_mina", "mina", false, false, ""], ["om_6", "", "", true, true, ""], ["om_7", "", "cli_bot".slice(3), false, false, ""]]);
  expect(calls.every((c) => c[1] === "+messages-search" && c.includes("--sender"))).toBeTrue();
});

test("a send says which session made it, and the service itself says nothing", () => {
  const env = { OCS_HOME: tempDir("daily-log-") }, id = "1a2b3c4d-0000-4000-8000-000000000000";
  mkdirSync(join(env.OCS_HOME, "lark"), { recursive: true });
  appendFileSync(join(env.OCS_HOME, "lark", "agent-sent.jsonl"), "torn\n");
  recordSent({ ...env, CLAUDE_CODE_SESSION_ID: id }, { ids: ["om_1"], text: "one" }, NOW);
  recordSent({ ...env, CODEX_THREAD_ID: id }, { text: "two" }, NOW);
  recordSent(env, { ids: ["om_3"], text: "three" }, NOW);
  const by = sentBy(env);
  expect([by("om_1", "", NOW), by("om_x", "two", NOW + 1000), by("om_y", "two", NOW + 3_600_000), by("om_3", "three", NOW)]).toEqual(["claude-1a2b3c4d", "codex-3d68c345", "", ""]);
});

test("decided is what the user answered, and open is what waits, without what is secret", () => {
  const ask = (more: object) => ({ id: "a", owner: "claude-1", text: "Release v2.\nTwo services restart.", at: FROM, state: "yes", decided: FROM + 1000, ...more }) as never;
  const got = decisions([ask({}), ask({ state: "words", words: "blue", short: "Which picture?" }), ask({ via: "standing" }), ask({ by: { name: "Lea" } }), ask({ decided: TO }), ask({ state: "expired" }), ask({ phone: {} }), ask({ text: "Rotate the API key" })], FROM, TO, () => "Release");
  expect(got.map((d) => [d.how, d.words, d.name])).toEqual([["yes", undefined, "Release"], ["words", "blue", "Release"]]);
  expect(got[0]!.text).toContain("Release v2");
  const line = (more: object) => ({ id: "", own: false, what: "Fields", owner: "claude-1", since: 5, at: 5, ...more }) as never;
  const list = [line({ waits: "me", since: 1 }), line({ waits: "me", since: 2 }), line({ own: true }), line({ own: true, waits: "Mina", chat: "oc_dm" }), line({ own: true, waits: "Mina", answered: 9 }), line({ chat: "wx_1", waits: "Mum" }), line({ what: "Rotate the API key sk-abcdefghijklmnopqrstuvwxyz123456" })];
  expect(opens(list, [ask({ at: 2, to: { people: [{ id: "x", name: "Lea" }] } })], () => "S").map((o) => [o.waits, o.chat, o.name])).toEqual([["me", undefined, "S"], ["Lea", undefined, "S"], ["", undefined, "S"], ["Mina", "oc_dm", "S"], ["", undefined, "S"]]);
});

test("one look: today is counted, yesterday is made and told once, in the morning and without a word of it", async () => {
  const ledger = new Ledger(":memory:"), told: string[] = [], word = (at: number, id: string) => ({ app: "lark", chat: "oc_dm", where: "Mina", direct: true, id, at, who: "ou_mina", name: "Mina", text: "Fixed", mine: true, agent: true });
  let now = new Date(2026, 11, 29, 4, 30).getTime(), asked = 0;
  const d: Deps = { now: () => now, ledger, lang: () => "en", sent: async () => [word(now - 1000, "t1")], gather: async () => ({ words: [word(FROM + 1000, "y1")], work: [], decided: [], open: [] }),
    ask: async () => { asked++; return { ok: true, text: JSON.stringify({ headline: "Fixed", matters: [{ title: "Sign-in", outcome: "Fixed", state: "done", waits: null, people: [], lines: [1], again: null }] }) }; } };
  const state = { looked: 0 }, look = () => dailyRound(d, DAY, state, signal, async (day) => { told.push(day); });
  await look();
  expect([asked, told, ledger.counts("2026-12-29").sent, ledger.report(DAY)?.matters.length]).toEqual([1, [], 1, 1]);
  await look(); // nothing is due, so today's comes next
  expect([asked, ledger.report("2026-12-29")?.partial]).toEqual([1, true]);
  now = NOW;
  await look(); await look();
  expect([asked, told]).toEqual([1, [DAY]]);
});

test("the page: the last day with something, today without an AI, and no day of the future", () => {
  const ledger = new Ledger(":memory:"), desk = { db: db(), get: () => null }, page = dailyPage(() => desk as never, () => ledger, () => NOW, () => [{ at: FROM, project: "starmap" }], (use) => use(() => "Payments"));
  expect(firstDay(ledger, FROM + 5, NOW)).toBe(DAY);
  expect(firstDay(ledger, null, NOW)).toBe(DAY); // it stays
  expect(page.view("")).toMatchObject({ day: "2026-12-29", ready: false, matters: [], days: {} });
  ledger.record([{ app: "lark", chat: "oc", where: "", direct: true, id: "1", at: FROM + 5, who: "ou_a", name: "A", text: "x", mine: true, agent: true }]);
  ledger.put({ day: DAY, made: NOW, headline: "H", matters: [{ id: "m", title: "T", outcome: "", state: "done", who: "ou_a", name: "A", group: false, others: [], app: "lark", chat: "oc", where: "", from: FROM, to: FROM, sent: 1, session: "", sessionName: "", life: false }], decided: [], open: [], tries: 1 });
  expect(page.view("")).toMatchObject({ day: DAY, first: DAY, today: dayAt(NOW), ready: true, headline: "H", people: 1, sent: 1, days: { [DAY]: 1 }, matters: [{ title: "T", waits: "", again: false, from: new Date(FROM).toISOString() }] });
  expect(page.view(DAY, true)).toMatchObject({ matters: [{ title: "T", name: "A", who: "", chat: "", session: "" }] });
  expect(page.view("2027-01-05")).toMatchObject({ day: DAY });
  expect(page.view("../x")).toMatchObject({ day: DAY, steps: [] });
  const did = [{ at: FROM + 9, by: "claude-1", what: "Paused the job", undo: "Resume it" }, { at: FROM + 86_400_000 * 9, by: "claude-1", what: "Later", undo: "-" }];
  desk.db.run("insert into local(k,v) values('mandate:free',?)", [JSON.stringify({ id: "free", owner: "*", with: [], text: "", by: "", at: 0, until: 9e15, did })]);
  expect(page.view(DAY)).toMatchObject({ steps: [{ text: "Paused the job", undo: "Resume it", at: new Date(FROM + 9).toISOString(), session: "claude-1", name: "Payments" }] });
  expect(page.view(DAY, true)).toMatchObject({ steps: [{ session: "", name: "Payments" }] });
  expect(page.latest()).toMatchObject({ latest: DAY, count: 1 });
  expect(page.view("")).toMatchObject({ year: 2026 });
  expect(page.year(2026)).toMatchObject({ year: 2026, matters: 1, people: 1, top: [{ name: "A", n: 1 }], latest: new Date(FROM + 5).toISOString(), sessions: { count: 1, latest: new Date(FROM).toISOString() } });
  expect([page.year(2025), page.year(NaN), page.year(2027)]).toEqual([undefined, undefined, undefined]);
});
