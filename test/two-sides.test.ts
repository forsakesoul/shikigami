// #606: on-call has a group, and a session that never took it keeps writing there. The user hears of it once and picks a side.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { ChatApp } from "../src/i18n.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { chatPlatform } from "../src/platforms/index.ts";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { setReview } from "../src/platforms/lark/know.ts";
import { trial } from "../src/platforms/lark/oncall-session.ts";
import { Desk, home } from "../src/platforms/lark/oncall.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { moveHost, type MoveDeps } from "../src/platforms/move.ts";
import { before, bothIn, freely, lookAtSides } from "../src/platforms/sides.ts";
import { noteLost, noteSender, readState, updateState, type WakeState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
import { APPS, around, HOUR, IDS, MIN, NOON, SHOP, TIMES } from "./two-sessions.ts";
import { sideDir } from "../src/platforms/side-faults.ts";
autoCleanupTempDirs();
around();

const GROUP: Record<ChatApp, string> = { lark: "oc_birds001", wechat: "10000000001@chatroom", dingtalk: "cidBirds0123456789==", slack: "C0123ABCD", telegram: "-1000000001", whatsapp: "120363000000000001@g.us" };
let app: ChatApp, chat: string, main: Desk, desk: Desk, s: AppSession, went: string[], told: string[], n = 0;
const runs = async () => () => true, change = (fn: (x: WakeState) => void) => updateState(process.env, chatPlatform(app), (x) => { fn(x); }), state = () => readState(process.env, chatPlatform(app));
const wrote = (owner: string, ago: number, more: object = {}) => change((x) => noteSender(x, "m" + ++n, { owner, chat, ...more }, NOON - ago));
const often = (owner = SHOP) => { for (const ago of [3 * HOUR, 2 * HOUR, HOUR]) wrote(owner, ago); };
const ask = (x: object) => s.handle(JSON.stringify({ id: 1, ...x })) as Promise<any>;
const rows = () => (s.state() as any).decide as { id: string; name: string; options: string[]; sides?: boolean }[];
const pick = (letter: string) => ask({ do: "act", act: { do: "de-pick", id: rows()[0]!.id, text: letter } });

beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.get = async () => { throw Error("offline"); }; // never the real account
  main = new Desk(api, home());
  main.set("locale", "en");
  went = []; told = [];
});
afterEach(() => { for (const d of new Set([main, desk])) d?.db.close(); });
function cover(which: ChatApp, scope: "group" | "person" = "group"): void {
  app = which; chat = GROUP[app];
  desk = app === "lark" ? main : Object.assign(new Desk(undefined, sideDir(app, chat)), { app, wake: state });
  if (app !== "lark") { main.others.push(desk); desk.api.identity = () => "ou_me"; }
  for (const d of new Set([main, desk])) { d.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: d === desk ? { [chat]: { chat, scope, name: "Birds", since: 1 } } : {}, excluded: [] }); d.set("heartbeat", NOON); d.set("lastPoll", NOON); }
  s = new AppSession(main, { now: () => Date.now(), mayAct: async () => true, running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}),
    run: async (...a: string[]) => { if (a[1] === "dm") told.push(a.slice(-2).join(" ")); return ""; },
    give: { host: async (_a: string, c: string, to: string, _d: unknown, group?: string) => { went.push(to + (group ? " joins " + group : "")); if (app !== "lark") hold(to, c); return { from: null }; } } } as unknown as Deps);
  (s as unknown as { live: object[] }).live = [SHOP, TIMES].map((id) => ({ id, name: id, busy: false, keys: [id] }));
}
/** As `take` leaves it. */
const hold = (owner: string, c = chat, at = Date.now()) => change((x) => { x.watches = [...x.watches.filter((w) => w.sole === undefined), { id: IDS[app][1](++n), chat: c, as: "user", owner, created: at, expires: at + 9e8, replies: [], sole: { at, seen: at, name: "Birds", group: true } } as never]; });

