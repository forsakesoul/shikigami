// On-call in Telegram against a Telegram that is made up (telegram-fake.ts).
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { telegramDesk, type TelegramDesk } from "../src/platforms/oncall-telegram.ts";
import { goes } from "../src/platforms/telegram/cli.ts";
import { joining } from "../src/platforms/oncall-join.ts";
import { TelegramSignIn } from "../src/platforms/telegram/connect.ts";
import { chatOf, listenTelegram, type Line } from "../src/platforms/telegram/events.ts";
import { learnTelegramAccount, operate, telegramAccount, telegramLogout, telegramSessionPath, writeSession } from "../src/platforms/telegram/gramjs.ts";
import { telegramSetup } from "../src/platforms/telegram/setup.ts";
import { ANY } from "../src/wake-cli.ts";
import { ANN, BOB, BOT, CODES, FakeTelegram, GROUP, ME, NEWS, SMALL } from "./telegram-fake.ts";
import { lookForWaiting, waitingView, wantWaiting } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const saved = { OCS_HOME: process.env.OCS_HOME, SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME };
const SECRET = "made-up-session-string", HASH = "0123456789abcdef0123456789abcdef";
let tele: FakeTelegram, env: NodeJS.ProcessEnv, main: Desk, desk: TelegramDesk, prompts: string[], answer: object | null;
const T0 = new Date("2026-12-30T02:00:00Z").getTime();
const room = (chat = ANN) => desk.rooms().find((r) => r.target.chat === chat);
const later = (ms: number) => setSystemTime(Date.now() + ms);
const rounds = async (k = 1, ms = 11_000) => { for (let i = 0; i < k; i++) { await desk.round(main); later(ms); } };
const signIn = (more: object = { user: ME, name: "Me" }) => writeSession(telegramSessionPath(env, false)!, { apiId: 12345, apiHash: HASH, session: SECRET, ...more });
const live = async (who = "cover Ann") => { signIn(); tele.add("hi", ME); later(1000); await desk.command(who); desk.setTrial(false); };
beforeEach(() => {
  process.env.OCS_HOME = tempDir("tg-ocs-");
  process.env.SHIKIGAMI_HOME = tempDir("tg-home-");
  setSystemTime(new Date(T0));
  tele = new FakeTelegram(); prompts = []; answer = { reply: "Yes, it is back", why: "" };
  env = { HOME: tempDir("tg-user-") };
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  main = new Desk(api, tempDir("tg-main-"));
  main.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  main.set("locale", "en");
  desk = telegramDesk(env, tele.run);
  let id = "";
  desk.agent = (...args: string[]): Record<string, unknown> => {
    if (args[0] === "result") return answer === null ? { id, state: "running" } : { id, state: "ended", code: 0, residual: false, reply: JSON.stringify(answer) };
    if (args[0] === "spawn" || args[0] === "resume") { prompts.push(args.at(-1)!); id = args[args.indexOf("--run-id") + 1]!; return { id }; }
    return {};
  };
});
afterEach(async () => {
  await desk.stop(); desk.db.close(); main.db.close();
  setSystemTime();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});

test("without a sign-in Telegram is left alone; a new one starts on standby and on trial, and sends nothing", async () => {
  await rounds(3);
  expect(tele.calls).toEqual([]);
  expect(desk.checked()).toMatchObject({ error: expect.stringContaining("shikigami telegram connect") });
  signIn();
  tele.add("hi", ME);
  await desk.command("cover Ann");
  expect(desk.plan()).toMatchObject({ owner: ME, allSince: 0, targets: { [ANN]: { peer: ANN, name: "Ann", scope: "person" } } });
  expect([desk.trial(), desk.untried(), main.trial()]).toEqual([true, true, false]);
  later(1000);
  tele.add("Is login back?");
  await rounds(4);
  tele.add("yep, since noon", ME);
  await rounds(2);
  expect(desk.trials.list()).toMatchObject([{ asked: "Is login back?", draft: "Yes, it is back", own: "yep, since noon" }]);
  expect(tele.sent).toEqual([]);
});

test("after the trial one reply goes out, once, just as it is written, and is not taken for the user's own words", async () => {
  await live();
  answer = { reply: "Yes, **back** since __noon__", why: "" };
  tele.add("Is login back?");
  await rounds(6);
  expect(tele.sent).toEqual([{ chat: ANN, text: "Yes, **back** since __noon__", parseMode: false }]);
  expect(room()).toMatchObject({ status: "delivered", own: [ANN + "/" + tele.rows[ANN]!.at(-1)!.id] });
  answer = { reply: "The export is next", why: "" };
  tele.add("And the export?");
  await rounds(6);
  expect(tele.sent).toHaveLength(2);
});

