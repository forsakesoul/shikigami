// WeCom's messages as WeChat has them, with a made-up wechat-use. Every name, id and text here is invented.
import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { setLeave } from "../src/platforms/lark/away.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { platformCommand } from "../src/platforms/index.ts";
import { wecomDrafts, wecomPage, wecomTells, wecomView } from "../src/platforms/oncall-wecom.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { cmdWecom } from "../src/platforms/wecom/cli.ts";
import { TELL_AFTER, Wecom } from "../src/platforms/wecom/desk.ts";
import { wecomSource } from "../src/platforms/wecom/source.ts";
import { COPIED_MS } from "../src/platforms/wecom/state.ts";
import { wecomTexts } from "../src/platforms/wecom/words.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
const T0 = new Date(2026, 11, 28, 10, 0).getTime(), MIN = 60_000, LIN = "direct:lin", TEAM = "group:team", logged = console.log;
afterEach(() => { console.log = logged; });

interface Given { id: string; at: number; self?: boolean | null; from?: string; text?: string; kind?: string; named?: boolean }
function setup() {
  const env = { OCS_HOME: tempDir("ocs-wecom-"), SHIKIGAMI_HOME: tempDir("shikigami-wecom-"), HOME: tempDir("home-") }, clock = { at: T0 }, calls: string[][] = [], shown: number[] = [];
  const site = { account: "acc-one", none: false, fail: undefined as string | undefined, there: true, chats: [{ chat: LIN, name: "Lin", kind: "direct" }, { chat: TEAM, name: "Build team", kind: "group" }] as { chat: string; name: string; kind: string }[], rows: { [LIN]: [], [TEAM]: [] } as Record<string, Given[]>, more: false };
  const run: CliRun = async (args) => {
    calls.push([...args]);
    if (site.fail !== undefined) return { code: 1, stdout: "", stderr: site.fail };
    const say = (x: object) => ({ code: 0, stdout: JSON.stringify({ v: 1, account: site.account, ...x }), stderr: "" });
    if (args[1] === "chats") return say(site.none ? { state: "none", chats: [] } : { state: "ok", chats: site.chats.map((c) => ({ ...c, last_at: Math.max(0, ...(site.rows[c.chat] ?? []).map((r) => Math.floor(r.at / 1000))) })) });
    const since = Number(args[args.indexOf("--since") + 1]);
    return say({ chat: args[2], more: site.more, rows: (site.rows[args[2]!] ?? []).filter((r) => Math.floor(r.at / 1000) >= since).map((r) => ({ id: r.id, at: Math.floor(r.at / 1000), sender: { id: "u", name: r.from ?? "Lin" }, self: r.self === undefined ? false : r.self, kind: r.kind ?? "text", text: r.text ?? "", mentions_me: r.named ?? null })).reverse() });
  };
  const d = new Wecom(env, () => (site.there ? wecomSource(run) : null), { now: () => clock.at, show: async () => { shown.push(clock.at); return true; } });
  const write = (chat: string, ...rows: Given[]) => { site.rows[chat]!.push(...rows); };
  const later = async (ms = MIN) => { clock.at += ms; return d.look(); };
  const item = (chat = LIN) => d.state().items.find((i) => i.chat === chat);
  const pause = () => {
    const dir = join(env.SHIKIGAMI_HOME, "oncall");
    mkdirSync(dir, { recursive: true });
    const db = new Database(join(dir, "desk.sqlite"));
    db.exec("create table if not exists local(k text primary key, v text); insert or replace into local values('paused','{}')");
    db.close();
  };
  return { env, clock, calls, site, d, shown, write, later, item, pause };
}
/** An AI that answers with this. */
function writer(answer: string | null | (() => string | null)) {
  const spawned: string[] = [];
  const agent = ((op: string, ...a: string[]) => {
    if (op === "spawn") { spawned.push(a.at(-1)!); return {}; }
    if (op === "result") return { id: a[0], state: "ended", code: 0, residual: false, reply: JSON.stringify({ reply: typeof answer === "function" ? answer() : answer }) };
    return {};
  }) as Desk["agent"];
  return { agent, spawned };
}
const main = () => { const m = new Desk({ identity: () => "ou_me" } as never, tempDir("wecom-desk-")); m.set("locale", "en"); return m; };

