// On-call in WhatsApp with a wacli that is made up. Names, numbers and messages are too.
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { followups, note } from "../src/platforms/lark/followup.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { WhatsappApi, WhatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import { PER_HOUR } from "../src/platforms/whatsapp/pace.ts";
import { unlink } from "../src/platforms/whatsapp/connect.ts";
import { isLinked, linkedOnce, storeDir } from "../src/platforms/whatsapp/wacli.ts";
import { Pairing } from "../src/platforms/oncall-whatsapp-pair.ts";
import type { CliResult } from "../src/platforms/types.ts";
import { lookForWaiting, waitingView, wantWaiting } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "15550100009@s.whatsapp.net", LIN = "15550100001@s.whatsapp.net", KAI = "15550100002@s.whatsapp.net", TEAM = "120363000000000001@g.us";
const before = process.env.OCS_HOME;
interface Row { ChatJID: string; MsgID: string; SenderJID: string; SenderName: string; FromMe: boolean; Timestamp: string; Text: string }
let rows: Row[], calls: string[][], account: string | null, answer: object | null, prompts: string[], onSend: (args: readonly string[]) => CliResult, waits: number[], main: Desk, desk: WhatsappDesk, n = 0;
const ok = (data: unknown): CliResult => ({ code: 0, stdout: JSON.stringify({ success: true, data, error: null }), stderr: "" });
const bad = (error: string, code: number | null = 1): CliResult => ({ code, stdout: "", stderr: JSON.stringify({ success: false, data: null, error }) });
const NAMES: Record<string, string> = { [LIN]: "Lin", [KAI]: "Kai", [TEAM]: "Team" };
const add = (text: string, from = LIN, chat = from === ME ? LIN : from) => { const id = "MSG" + String(++n).padStart(5, "0"); rows.push({ ChatJID: chat, MsgID: id, SenderJID: from, SenderName: NAMES[from] ?? "", FromMe: from === ME, Timestamp: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), Text: text }); return chat + "/" + id; };
const value = (args: readonly string[], flag: string) => args.find((a) => a.startsWith(flag + "="))?.slice(flag.length + 1) ?? (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const status = () => (account === null ? ok({ authenticated: false }) : ok({ authenticated: true, linked_jid: account.replace("@", ":7@") }));
const run = async (args: readonly string[]): Promise<CliResult> => {
  calls.push([...args]);
  switch (args.slice(0, 2).join(" ")) {
    case "messages list": {
      const after = Date.parse(value(args, "--after") ?? "2000-01-01"), to = Date.parse(value(args, "--before") ?? "2100-01-01");
      const list = rows.filter((r) => r.ChatJID === value(args, "--chat") && Date.parse(r.Timestamp) > after && Date.parse(r.Timestamp) < to);
      return ok({ messages: (args.includes("--asc") ? list : list.toReversed()).slice(0, Number(value(args, "--limit"))), page: { has_more: false } });
    }
    case "chats list": return ok([...new Set(rows.map((r) => r.ChatJID))].filter((c) => (NAMES[c] ?? "").includes(value(args, "--query") ?? "")).map((c) => ({ jid: c, kind: c.endsWith("@g.us") ? "group" : "dm", name: NAMES[c] ?? "", last_message_ts: rows.findLast((r) => r.ChatJID === c)!.Timestamp })));
    case "chats show": return ok({ jid: LIN, last_message_ts: "0001-01-01T00:00:00Z" });
    case "send text": return onSend(args);
  }
  throw Error("unexpected " + args.join(" "));
};
const sends = () => calls.filter((c) => c[0] === "send");
const room = (chat = LIN) => desk.rooms().find((r) => r.target.chat === chat);
const rounds = async (k = 1) => { for (let i = 0; i < k; i++) { await desk.round(main); setSystemTime(Date.now() + 11_000); } };

beforeEach(() => {
  process.env.OCS_HOME = tempDir("wa-ocs-");
  setSystemTime(new Date("2026-12-29T02:00:00Z"));
  rows = []; calls = []; prompts = []; waits = []; account = ME; n = 0;
  answer = { reply: "Yes, it is back", why: "" };
  onSend = (args) => { const chat = value(args, "--to")!; return ok({ sent: true, to: chat, id: add(value(args, "--message")!, ME, chat).split("/")[1] }); };
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  main = new Desk(api, tempDir("wa-main-"));
  main.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  main.set("locale", "en");
  main.exec = async () => "";
  main.present = async () => true;
  desk = new WhatsappDesk(new WhatsappApi(run, status, undefined, async (ms) => { waits.push(ms); }), tempDir("wa-"));
  desk.main = main;
  main.others.push(desk);
  let id = "";
  desk.agent = (...args: string[]) => {
    if (args[0] === "result") return answer === null ? { id, state: "running" } : { id, state: "ended", code: 0, residual: false, reply: JSON.stringify(answer) };
    if (args[0] === "spawn" || args[0] === "resume") { prompts.push(args.at(-1)!); id = args[args.indexOf("--run-id") + 1]!; return { id }; }
    return {};
  };
  add("hi", ME); add("hello");
  setSystemTime(Date.now() + 60_000);
});
afterEach(() => { setSystemTime(); main.db.close(); desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const live = async (line = "cover Lin") => { await desk.command(line); desk.setTrial(false); };
const full = () => { const dir = join(process.env.OCS_HOME!, "whatsapp"); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "pace.json"), JSON.stringify(Array.from({ length: PER_HOUR }, () => ({ at: Date.now() - 1_000, chat: KAI, print: "" })))); };

test("it starts on trial: a reply is written and shown, and nothing goes out", async () => {
  await rounds(2);
  expect(calls).toEqual([]);
  await desk.command("cover Lin");
  expect(desk.plan()).toMatchObject({ owner: ME, targets: { [LIN]: { peer: LIN, name: "Lin", scope: "person" } } });
  expect([desk.trial(), desk.untried()]).toEqual([true, true]);
  add("Is login back?");
  await rounds(4);
  expect(prompts).toHaveLength(1);
  expect(sends()).toEqual([]);
  expect(desk.trials.list()).toMatchObject([{ asked: "Is login back?", draft: "Yes, it is back" }]);
});

test("after the trial one reply goes out, once, and is not taken for the user's own word", async () => {
  await live();
  add("Is login back?");
  await rounds(6);
  expect(sends()).toHaveLength(1);
  expect(sends()[0]).toEqual(["send", "text", "--to", LIN, "--message=Yes, it is back", "--no-preview"]);
  expect(room()).toMatchObject({ status: "delivered" });
  answer = { reply: "The export is next", why: "" };
  add("And the export?");
  await rounds(6);
  expect(sends()).toHaveLength(2);
  expect(waits).toHaveLength(2);
});

test("a send without a clear answer is not repeated", async () => {
  await live();
  onSend = () => bad("send: websocket disconnected");
  add("Is login back?");
  await rounds(8);
  expect(sends()).toHaveLength(1);
});

test("once the user writes themselves, on-call stands back", async () => {
  await live();
  answer = null;
  add("Is login back?");
  await rounds(2);
  add("let me look", ME);
  answer = { reply: "Yes, it is back", why: "" };
  await rounds(3);
  expect(room()!.status).toBe("handoff");
  expect(sends()).toEqual([]);
});

test("a reply over the limit is not sent, not later either, and the user gets its text", async () => {
  await live();
  full();
  add("Is login back?");
  await rounds(6);
  await main.alerts();
  expect(sends()).toEqual([]);
  expect(room()).toMatchObject({ status: "review", why: "pace" });
  const told = notices(main).filter((x) => x.text.includes("Yes, it is back"));
  expect(told).toHaveLength(1);
  expect(told[0]!.text).toContain("could get the account restricted");
  setSystemTime(Date.now() + 2 * 3_600_000);
  await rounds(4);
  expect(sends()).toEqual([]);
  // As with every reply that is left to the user, the chat then waits for them.
  add("And the export?");
  await rounds(6);
  expect(sends()).toEqual([]);
});

test("cover all is for those the user has talked with; groups are named one by one", async () => {
  await live("cover all whatsapp");
  add("Hello, I am new here", KAI);
  add("Is login back?");
  add("Can somebody look at the build?", KAI, TEAM);
  await rounds(6);
  expect(sends().map((c) => value(c, "--to"))).toEqual([LIN]);
  await desk.command("cover group Team");
  expect(desk.plan().targets[TEAM]).toMatchObject({ scope: "group", name: "Team" });
  expect((await desk.api.recent("group")).map((t) => t.chat)).toEqual([TEAM]);
  await expect(desk.command("cover Nobody")).rejects.toThrow();
});

test("signed out is said, another account starts over, and disconnecting leaves nobody covered", async () => {
  await live();
  account = null;
  expect(desk.checked()).toMatchObject({ error: expect.stringContaining("not connected") });
  account = "15550100008@s.whatsapp.net";
  desk.ready();
  expect(desk.plan()).toMatchObject({ owner: account, targets: {} });
  expect(desk.untried()).toBeTrue();
  expect(desk.disconnected()).toBeTrue();
  expect(desk.plan()).toBeFalsy();
  expect([desk.address(LIN), desk.address(TEAM)]).toEqual(["whatsapp://send?phone=15550100001", "whatsapp://"]);
});

test("the window leads through it: the risk, the yes, a code that changes, and linked", async () => {
  const child = Object.assign(new EventEmitter(), { stderr: new PassThrough(), killed: 0, kill() { this.killed++; return true; } });
  let linked = false, started = 0, cleared = 0, lacks: "macos" | undefined = "macos";
  const event = async (name: string, data: object = {}) => { child.stderr.write(JSON.stringify({ event: name, data, ts: 1 }) + "\n"); await Bun.sleep(5); };
  const p = new Pairing({ lacks: () => lacks, program: async () => ({ bin: "wacli" }), linked: async () => linked, clear: () => { cleared++; }, start: () => { started++; return child as unknown as ChildProcess; } });
  const old = await p.step("start", "en");
  expect(old.text).toContain("macOS 15");
  expect(old.next).toBeUndefined();
  lacks = undefined;
  expect(await p.step("start", "en")).toMatchObject({ done: false, next: "agree", text: expect.stringContaining("may be restricted") });
  expect(started).toBe(0);
  expect(await p.step("agree", "en")).toMatchObject({ next: "wait" });
  await event("qr_code", { code: "made-up-1" });
  expect(await p.step("wait", "en")).toMatchObject({ next: "scan", qr: "made-up-1" });
  await event("qr_code", { code: "made-up-2" });
  expect(await p.step("scan", "en")).toMatchObject({ next: "scan", qr: "made-up-2" });
  child.emit("close", 1);
  await Bun.sleep(5);
  expect(await p.step("scan", "en")).toMatchObject({ next: "again" });
  expect(cleared).toBe(1);
  await p.step("again", "en");
  await Bun.sleep(5);
  await event("qr_code", { code: "made-up-3" });
  linked = true;
  await event("connected");
  expect(await p.step("scan", "en")).toMatchObject({ done: true });
  expect(started).toBe(2);
  // Closing the window leaves what is linked alone; before that it ends wacli.
  const ends = child.killed;
  await p.step("stop", "en");
  expect(child.killed).toBe(ends);
});

test("a scan that is given up leaves nothing behind, and the next one waits until it is over", async () => {
  const children: (EventEmitter & { stderr: PassThrough; kill(): boolean })[] = [];
  let cleared = 0, yes: boolean | undefined = false;
  const p = new Pairing({ lacks: () => undefined, program: async () => ({ bin: "wacli" }), linked: async () => yes, clear: () => { cleared++; }, start: () => { const c = Object.assign(new EventEmitter(), { stderr: new PassThrough(), kill: () => true }); children.push(c); return c as unknown as ChildProcess; } });
  await p.step("agree", "en"); await Bun.sleep(5);
  await p.step("stop", "en");
  await p.step("agree", "en"); await Bun.sleep(5);
  expect([children.length, cleared]).toEqual([1, 0]);
  children[0]!.emit("close", 0); await Bun.sleep(5);
  expect([children.length, cleared]).toEqual([2, 1]);
  // Closed just when it was scanned, or without a clear answer: that is kept.
  for (const kept of [true, undefined]) { yes = kept; children.at(-1)!.emit("close", 0); await Bun.sleep(5); }
  expect(cleared).toBe(1);
});

test("session.db alone is no link: only what wacli says counts, and disconnecting then says that nobody was connected", async () => {
  const env = { ...process.env, SHIKIGAMI_HOME: tempDir("wa-home-") }, store = storeDir(env), ran: string[] = [];
  let there: string | null = null;
  const run = async (args: readonly string[]) => { ran.push(args.join(" ")); return args[1] === "status" ? ok({ authenticated: there !== null, linked_jid: there ?? undefined }) : ok({}); };
  const make = () => { mkdirSync(store, { recursive: true }); writeFileSync(join(store, "session.db"), ""); };
  make();
  expect([linkedOnce(env), await isLinked("wacli", env, run), linkedOnce(env)]).toEqual([false, false, false]);
  expect(await unlink(env, "wacli", run)).toBe("none");
  expect([existsSync(store), ran.includes("auth logout")]).toEqual([false, false]);
  make(); there = ME;
  expect([await isLinked("wacli", env, run), linkedOnce(env)]).toEqual([true, true]);
  expect(await unlink(env, "wacli", run)).toBe("gone");
  expect([existsSync(store), linkedOnce(env)]).toEqual([false, false]);
});

const waiting = () => waitingView([desk], Date.now(), () => [], new Set()).map((x) => [x.name, x.text]);
const glance = async () => { main.api.glance = async () => {}; setSystemTime(Date.now() + 6 * 60_000); wantWaiting(main, Date.now()); await lookForWaiting(main); };

test("who waits is read from this computer, and only chats with something new are opened", async () => {
  desk.ready();
  add("Is login back?"); add("hi", KAI); add("hello", ME, KAI);
  await glance();
  expect(calls.map((c) => c.slice(0, 2).join(" "))).toEqual(["chats list", "messages list", "messages list"]);
  expect(waiting()).toEqual([["Lin", "Is login back?"]]);
  add("yes", ME);
  await glance();
  expect(waiting()).toEqual([]);
  expect(calls.length).toBeLessThanOrEqual(6);
});