for (const which of APPS) {
  test(which + ": told once of a group in which two sides answer, and not for a message now and then", async () => {
    cover(which);
    for (const ago of [40, 38, 36, 5]) wrote(SHOP, ago * MIN); // three in a row are one
    wrote(TIMES, 30 * HOUR); wrote(TIMES, 2 * HOUR); wrote(TIMES, HOUR); // one is from yesterday
    expect(bothIn(desk, () => true)).toEqual([]);
    wrote(SHOP, 20 * MIN);
    expect(bothIn(desk, () => true)).toMatchObject([{ app, chat, name: "Birds", owner: SHOP }]);
    expect(bothIn(desk, () => false)).toEqual([]);
    await lookAtSides(main, runs);
    expect(notices(main)).toMatchObject([{ title: "Two sides answer in Birds" }]);
    await lookAtSides(main, runs); setSystemTime(NOON + MIN); await lookAtSides(main, runs);
    expect(notices(main)).toHaveLength(1);
    expect(rows()).toMatchObject([{ name: "Birds", sides: true }]);
    expect(rows()[0]!.options).toHaveLength(which === "slack" ? 2 : 3);
    // The session takes the group: that is settled.
    hold(SHOP);
    expect(rows()).toEqual([]);
  });

  test(which + ": left to on-call, the session is told, its answers there are gone and it is refused", async () => {
    cover(which); often(); wrote(TIMES, HOUR);
    await lookAtSides(main, runs);
    change((x) => { x.watches.push({ id: IDS[app][1](++n), chat, as: "user", owner: SHOP, created: NOON, expires: NOON + HOUR, replies: [] } as never); });
    expect(state().watches).toHaveLength(1);
    expect((await pick(which === "slack" ? "A" : "B")).error).toBeUndefined();
    expect(went).toEqual([]);
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("Your user left the group Birds");
    expect(notices(main).filter((x) => x.over === undefined)).toEqual([]);
    expect(state().watches).toEqual([]);
    expect(rows()).toEqual([]);
    expect(before(app, chat, () => [SHOP], state(), "en", "--now").no).toContain("--now");
    expect(before(app, chat, () => [TIMES], state(), "en", "--now")).toEqual({});
    // Given to it after all, or no longer covered: nothing stands in its way.
    const plan = desk.plan()!;
    desk.set("plan", { ...plan, targets: {} });
    expect(before(app, chat, () => [SHOP], state(), "en", "--now")).toEqual({});
    desk.set("plan", plan); hold(SHOP);
    expect(before(app, chat, () => [SHOP], state(), "en", "--now")).toEqual({});
  });

  test(which + ": both stay, and it does not come again", async () => {
    cover(which); often();
    await lookAtSides(main, runs);
    await pick(which === "slack" ? "B" : "C");
    setSystemTime(NOON + 2 * MIN); wrote(SHOP, 0);
    await lookAtSides(main, runs);
    expect([rows(), went, told]).toEqual([[], [], []]);
    expect(before(app, chat, () => [SHOP], state(), "en", "--now")).toEqual({});
  });

  if (which !== "slack") test(which + ": given to the session by the user, for this group and as long as it has it", async () => {
    cover(which); often();
    expect((await pick("A")).error).toBeUndefined();
    expect(went).toEqual([SHOP + (which === "lark" ? " joins Birds" : "")]);
    if (which === "lark") return; // there a session never waited for the trial
    expect(freely(desk, state(), chat)).toBe(true);
    // Taken anew by the session itself, or by another one: as before.
    hold(SHOP, chat, NOON + MIN);
    expect(freely(desk, state(), chat)).toBe(false);
    hold(TIMES, chat, NOON);
    expect(freely(desk, state(), chat)).toBe(false);
  });

  test(which + ": the first message of a session to such a group comes with a word on taking it", () => {
    cover(which);
    const hint = () => before(app, chat, () => [TIMES], state(), "en", "--now").hint;
    if (which === "slack") expect(hint()).toBeUndefined();
    else expect(hint()).toContain(which === "lark" ? "party join " + chat : which + " take '" + chat + "'");
    wrote(TIMES, MIN);
    expect(hint()).toBeUndefined();
  });
}