test("wecom · off by default: the service reads nothing until the user turns it on, and nothing from before that", async () => {
  const f = setup();
  f.write(LIN, { id: "m0", at: T0 - MIN, text: "An old one" });
  expect(await f.d.look()).toBe("off");
  expect(f.calls).toEqual([]);
  f.d.turn(true);
  expect(await f.d.look()).toBe("ok");
  expect(f.d.state()).toMatchObject({ on: true, found: "some", items: [] });
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Is the build out?" });
  await f.later();
  expect(f.item()).toMatchObject({ chat: LIN, before: [{ id: "m0" }], lines: [{ id: "m1", from: "Lin", text: "Is the build out?" }] });
  expect(statSync(join(f.env.OCS_HOME, "wecom", "waiting.json")).mode & 0o777).toBe(0o600);
  const reads = f.calls.filter((c) => c[1] === "history").length;
  await f.later();
  expect(f.calls.filter((c) => c[1] === "history").length).toBe(reads); // nothing new there
  expect(f.d.state().items).toHaveLength(1);
});

test("wecom · nothing was ever passed on: that is said, with the two switches", async () => {
  const f = setup(), out: string[] = [];
  f.site.none = true;
  console.log = (x: string) => { out.push(x); };
  await cmdWecom({ positional: ["on"], flags: new Map() }, "en", f.d);
  const said = JSON.parse(out[0]!) as { on: boolean; next: string; switches: string[] };
  expect(said).toMatchObject({ on: true, beta: true, next: wecomTexts("en").none });
  expect(said.switches).toHaveLength(2);
  expect(wecomView(f.d, f.env)).toMatchObject({ on: true, found: "none", trouble: "" });
  // And once it works, no more of it.
  f.site.none = false;
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Hello" });
  await f.later();
  expect(wecomView(f.d, f.env)).toMatchObject({ found: "some", items: [{ name: "Lin", group: false }] });
});

test("wecom · only a reminder without the text: no draft, and the company's switch is named", async () => {
  const f = setup(), ai = writer("x");
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, kind: "reminder", text: "You have a message" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toEqual([]);
  expect(f.d.state().found).toBe("reminder");
  expect(f.item()).toMatchObject({ why: "unread", lines: [{ text: "", kind: "reminder" }] });
});

test("wecom · direct chats need no word, groups are chosen one by one", async () => {
  const f = setup();
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "One" });
  f.write(TEAM, { id: "g1", at: T0 + MIN, from: "Owen", text: "Two" });
  await f.later();
  expect(f.d.state().items.map((i) => i.chat)).toEqual([LIN]);
  f.clock.at += 1_000;
  expect(f.d.cover(LIN, true)).toBeFalse();
  expect(f.d.cover(TEAM, true)).toBeTrue();
  await f.later();
  expect(f.item(TEAM)).toBeUndefined(); // from before it was chosen
  f.write(TEAM, { id: "g2", at: f.clock.at + MIN, from: "Owen", text: "Three" });
  await f.later();
  expect(f.item(TEAM)).toMatchObject({ lines: [{ id: "g2", from: "Owen" }] });
  f.d.cover(TEAM, false);
  expect(f.item(TEAM)).toBeUndefined();
});

test("wecom · an answer of the user's own that WeChat shows ends it", async () => {
  const f = setup();
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Is it out?" });
  await f.later();
  f.write(LIN, { id: "m2", at: T0 + 2 * MIN, self: true, text: "Yes" });
  await f.later();
  expect(f.item()).toBeUndefined();
  f.write(LIN, { id: "m3", at: T0 + 3 * MIN, text: "Thanks. And the notes?" });
  await f.later();
  expect(f.item()).toMatchObject({ before: [{ id: "m1" }, { id: "m2", mine: true }], lines: [{ id: "m3" }] });
});

test("wecom · two messages in the same second are both read, and each once", async () => {
  const f = setup();
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "One" });
  await f.later();
  f.write(LIN, { id: "m2", at: T0 + MIN, text: "Two" });
  f.clock.at += 2_000;
  await f.d.look();
  expect(f.item()!.lines.map((l) => l.id)).toEqual(["m1", "m2"]);
});