test("once the user writes, on-call stands back", async () => {
  await live();
  answer = null;
  tele.add("Is login back?");
  await rounds(2);
  tele.add("let me look", ME);
  answer = { reply: "Yes, it is back", why: "" };
  await rounds(3);
  expect(room()!.status).toBe("handoff");
  expect(tele.sent).toEqual([]);
});

test("a paused chat is not answered", async () => {
  await live();
  await desk.command("take back Ann");
  tele.add("Is login back?");
  await rounds(4);
  expect([tele.sent, prompts]).toEqual([[], []]);
});

test("in a group only what is for the user is read and answered, and the answer quotes it", async () => {
  signIn();
  const mine = tele.add("the build is red", ME, GROUP);
  later(1000);
  await desk.command("cover group Build");
  desk.setTrial(false);
  tele.add("secret plans of others", BOB, GROUP);
  await rounds(3);
  expect([prompts, tele.sent]).toEqual([[], []]);
  const asks = tele.add("@me is it green now?", ANN, GROUP, { named: true });
  await rounds(5);
  expect(tele.sent).toEqual([{ chat: GROUP, text: "Yes, it is back", replyTo: asks.id, parseMode: false }]);
  answer = { reply: "Around four", why: "" };
  later(60_000);
  const reply = tele.add("when?", BOB, GROUP, { reply: mine.id });
  await rounds(5);
  expect(tele.sent.at(-1)).toMatchObject({ text: "Around four", replyTo: reply.id });
  expect(tele.given.map((x) => x.row.text)).not.toContain("secret plans of others");
  expect(prompts.join("\n")).not.toContain("secret plans");
});

test("a busy group loses no place: what others say in between is no gap", async () => {
  signIn();
  await desk.command("cover group Build");
  desk.setTrial(false);
  later(1000);
  tele.add("first?", ANN, GROUP, { named: true });
  await rounds(5);
  for (let i = 0; i < 300; i++) tele.add("noise " + i, BOB, GROUP);
  later(1000);
  answer = { reply: "Second answer", why: "" };
  tele.add("second?", ANN, GROUP, { named: true });
  await rounds(5);
  expect(tele.sent.map((x) => x.text)).toEqual(["Yes, it is back", "Second answer"]);
});

test("everybody the user has written to is covered; strangers, bots, groups and Telegram's login codes are not", async () => {
  signIn();
  tele.add("hi", ME);
  tele.add("/start", ME, BOT);
  later(10 * 60_000);
  await desk.command("cover all telegram");
  desk.setTrial(false);
  expect(desk.plan().allSince).toBeGreaterThan(0);
  later(1000);
  tele.add("Login code: 00000", CODES);
  tele.add("we never talked", BOB);
  tele.add("done", BOT);
  tele.add("@me?", ANN, SMALL, { named: true });
  tele.add("Is login back?");
  await rounds(8);
  expect(tele.sent.map((x) => x.chat)).toEqual([ANN]);
  expect(tele.given.map((x) => x.chat)).not.toContain(CODES);
});

test("the login codes cannot be read by any command", async () => {
  tele.add("Login code: 00000", CODES);
  for (const args of [["latest", CODES, "5"], ["history", CODES, "0"], ["between", CODES, "0", "9999999999", "5"], ["get", CODES, "101"], ["mine", CODES, "5"], ["info", CODES], ["send", CODES, "x"]])
    await expect(operate(tele.tg as never, args)).rejects.toMatchObject({ errorMessage: "CHAT_CLOSED" });
  expect([tele.given, tele.sent]).toEqual([[], []]);
  expect(JSON.stringify(await operate(tele.tg as never, ["dialogs", "50"]))).not.toContain(CODES);
});

test("to choose from: people and groups, by name or @name, without channels that only broadcast", async () => {
  signIn();
  tele.add("hi", ME); tele.add("x", BOB, BOB); tele.add("news", NEWS, NEWS);
  desk.ready();
  const names = async (scope: "person" | "group", q?: string) => (q === undefined ? await desk.api.recent(scope) : await desk.api.search(scope, q)).map((t) => t.name).sort();
  expect([await names("person"), await names("group"), await names("person", "dor"), await names("person", "@ANN_made"), await names("group", "lun")]).toEqual([["Ann", "Bob Lee"], ["Build", "Lunch"], ["Dora"], ["Ann"], ["Lunch"]]);
  expect(await desk.api.resolve("person", "@ann_made_up")).toMatchObject({ chat: ANN, peer: ANN });
  await expect(desk.api.resolve("person", "Nobody")).rejects.toThrow();
  await expect(desk.api.resolve("group", "News")).rejects.toThrow();
});