test("at the command: a word at first, held in a trial until the user gave the group, refused once it is on-call's", async () => {
  cover("telegram"); desk.set("trial", true);
  const run = async (a: readonly string[]) => ({ code: 0, stdout: JSON.stringify(a[0] === "info" ? { chat: a[1], kind: "group", id: chat } : { messages: [], more: false }), stderr: "" });
  const go = (now = false) => gate({ P: chatPlatform(app), lang: "en", run, kind: "send", args: ["--chat", chat, "--text", "Hello"], owner: SHOP, self: () => [SHOP], me: async () => ["700000009"], ...(now ? { now } : {}) }, process.env, () => main, () => true);
  const lines: string[] = [], log = console.error;
  console.error = (x: string) => { lines.push(x); };
  try { expect(await go()).toBeUndefined(); } finally { console.error = log; }
  expect(lines.join()).toContain("telegram take");
  often(); hold(SHOP);
  expect(await go()).toBeString(); // it took the group itself: the user sees it first
  change((x) => { x.watches = []; });
  await pick("A");
  expect(await go()).toBeUndefined();
  setReview(desk, chat, true); // what they set for this group goes first
  expect(await go()).toBeString();
  setReview(desk, chat, false); desk.set("sides:" + chat, { owner: SHOP, at: 1, pick: "oncall" }); change((x) => { x.watches = []; });
  expect(await go()).toContain("left this group to on-call");
});
for (const which of ["lark", "wechat"] as const) test(which + ": before a trial ends, the app and the command list the groups that two sides answer in", async () => {
  cover(which); desk.set("trial", true);
  const live = () => ask({ do: "act", act: { do: "live" } });
  expect((await live()).ask?.detail).toBeUndefined();
  often();
  expect((await live()).ask.detail).toContain("· Birds · ");
  expect(() => trial(desk, ["off"])).toThrow("answer in: Birds (" + chat + "), " + SHOP);
  expect(desk.trial()).toBe(true);
  // Another group since then is listed again; what the user settled is not.
  await pick("C");
  expect((await live()).ask?.detail).toBeUndefined();
  trial(desk, ["off"]);
  expect(desk.trial()).toBe(false);
  desk.set("trial", true); desk.set("sides:" + chat, null);
  trial(desk, ["off"]); // run once more after the list
  expect(desk.trial()).toBe(false);
});
test("a direct chat does not count, nor what on-call or the user wrote", () => {
  cover("telegram", "person"); often();
  expect(bothIn(desk, () => true)).toEqual([]);
  desk.set("plan", { ...desk.plan()!, targets: { [chat]: { chat, scope: "group", name: "Birds", since: 1 } } });
  change((x) => { x.senders = {}; });
  often("oncall"); for (const ago of [3, 2, 1]) wrote(SHOP, ago * HOUR, { got: true });
  expect(bothIn(desk, () => true)).toEqual([]);
});
test("WeChat: what was sent and not found afterwards counts too", () => {
  cover("wechat");
  wrote(SHOP, HOUR);
  change((x) => { noteLost(x, chat, SHOP, NOON - 3 * HOUR); noteLost(x, chat, SHOP, NOON - 2 * HOUR); });
  expect(bothIn(desk, () => true)).toHaveLength(1);
});
test("Lark: the session joins the group and hears what the user wants there; not reached, it leaves again", async () => {
  cover("lark");
  desk.set("note:" + chat, "Short answers only");
  const ran: string[][] = [], got: string[] = [];
  let code: 0 | 1 = 0;
  const d = { env: process.env, lang: "en", live: async () => new Map([[SHOP, SHOP]]), deliver: async (_o: string, text: string) => { got.push(text); return code; }, self: async (a: string[]) => { ran.push(a); return true; } } as MoveDeps;
  await moveHost("lark", chat, SHOP, d, "Birds");
  expect(ran).toEqual([["lark", "party", "join", chat, "--to", SHOP]]);
  expect(got[0]).toContain("The user wants for this chat: Short answers only");
  code = 1;
  await expect(moveHost("lark", chat, SHOP, d, "Birds")).rejects.toThrow("Everything is as it was");
  expect(ran.at(-1)).toEqual(["lark", "party", "leave", chat]);
});