test("wecom · a draft knows who is on leave and who has left", async () => {
  const f = setup(), ai = writer("Nora is back on the 5th."), main = new Desk(undefined, tempDir("wecom-main-"));
  main.set("left", { owner: "ou_me", asked: {}, chatted: 0, people: { ou_tom: { name: "Tom Reed", at: T0 } } });
  setLeave(main, "ou_nora", "Nora Vale", { from: "2026-12-28", to: "2027-01-05" }, "", T0);
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Can Nora Vale or Tom Reed look at the log?" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env, main);
  expect(ai.spawned[0]).toContain("Nora Vale, until 2027-01-05");
  expect(ai.spawned[0]).toContain('no longer with the company: ["Tom Reed"]');
  main.db.close();
});

test("wecom · a draft is written, shown and copied by the user; there is no way to send it", async () => {
  const f = setup(), ai = writer("It went out this morning."), page = wecomPage(f.d);
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Is the build out?" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toHaveLength(1);
  expect(ai.spawned[0]).toStartWith("Only draft");
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.item()).toMatchObject({ draft: "It went out this morning." });
  expect(wecomView(f.d, f.env).items[0]).toMatchObject({ draft: "It went out this morning.", marked: "It went out this morning.", drafting: false, copied: false });
  expect(await page.act("wc-take", LIN, "", () => {})).toBeUndefined();
  expect(f.shown).toHaveLength(1);
  expect(f.item()!.copied).toBe(f.clock.at);
  // They write again: what was answered most likely is not asked twice.
  f.write(LIN, { id: "m2", at: f.clock.at + MIN, text: "And the notes?" });
  await f.later();
  expect(f.item()).toMatchObject({ before: [{ id: "m1" }], lines: [{ id: "m2" }] });
  expect(f.item()!.copied).toBeUndefined();
  await page.act("wc-take", LIN, "", () => {});
  f.clock.at += COPIED_MS + 1;
  f.d.change(() => {});
  expect(f.item()).toBeUndefined();
  for (const verb of ["wc-send", "dy-send", "send"]) expect(await page.act(verb, LIN, "x", () => {})).toBe("gone");
  expect(f.calls.every((c) => c[0] === "wecom" && (c[1] === "chats" || c[1] === "history"))).toBeTrue();
});

test("wecom · no code of it sends, or operates WeCom's app", () => {
  const dir = join(import.meta.dir, "../src/platforms");
  for (const p of [...readdirSync(join(dir, "wecom")).map((x) => join("wecom", x)), "oncall-wecom.ts"]) {
    const code = readFileSync(join(dir, p), "utf8");
    for (const word of [/\bosascript\b/, /System Events/, /"send"/, /keystroke/, /wechat\/cli/]) expect(p + " " + word.test(code)).toBe(p + " false");
  }
});

test("wecom · they write while a draft is under way: it is for what they said last", async () => {
  const f = setup(), ai = writer("Fine.");
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Tea?" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  f.write(LIN, { id: "m2", at: T0 + 2 * MIN, text: "Or coffee?" });
  await f.later();
  expect(f.item()).toMatchObject({ lines: [{ id: "m1" }, { id: "m2" }] });
  expect(f.item()!.draft).toBeUndefined();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toHaveLength(2);
  expect(ai.spawned[1]).toContain("Or coffee?");
});

test("wecom · nobody has to answer: a group goes from the list, a direct chat stays and says so", async () => {
  const f = setup(), ai = writer(null);
  f.d.turn(true);
  await f.d.look();
  f.d.cover(TEAM, true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Good morning" });
  f.write(TEAM, { id: "g1", at: T0 + MIN, from: "Owen", text: "Lunch is here" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.d.state().items.map((i) => [i.chat, i.why])).toEqual([[LIN, "quiet"]]);
});

test("wecom · a draft that says it is no AI, or promises something, is held back", async () => {
  for (const reply of ["I am not a bot, promise.", "I will finish it by Friday."]) {
    const f = setup(), ai = writer(reply);
    f.d.turn(true);
    f.write(LIN, { id: "m1", at: T0 + MIN, text: "When is it done? Are you a bot?" });
    await f.later();
    wecomDrafts(f.d, ai.agent, "en", f.env);
    wecomDrafts(f.d, ai.agent, "en", f.env);
    expect(f.item()).toMatchObject({ why: "checks" });
    expect(f.item()!.draft).toBeUndefined();
    expect(f.d.again(LIN)).toBeTrue();
    expect(f.item()!.why).toBeUndefined();
  }
});

test("wecom · another WeChat account starts over; nothing of the first is shown", async () => {
  const f = setup();
  f.d.turn(true);
  await f.d.look();
  f.d.cover(TEAM, true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "One" });
  await f.later();
  expect(f.d.state().items).toHaveLength(1);
  f.site.account = "acc-two";
  await f.later();
  expect(f.d.state()).toMatchObject({ on: true, account: "acc-two", items: [] });
  expect(f.d.state().chats.some((c) => c.on)).toBeFalse();
});

test("wecom · while everything is paused nothing is read or drafted", async () => {
  const f = setup(), ai = writer("x");
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "One" });
  await f.later();
  f.pause();
  const n = f.calls.length;
  expect(await f.later()).toBe("off");
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect([f.calls.length, ai.spawned.length]).toEqual([n, 0]);
});