test("no answer from Telegram: the history decides, and nothing is sent again", async () => {
  await live();
  tele.over.send = () => { tele.add(tele.sent.at(-1)!.text, ME); throw "hang"; };
  tele.add("Is login back?");
  await rounds(6);
  expect(tele.sent).toHaveLength(1);
  expect(room()!.status).toBe("delivered");
  tele.over.send = () => { throw "hang"; };
  answer = { reply: "The export is next", why: "" };
  tele.add("And the export?");
  await rounds(18);
  expect(tele.sent).toHaveLength(2);
  expect(room()!.status).toBe("review");
});

test("a refusal is told apart from trouble in which the message may have gone out", async () => {
  await live();
  const say = async (over?: () => unknown) => { tele.over.send = over; try { await desk.api.say(ANN, "hello", ANN); return "sent"; } catch (e) { return (e as Error).message; } };
  expect(await say()).toBe("sent");
  expect(await say(() => tele.refuse("USER_IS_BLOCKED"))).toBe("Not sent (USER_IS_BLOCKED)");
  expect(await say(() => tele.refuse("PEER_FLOOD"))).toBe("Not sent (PEER_FLOOD)");
  for (const code of ["RPC_CALL_FAIL", "Timeout", "MSG_WAIT_FAILED"]) expect(await say(() => tele.refuse(code))).toContain("Unconfirmed send");
  expect(await say(() => { throw Error("Cannot send requests while disconnected"); })).toContain("Unconfirmed send");
  await expect(desk.api.say("700000077", "hello", "700000077")).rejects.toThrow("Not sent (not_sent)"); // nobody it knows
});

test("Telegram says how long to wait: until then nothing is asked and nothing is sent", async () => {
  await live();
  tele.over.latest = () => tele.flood(300);
  tele.add("Is login back?");
  await rounds(1);
  tele.over.latest = undefined;
  const n = tele.calls.length;
  await rounds(20);
  expect(tele.calls).toHaveLength(n);
  expect(desk.status().error).toContain("fewer requests");
  await rounds(12);
  expect(tele.sent).toHaveLength(1);
  expect(desk.get("error") ?? null).toBeNull();
});

test("a sign-in that Telegram ended stops on-call, and the user is told once", async () => {
  await live();
  tele.revoked = true;
  tele.add("Is login back?");
  await rounds(20);
  expect(tele.sent).toEqual([]);
  expect(main.get<{ text: string }>("alert:telegram:login")?.text).toContain("shikigami telegram connect");
  main.set("alert:telegram:login", null);
  await rounds(5);
  expect(main.get("alert:telegram:login")).toBeNull();
  expect(await desk.api.alive()).toBeFalse();
  tele.revoked = false;
  expect(await desk.api.alive()).toBeTrue();
});

test("a sign-in from before on-call learns whose it is, and another account starts over", async () => {
  signIn({});
  expect(telegramAccount(env)).not.toHaveProperty("user");
  await learnTelegramAccount(env, tele.run);
  expect(telegramAccount(env)).toMatchObject({ user: ME, name: "Me" });
  tele.add("hi", ME);
  await desk.command("cover Ann");
  desk.setTrial(false);
  signIn({ user: BOB, name: "Bob", session: "another" });
  await rounds(1);
  expect(desk.plan()).toMatchObject({ owner: BOB, targets: {} });
  expect(desk.trial()).toBeTrue();
});

test("the sign-in is kept for the user alone, and is never printed or kept elsewhere", async () => {
  const log = console.log, error = console.error, said: string[] = [];
  console.log = console.error = (...x: unknown[]) => { said.push(x.join(" ")); };
  const run = async (...args: string[]) => { try { await telegramSetup(args, new Map(), "en", env, { login: async () => { signIn(); }, logout: (e) => telegramLogout(e, async () => { throw Error(SECRET); }), run: tele.run, ask: () => "" }); } catch (e) { said.push(String(e)); } };
  try {
    await run("connect");
    if (process.platform !== "win32") expect(statSync(telegramSessionPath(env)!).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(env.HOME!, ".config", "shikigami"))).toEqual(["telegram.json"]);
    tele.add("hi", ME); tele.add("not for you", BOB, GROUP);
    await desk.command("cover Ann");
    tele.revoked = true;
    await rounds(3);
    tele.revoked = false;
    await run("read", ANN); await run("read", GROUP); await run("read", CODES);
    await run("disconnect");
  } finally { console.log = log; console.error = error; }
  const all = [...said, JSON.stringify(desk.status())].join("\n");
  expect(all).toContain('"text": "hi"');
  expect(all).toContain("CHAT_CLOSED");
  expect(all).toContain("Telegram did not confirm");
  expect(all).not.toContain("not for you");
  for (const s of [SECRET, HASH]) expect(all).not.toContain(s);
  for (const x of readdirSync(process.env.SHIKIGAMI_HOME!, { recursive: true, withFileTypes: true })) if (x.isFile()) expect(readFileSync(join(x.parentPath, x.name)).includes(SECRET)).toBeFalse();
  expect([existsSync(telegramSessionPath(env, false)!), desk.plan() ?? null]).toEqual([false, null as never]);
  await rounds(8);
  expect([desk.get("error") ?? null, main.get("alert:telegram:login") ?? null]).toEqual([null, null]); // it is off, not broken
});

test("the app lets go of it: nobody is covered, and the sign-in is gone even when Telegram cannot be reached", async () => {
  await live();
  main.others = [desk];
  const to = joining(main, env, fetch, new TelegramSignIn(env)).telegram!;
  expect(to.where("en").about).toContain("Connected as Me");
  signIn({ user: ME, session: "" }); // nothing that could reach anybody
  expect(await to.disconnect("en")).toMatchObject({ done: true, text: expect.stringContaining("did not confirm") });
  expect([existsSync(telegramSessionPath(env, false)!), desk.plan() ?? null]).toEqual([false, null as never]);
});

test("where a session's message goes is known by the id or the @name", async () => {
  expect(await goes(tele.run, "send", ["--chat", "@ann_made_up", "--text", "x"])).toEqual({ chat: ANN, person: ANN, text: "x" });
  expect(await goes(tele.run, "reply", ["--reply-to", GROUP + "/5", "--text", "x"])).toEqual({ chat: GROUP, text: "x" });
  expect(await goes(tele.run, "send", ["--chat", "@nobody_here", "--text", "x"])).toEqual({ text: "x" });
});

test("updates only ring: a chat with news is read at once, a quiet one once a minute, and after a break all are", async () => {
  let now = 1_000_000, on = (_: unknown) => {}, up = true, closed = 0, opened = 0;
  const line: Line = { live: () => up, close: () => { closed++; } };
  const ears = listenTelegram({ open: async (f) => { on = f; opened++; return line; }, ring: () => {}, log: () => {}, now: () => now });
  const id = (n: string) => ({ toString: () => n });
  ears.follow([]);
  await Bun.sleep(1);
  now += 1000;
  expect(ears.rest(ANN, now)).toBeTrue();
  on({ className: "UpdateNewMessage", message: { peerId: { userId: id(ANN) } } });
  expect([ears.rest(ANN, now), ears.rest(ANY, now), ears.rest(BOB, now)]).toEqual([false, false, true]);
  now += 5000;
  on({ className: "UpdateNewChannelMessage", message: { peerId: { channelId: id("1700000004") } } });
  expect([ears.rest(GROUP, now), ears.rest(ANY, now), ears.rest(ANN, now)]).toEqual([false, true, true]);
  expect(ears.rest(BOB, now - 5500)).toBeTrue();
  now += 70_000;
  expect(ears.rest(BOB, now - 65_000)).toBeUndefined();
  on({ state: -1 });
  expect(ears.rest(BOB, now)).toBeUndefined();
  on({ state: 1 });
  expect([ears.rest(BOB, now - 1), ears.rest(BOB, now)]).toEqual([undefined, true]);
  up = false;
  ears.follow([]);
  await Bun.sleep(1);
  expect([closed, opened]).toEqual([1, 2]);
  await ears.stop();
  expect(closed).toBe(2);
  expect([chatOf({ className: "UpdateShortChatMessage", chatId: id("700000005") }), chatOf({ className: "UpdateUserStatus", userId: id(ANN) }), chatOf(null)]).toEqual([SMALL, undefined, undefined]);
});

const waiting = () => waitingView([desk], Date.now(), () => [], new Set()).map((x) => [x.name, x.text]);
const glance = async () => { main.api.glance = async () => {}; main.others = [desk]; setSystemTime(Date.now() + 6 * 60_000); wantWaiting(main, Date.now()); await lookForWaiting(main); };

test("who waits is read from the list of chats alone, also where nobody is covered", async () => {
  signIn(); desk.ready();
  tele.add("Is login back?");
  tele.add("so far so good", BOB); tele.add("fine", ME, BOB);
  tele.add("@me?", ANN, GROUP, { named: true });
  await glance();
  expect(tele.calls.map((c) => c[0])).toEqual(["dialogs"]);
  expect(waiting()).toEqual([["Ann", "Is login back?"]]);
  later(1000);
  tele.add("yes", ME);
  await glance();
  expect(waiting()).toEqual([]);
  expect(tele.given.map((x) => x.chat)).not.toContain(CODES);
});