test("wecom · why it cannot be read, by what wechat-use says", async () => {
  const f = setup();
  f.d.turn(true);
  for (const [said, why] of [["error: unknown command: wecom", "old"], ["错误码：receive_unavailable", "busy"], ["WeChat is not running", "closed"], ["something else", "failed"]] as const) {
    f.site.fail = said;
    expect(await f.later()).toBe(why);
  }
  f.site.there = false;
  expect(await f.later()).toBe("no_cli");
  f.site.there = true;
  f.site.fail = undefined;
  expect(await f.later()).toBe("ok");
  expect(f.d.state().trouble).toBeUndefined();
  const odd = wecomSource(async () => ({ code: 0, stdout: '{"v":2}', stderr: "" }));
  await expect(odd.chats(0)).rejects.toMatchObject({ why: "shape" });
});

test("wecom · an id that could be taken for an option is never passed on", async () => {
  const calls: string[][] = [];
  const s = wecomSource(async (a) => { calls.push([...a]); return { code: 0, stdout: JSON.stringify({ v: 1, account: "a", state: "ok", chats: [{ chat: "--help", name: "x", kind: "direct", last_at: 1 }, { chat: "a b", name: "x", kind: "direct", last_at: 1 }] }), stderr: "" }; });
  expect((await s.chats(0)).chats).toEqual([]);
  await expect(s.rows("--help", 0)).rejects.toMatchObject({ why: "shape" });
  expect(calls).toHaveLength(1);
});

test("wecom · the user is told once of each message, and no more once it is done; a fault only when it stays", async () => {
  const f = setup(), ai = writer("Yes, since noon."), m = main();
  f.d.turn(true);
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "Is the build out?" });
  await f.later();
  await wecomTells(m, f.d);
  expect(notices(m)).toEqual([]); // the draft comes with it
  wecomDrafts(f.d, ai.agent, "en", f.env);
  wecomDrafts(f.d, ai.agent, "en", f.env);
  await wecomTells(m, f.d);
  await wecomTells(m, f.d);
  expect(notices(m)).toMatchObject([{ tier: "fyi", title: "WeCom: Lin", body: "Is the build out?", open: { page: "wecom" } }]);
  f.d.done(LIN);
  await wecomTells(m, f.d);
  expect(notices(m)[0]!.over).toBeTrue();
  f.site.fail = "WeChat is not running";
  await f.later();
  f.d.change((s) => { s.trouble!.failures = TELL_AFTER - 1; });
  await wecomTells(m, f.d);
  expect(notices(m).filter((n) => n.tier === "fault" && !n.over)).toEqual([]);
  await f.later();
  await wecomTells(m, f.d);
  expect(notices(m).filter((n) => n.tier === "fault" && !n.over)).toMatchObject([{ title: "WeCom messages cannot be read" }]);
  // A wechat-use that cannot do it yet: nothing the user could mend.
  f.site.fail = "unknown command: wecom";
  await f.later();
  await wecomTells(m, f.d);
  expect(notices(m).filter((n) => n.tier === "fault" && !n.over)).toEqual([]);
  f.site.fail = undefined;
  await f.later();
  await wecomTells(m, f.d);
  expect(notices(m).filter((n) => n.tier === "fault" && !n.over)).toEqual([]);
  m.db.close();
});

test("wecom · the command does what the app does, in four languages", async () => {
  const f = setup(), out: string[] = [], run = async (...positional: string[]) => { out.length = 0; await cmdWecom({ positional, flags: new Map() }, "en", f.d); return JSON.parse(out[0]!); };
  console.log = (x: string) => { out.push(x); };
  await run("on");
  expect(await run("groups")).toEqual([{ id: TEAM, name: "Build team", on: false }]);
  expect(await run("cover", "group", "build")).toMatchObject({ groups: ["Build team"] });
  await expect(run("cover", "group", "Nobody")).rejects.toThrow("No group");
  f.write(LIN, { id: "m1", at: T0 + MIN, text: "One" });
  await f.later();
  expect(await run("waiting")).toMatchObject([{ n: 1, chat: "Lin", messages: [{ from: "Lin", text: "One" }], draft: null }]);
  await expect(run("done", "2")).rejects.toThrow("No such number");
  expect(await run("done", "1")).toMatchObject({ waiting: 0 });
  expect(await run("take", "back", "Build team")).toMatchObject({ groups: [] });
  expect(await run("off")).toMatchObject({ on: false });
  for (const words of [["send", "x"], ["oncall"], ["cover", "all"], ["reply", "1"]]) await expect(run(...words)).rejects.toThrow("usage: shikigami wecom");
  const help = (await platformCommand("wecom")!()).help;
  for (const l of ["en", "zh", "ja", "es"] as const) {
    expect(help([], l)).toContain("shikigami wecom status");
    expect(wecomTexts(l).steps).toHaveLength(2);
  }
});

test("wecom · forwarded link previews reach the app, command and notices, never the writer", async () => {
  const f = setup(), ai = writer("Wrong"), m = main(), out: string[] = [];
  f.d.turn(true);
  await f.d.look();
  f.d.cover(TEAM, true);
  f.write(LIN, { id: "p", at: T0 + MIN, kind: "link", text: "Project notes" });
  f.write(TEAM, { id: "g", at: T0 + MIN, kind: "link", from: "Mara", text: "Shared minutes" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toEqual([]);
  expect(wecomView(f.d, f.env).items.find(i => i.group)).toMatchObject({ why: "unread", lines: [{ kind: "link", from: "Mara", text: "Shared minutes" }] });
  console.log = (x: string) => { out.push(x); };
  await cmdWecom({ positional: ["waiting"], flags: new Map() }, "en", f.d);
  expect(out[0]).toContain("[link] Project notes");
  await wecomTells(m, f.d);
  expect(notices(m).map(n => n.body)).toContain("Mara: [link] Shared minutes");
  m.db.close();
  f.write(LIN, { id: "p2", at: T0 + 2 * MIN, text: "Coffee?" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toHaveLength(1);
  expect(ai.spawned[0]).not.toContain("Project notes");
});

test("wecom · an uncertain speaker stays blocked through retry and further messages", async () => {
  const f = setup(), ai = writer("Wrong");
  f.d.turn(true);
  await f.d.look();
  f.d.cover(TEAM, true);
  f.write(TEAM, { id: "a", at: T0 + MIN, from: " ", text: "Question?" });
  f.write(LIN, { id: "b", at: T0 + MIN, self: null, text: "Hello?" });
  await f.later();
  for (const chat of [TEAM, LIN]) {
    expect(f.item(chat)?.why).toBe("who");
    expect(f.d.again(chat)).toBeFalse();
    f.write(chat, { id: "c", at: T0 + 2 * MIN, text: "Anyone?" });
  }
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(ai.spawned).toEqual([]);
});

test("wecom · a card after text retires the draft, including a pending result", async () => {
  const f = setup(), ai = writer("Yes.");
  f.d.turn(true);
  f.write(LIN, { id: "a", at: T0 + MIN, text: "Ready?" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  f.write(LIN, { id: "b", at: T0 + 2 * MIN, kind: "link", text: "Revised schedule" });
  await f.later();
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.item()?.why).toBe("unread");
  expect(f.d.again(LIN)).toBeFalse();
  expect(ai.spawned).toHaveLength(1);
});

test("wecom · card titles and sender strings are display data, history must match the chat", async () => {
  const source = wecomSource(async () => ({ code: 0, stderr: "", stdout: JSON.stringify({
    v: 1, account: "example", chat: TEAM, rows: [
      { id: "a", at: 1, kind: "link", sender: "Mara", text: "https://example.invalid/", card: { title: "Notes" } },
      { id: "b", at: 2, kind: "link", sender: { name: "Lin" }, text: "<msg>raw</msg>" },
    ],
  }) }));
  expect((await source.rows(TEAM, 0)).rows).toMatchObject([{ from: "Mara", text: "Notes" }, { from: "Lin", text: "" }]);
  await expect(source.rows(LIN, 0)).rejects.toMatchObject({ why: "shape" });
});

test("wecom · copying a manual answer while drafting keeps the pending result out", async () => {
  const f = setup(), ai = writer("Yes.");
  f.d.turn(true);
  f.write(LIN, { id: "a", at: T0 + MIN, from: "", text: "Ready?" });
  await f.later();
  expect(f.item()?.lines[0]?.from).toBe("Lin");
  wecomDrafts(f.d, ai.agent, "en", f.env);
  await f.d.take(LIN);
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.item()?.draft).toBeUndefined();
  expect(ai.spawned).toHaveLength(1);
});

test("wecom · an account switch during history invalidates pending drafts and coverage immediately", async () => {
  const f = setup(), ai = writer("Yes");
  f.d.turn(true);
  f.write(LIN, { id: "a", at: T0 + MIN, text: "Ready?" });
  await f.later();
  f.d.cover(TEAM, true);
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.item()?.run).toBeDefined();
  const changed = new Wecom(f.env, () => ({
    chats: async () => ({ account: "acc-one", chats: [{ chat: LIN, name: "Lin", group: false, last: T0 + 2 * MIN }] }),
    rows: async () => ({ account: "acc-two", rows: [], more: false }),
  }), { now: () => T0 + 2 * MIN });
  expect(await changed.look()).toBe("shape");
  wecomDrafts(f.d, ai.agent, "en", f.env);
  expect(f.d.state()).toMatchObject({ account: "acc-two", items: [], chats: [] });
  expect(ai.spawned).toHaveLength(1);
});

test("wecom · a direct chat reclassified as a group or unknown needs explicit coverage", async () => {
  for (const kind of ["group", "unknown"]) {
    const f = setup();
    f.d.turn(true);
    f.write(LIN, { id: "a", at: T0 + MIN, text: "Ready?" });
    await f.later();
    expect(f.item()).toBeDefined();
    f.site.chats[0]!.kind = kind;
    f.write(LIN, { id: "b", at: T0 + 2 * MIN, text: "Anyone?" });
    f.calls.length = 0;
    await f.later();
    expect(f.item()).toBeUndefined();
    expect(f.calls.some((a) => a[1] === "history")).toBeFalse();
    expect(f.d.cover(LIN, true)).toBeTrue();
    f.write(LIN, { id: "c", at: T0 + 3 * MIN, text: "Now?" });
    await f.later();
    expect(f.item()?.lines.at(-1)?.id).toBe("c");
  }
});

test("wecom · identically named groups can be selected and released individually by ID", async () => {
  const f = setup(), other = "group:external", output: string[] = [];
  f.site.chats.push({ chat: other, name: "Build team", kind: "group" });
  f.d.turn(true);
  await f.d.look();
  console.log = (s: string) => { output.push(s); };
  const run = (...positional: string[]) => cmdWecom({ positional, flags: new Map() }, "en", f.d);
  await run("groups");
  expect(JSON.parse(output[0]!)).toEqual([TEAM, other].map((id) => ({ id, name: "Build team", on: false })));
  await expect(run("cover", "group", "Build team")).rejects.toThrow(other);
  expect(f.d.state().chats.some((c) => c.on)).toBeFalse();
  await run("cover", "group", other);
  expect(f.d.state().chats.filter((c) => c.on).map((c) => c.chat)).toEqual([other]);
  await run("take", "back", other);
  expect(f.d.state().chats.some((c) => c.on)).toBeFalse();
});

test("wecom · late history from an older poll cannot erase a later poll on the same account", async () => {
  const f = setup();
  f.d.turn(true);
  f.write(LIN, { id: "fresh", at: T0 + MIN, text: "Ready?" });
  const older = new Wecom(f.env, () => ({
    chats: async () => ({ account: "acc-one", chats: [{ chat: LIN, name: "Lin", group: false, last: T0 + MIN }] }),
    rows: async () => {
      await f.later();
      return { account: "acc-two", rows: [], more: false };
    },
  }), { now: () => T0 + MIN });
  await older.look();
  expect(f.d.state().account).toBe("acc-one");
  expect(f.item()?.lines.at(-1)?.id).toBe("fresh");
  expect(f.d.state().trouble).toBeUndefined();
});
