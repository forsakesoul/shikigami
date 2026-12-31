// How the user is told things: on the Mac or in Lark, how loudly, once, and with nothing left behind when it is settled.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, decide, openAsks, pollAsks, yesAtOnce, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { amend, APP, attach, carry, choice, choose, clear, gist, notices, plain, tell } from "../src/platforms/lark/notify.ts";
import { Notices } from "../src/platforms/lark/oncall-notices.ts";
import { AppSession } from "../src/platforms/lark/oncall-app.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { stops } from "../src/platforms/oncall-douyin.ts";
import { locked } from "../src/presence.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", A = "claude-aaaa0001", B = "claude-bbbb0002", SEC = 1_000, MIN = 60 * SEC, HOUR = 60 * MIN;
const SMALL = "把测试环境重启一次，约 1 分钟，可以撤回";
type Shown = { id: string; title: string; text: string; list: boolean; sound: boolean; island?: boolean; group?: string; image?: string; buttons?: boolean };
let desk: Desk, n: Notices, now: number, here: boolean, lark: boolean, dark: boolean, stopped: boolean, sent: { text: string; key: string }[], said: { event: string; notice?: Shown; ids?: string[] }[], ran: string[][];
const shown = () => said.filter((m) => m.event === "notify").map((m) => m.notice!), gone = () => said.flatMap((m) => m.ids ?? []);
const make = (dir: string) => {
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => [];
  api.get = async (...args: string[]) => {
    if (args[1] !== "+messages-send") return { items: [] };
    if (!lark) throw Error("offline");
    sent.push({ text: args[args.indexOf("--text") + 1]!, key: args.at(-1)! });
    return { message_id: "om_" + sent.length };
  };
  const d = new Desk(api, dir);
  d.present = async () => here;
  d.exec = async (...c) => { ran.push(c); return c[0] === "ocs" ? '{"wake":"delivered"}' : ""; };
  return d;
};
const app = () => {
  const x = new Notices(desk, { now: () => now, say: (m) => { said.push(m as never); }, locked: async () => dark, here: async () => here, stopped: () => stopped, name: (o) => (o === A ? "小程序发布" : "后台改版"), person: (a) => a.message_for && "ou_lin", face: (who) => (who === "ou_lin" ? "/faces/lin.png" : undefined), locale: () => "zh" });
  x.on = true;
  return x;
};
/** The app says that it showed what it was given. */
const ack = (how = "shown") => { for (const x of shown()) n.told(x.id, how); };
const at = (t: number) => { now = t; setSystemTime(t); };
let dir: string;
beforeEach(() => {
  sent = []; said = []; ran = []; here = true; lark = true; dark = false; stopped = false;
  at(new Date(2026, 11, 24, 12).getTime());
  desk = make((dir = join(tempDir("notify-"), "oncall")));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  n = app();
  attach(desk);
});
afterEach(() => { setSystemTime(); desk.db.close(); });

test("nobody else sends to the user or shows a notification", () => {
  const root = join(import.meta.dir, "..", "src"), files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  // These send to other people, by their ID.
  const others = ["platforms/lark/cover.ts", "platforms/lark/handover.ts", "platforms/lark/oncall-deputy.ts", "platforms/lark/tasks.ts"];
  const sends = files.filter((f) => /\+messages-send[\s\S]{0,160}?--user-id/.test(readFileSync(join(root, f), "utf8")));
  expect(sends.sort()).toEqual([...others, "platforms/lark/notify.ts"].sort());
  expect(files.filter((f) => /display notification|terminal-notifier|display alert/.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
  // A person of these is never the user themselves.
  expect(files.filter((f) => /"--user-id",\s*(?:me|a\.owner|p\.owner|this\.api\.owner|desk\.api\.owner|desk\.plan\(\)\.owner)\b/.test(readFileSync(join(root, f), "utf8")))).toEqual(["platforms/lark/notify.ts"]);
});

test("three kinds: a decision and a fault come up with a sound, the rest only goes to the list and never to Lark", async () => {
  await ask(desk, A, SMALL, now, undefined, { short: "想把测试环境重启一次，约 1 分钟，可以撤回" });
  await tell(desk, "消息没发出去", { tier: "fault", title: "小林" });
  await tell(desk, "对方回了", { tier: "fyi", title: "小林" });
  await n.look();
  expect(shown()).toMatchObject([
    { title: "小程序发布 · 要你定", text: "想把测试环境重启一次，约 1 分钟，可以撤回", list: false, sound: true, buttons: true, group: A },
    { title: "小林", text: "消息没发出去", list: false, sound: true },
    { title: "小林", text: "对方回了", list: true, sound: false },
  ]);
  ack();
  here = false;
  await tell(desk, "又回了", { tier: "fyi", title: "小林" });
  await carry(desk, now + 4 * MIN);
  expect(sent).toEqual([]);
  await tell(desk, "登录过期了", { tier: "fault", title: "飞书" });
  expect(sent.map((x) => x.text)).toEqual(["登录过期了"]);
  said = [];
  await n.look();
  expect(shown().map((x) => x.text)).toEqual(["又回了"]); // not in both places
});

test("away it goes to Lark alone; at the Mac it goes there after five minutes, and an answer on one side clears the other", async () => {
  here = false;
  const a = await ask(desk, A, SMALL, now);
  expect(sent).toHaveLength(1);
  await n.look();
  expect(shown()).toEqual([]);
  decide(desk, a.id, "yes", "lark", undefined, now);
  here = true;
  at(now + HOUR);
  const b = await ask(desk, A, "再重启一次", now);
  await n.look(); ack();
  await pollAsks(desk, now + 4 * MIN);
  expect(sent).toHaveLength(1);
  await pollAsks(desk, now + 5 * MIN);
  expect(sent).toHaveLength(2);
  expect(gone()).toEqual([]); // stays until it is answered
  decide(desk, b.id, "no", "lark", undefined, now);
  await n.look();
  expect(gone()).toEqual(["ask:" + b.id]);
  await n.look();
  expect(gone()).toHaveLength(1);
});

test("a yes on the notification counts once, and only where there was such a button", async () => {
  const a = await ask(desk, A, SMALL, now, undefined, { short: "重启测试环境" });
  expect(n.answer("ask:" + a.id, true)).toBeFalse(); // not shown yet
  await n.look(); ack();
  expect(n.answer("ask:" + a.id, true)).toBeTrue();
  expect(n.answer("ask:" + a.id, false)).toBeFalse();
  expect(desk.get<Ask>("ask:" + a.id)).toMatchObject({ state: "yes", via: "tab" });
  at(now + HOUR);
  const b = await ask(desk, A, "发布到生产", now, undefined, { short: "发布新版本" });
  await n.look();
  expect(shown().at(-1)!.buttons).toBeUndefined();
  expect(n.answer("ask:" + b.id, true)).toBeFalse();
  expect(openAsks(desk)).toHaveLength(1);
});

test("no yes on a notification for what is risky, cannot be undone, or does not all show", () => {
  const a: Ask = { id: "x", owner: A, text: SMALL, at: 0, state: "open" };
  expect(yesAtOnce(a)).toBeTrue();
  for (const more of [{ text: "删掉旧的测试表" }, { text: "给他开通权限" }, { short: "发布到生产" }, { final: "数据找不回来" }, { blocked: true }, { text: SMALL + "。\n影响：约 1 分钟连不上" }, { mandate: { hours: 5, with: [] } }, { state: "yes" }, { left: true }, { widen: { chat: "oc_dm", person: { id: "ou_kit", name: "Kit" }, group: "Layout team", grave: false } }])
    expect(yesAtOnce({ ...a, ...more } as Ask)).toBeFalse();
  expect(yesAtOnce({ ...a, text: SMALL + "。\n影响：约 1 分钟连不上", short: SMALL })).toBeTrue();
  // A message to somebody: only if all of it can be read.
  expect(yesAtOnce({ ...a, text: "好的，明天见", message_for: { chat: "oc_lin" } } as Ask)).toBeTrue();
  expect(yesAtOnce({ ...a, text: "很长".repeat(80), short: "回小林", message_for: { chat: "oc_lin" } } as Ask)).toBeFalse();
});

test("several at once make one notification that follows how many are left", async () => {
  const all = [];
  for (const [i, o] of [A, B, A].entries()) all.push(await ask(desk, o, "第 " + i + " 件", now, undefined, { blocked: true }));
  await n.look();
  expect(shown()).toMatchObject([{ id: "asks", title: "3 件事等你定", text: "小程序发布、后台改版", sound: true }]);
  expect(shown()[0]!.buttons).toBeUndefined();
  n.told("asks", "shown");
  expect(notices(desk).every((x) => x.shown)).toBeTrue();
  decide(desk, all[0]!.id, "yes", "tab", undefined, now);
  await n.look();
  expect(shown().at(-1)).toMatchObject({ id: "asks", title: "2 件事等你定", sound: false });
  expect(n.opened("asks")).toEqual({ page: "home" });
  decide(desk, all[1]!.id, "yes", "tab", undefined, now);
  await n.look();
  expect(shown()).toHaveLength(2); // it was opened, so it does not come back for that
  decide(desk, all[2]!.id, "yes", "tab", undefined, now);
  await n.look();
  expect(gone()).toEqual(["asks"]);
  // One and then two more: the first gives way to the common one.
  said = [];
  const first = await ask(desk, A, "又一件", now, undefined, { blocked: true });
  await n.look();
  for (const x of ["再一件", "还有一件"]) await ask(desk, B, x, now, undefined, { blocked: true });
  await n.look();
  expect(shown().map((x) => x.id)).toEqual(["ask:" + first.id, "asks"]);
  expect(gone()).toEqual(["ask:" + first.id]);
});

test("a fault that nobody clicked goes to Lark after five minutes: Do Not Disturb may have hidden it", async () => {
  for (const id of ["a", "b", "c"]) await tell(desk, "出事 " + id, { id, tier: "fault", title: "值班" });
  await n.look();
  ack();
  n.opened("b");
  clear(desk, "c");
  await carry(desk, now + 4 * MIN);
  expect(sent).toEqual([]);
  await carry(desk, now + 6 * MIN); await carry(desk, now + HOUR);
  expect(sent.map((x) => x.text)).toEqual(["出事 a"]);
});

test("at night a fault makes no sound on the Mac and waits for the morning in Lark; other hours can be set", async () => {
  const night = new Date(2026, 11, 24, 23, 30).getTime(), morning = new Date(2026, 11, 25, 8, 1).getTime();
  at(night);
  await tell(desk, "抖音要重新登录", { id: "x", tier: "fault", title: "抖音" });
  await n.look();
  expect(shown()).toMatchObject([{ sound: false, list: false }]);
  ack();
  here = false;
  await tell(desk, "值班停了", { id: "y", tier: "fault", title: "值班" });
  await carry(desk, night + HOUR);
  expect(sent).toEqual([]);
  await carry(desk, morning);
  expect(sent.map((x) => x.text)).toEqual(["抖音要重新登录", "值班停了"]);
  expect([choose(desk, "from", "9"), choose(desk, "to", "9")]).toEqual([true, true]); // never quiet
  at(night);
  await tell(desk, "又停了", { id: "z", tier: "fault", title: "值班" });
  expect(sent).toHaveLength(3);
});

test("an app that is not there is started once, behind everything, and Lark gets it when it does not answer", async () => {
  desk.set("notify-app", null);
  await ask(desk, A, SMALL, now);
  expect(ran.at(-1)).toEqual(["open", "-g", "-j", "-b", APP, "--args", "-renewed", "closed"]);
  const count = ran.length;
  await tell(desk, "坏了", { tier: "fault", title: "值班" });
  expect(ran).toHaveLength(count); // tried a moment ago
  await pollAsks(desk, now + 20 * SEC);
  expect(sent).toHaveLength(0); // it may still be starting
  await pollAsks(desk, now + 31 * SEC); await carry(desk, now + 31 * SEC);
  expect(sent).toHaveLength(2);
  // It runs, though it does not show notifications: opening it again would bring up its window.
  at(now + HOUR);
  desk.exec = async (...c) => { ran.push(c); return "ASN:0x0-0x1:"; };
  ran = [];
  await tell(desk, "又坏了", { tier: "fault", title: "值班" });
  expect(ran.map((c) => c[0])).toEqual(["/usr/bin/lsappinfo"]);
});

test("the system does not let it: Lark gets it at once, and the settings say so until one shows", async () => {
  await ask(desk, A, SMALL, now);
  await n.look();
  ack("denied");
  expect(n.view().allowed).toBeFalse();
  await pollAsks(desk, now + SEC);
  expect(sent).toHaveLength(1);
  n.trial();
  await n.look();
  expect(shown().at(-1)).toMatchObject({ id: "trial", sound: true });
  n.told("trial", "shown");
  expect(n.view().allowed).toBeTrue();
  n.trial();
  await carry(desk, now + HOUR);
  expect(sent).toHaveLength(1); // a trial never goes there
});

test("the same fault is told once, also after a restart, and is taken back when it is over", async () => {
  const again = () => tell(desk, "登录过期了", { id: "lark", tier: "fault", title: "飞书" });
  await again(); await again();
  await n.look(); ack();
  n.opened("lark");
  desk.db.close(); desk = make(dir); n = app();
  await again(); await n.look();
  expect(shown()).toHaveLength(1);
  clear(desk, "lark");
  await n.look();
  expect(gone()).toEqual(["lark"]);
  await again(); await n.look();
  expect(shown()).toHaveLength(2);
});

test("a request already on the screen is not shown again after a restart", async () => {
  const a = await ask(desk, A, SMALL, now);
  await n.look(); ack();
  desk.db.close(); desk = make(dir); n = app();
  await n.look();
  expect(shown()).toHaveLength(1);
  decide(desk, a.id, "yes", "tab", undefined, now);
  await n.look();
  expect(gone()).toEqual(["ask:" + a.id]);
});

test("the app says when the service stopped, not at the first missed beat", async () => {
  stopped = true;
  for (let i = 0; i < 100; i++) await n.look();
  expect(shown()).toEqual([]);
  for (let i = 0; i < 100; i++) await n.look();
  expect(shown()).toMatchObject([{ id: "stopped", title: "值班停了", sound: true }]);
  stopped = false;
  await n.look(); await n.look();
  expect(gone()).toEqual(["stopped"]);
});

test("a Douyin account that stopped is told once and taken back when it goes on", async () => {
  const account = { uid: "1", name: "示例号", stopped: { at: 1, reason: "signed_out" } as object | undefined }, d = { state: () => ({ accounts: [account] }) } as never;
  await stops(desk, d); await stops(desk, d);
  await n.look();
  expect(shown()).toMatchObject([{ id: "douyin:1", title: "抖音「示例号」停了", text: "要重新登录抖音，登录后它会接着看评论。" }]);
  expect(n.opened("douyin:1")).toEqual({ page: "douyin" });
  account.stopped = undefined;
  await stops(desk, d); await n.look();
  expect(gone()).toEqual(["douyin:1"]);
});

test("a locked screen shows no content, and what can wait waits", async () => {
  dark = true;
  await ask(desk, A, SMALL, now);
  await tell(desk, "登录过期了", { tier: "fault", title: "小林" });
  await tell(desk, "回了", { tier: "fyi", title: "小林" });
  await n.look();
  expect(shown()).toMatchObject([{ title: "1 件事等你定", text: "" }, { title: "有件事要你看一下", text: "" }]);
  expect(shown().some((x) => x.buttons)).toBeFalse();
  dark = false;
  await n.look();
  expect(shown().at(-1)).toMatchObject({ title: "小林", text: "回了" });
  expect(await locked(async () => "<key>CGSSessionScreenIsLocked</key><true/>")).toBeTrue();
  expect(await locked(async () => null)).toBeTrue();
  expect(await locked(async () => "<dict/>")).toBeFalse();
});

test("each kind can be only listed or off, and Lark can be off", async () => {
  expect([choose(desk, "decide", "loud"), choose(desk, "from", "24"), choose(desk, "x", "off")]).toEqual([false, false, false]);
  choose(desk, "decide", "list"); choose(desk, "fault", "off"); choose(desk, "lark", "off");
  expect(choice(desk)).toMatchObject({ decide: "list", fault: "off", fyi: "list", lark: false });
  here = false;
  await ask(desk, A, SMALL, now);
  await tell(desk, "坏了", { tier: "fault", title: "值班" });
  await n.look();
  await pollAsks(desk, now + HOUR); await carry(desk, now + HOUR);
  expect(shown()).toMatchObject([{ list: true, sound: false }]);
  expect(sent).toEqual([]);
});

test("Lark out of reach: a fault comes to the Mac after all", async () => {
  here = false; lark = false;
  await tell(desk, "登录过期了", { id: "lark", tier: "fault", title: "飞书" });
  await carry(desk, now + 2 * MIN); await carry(desk, now + 4 * MIN);
  await n.look();
  expect(shown()).toMatchObject([{ id: "lark" }]);
});

test("a message to somebody has their picture; the text is plain and short", async () => {
  await ask(desk, A, "好的，明天见", now, { chat: "oc_lin" } as never);
  await n.look();
  expect(shown()).toMatchObject([{ text: "好的，明天见", image: "/faces/lin.png" }]);
  expect(plain("**重启** `api`，见 https://example.com/x ，claude-aaaa0001 说的")).toBe("重启 api，见 ，说的".replace("，说", "， 说"));
  expect(gist("## 重启测试环境。影响约 1 分钟。\n撤回：再启动")).toBe("重启测试环境");
  expect(gist("Restart v1.2 of the test server. It takes a minute.")).toBe("Restart v1.2 of the test server");
  expect(gist("很长".repeat(100))).toHaveLength(90);
});

test("the app: a click opens what it is about, and only our app gets to act", async () => {
  let may = true;
  const s = new AppSession(desk, { now: () => now, mayAct: async () => may, run: async (...c) => { ran.push(c); return ""; }, running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => ({}) as never });
  const act = (what: string, more: object = {}) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<{ ok?: object; error?: string }>;
  expect(await act("nt-open", { id: "x" })).toMatchObject({ error: "unknown" }); // a phone has none
  s.notices = n;
  await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: 1, people: true }));
  const a = await ask(desk, A, SMALL, now);
  await n.look();
  await s.handle(JSON.stringify({ id: 2, do: "notified", notice: "ask:" + a.id, how: "shown" }));
  expect(notices(desk)[0]!.shown).toBe(now);
  expect((await act("nt-open", { id: "ask:" + a.id })).ok).toEqual({ page: "home", ask: a.id });
  await tell(desk, "没发出去", { id: "f", tier: "fault", title: "小林", open: { chat: "oc_lin", app: "lark" } });
  ran = [];
  expect((await act("nt-open", { id: "f" })).ok).toBeDefined();
  expect(ran.flat().join(" ")).toContain("oc_lin");
  expect((await act("nt-open", { id: "long gone" })).ok).toEqual({ page: "home" });
  expect((await act("nt-set", { id: "fyi", text: "off" })).ok).toEqual({});
  expect((s.state() as { notify: object }).notify).toMatchObject({ fyi: "off", allowed: true });
  expect((s.state() as { notify: object }).notify).toMatchObject({ steady: true });
  expect((await act("nt-set", { id: "steady", text: "off" })).ok).toEqual({});
  expect((s.state() as { notify: object }).notify).toMatchObject({ steady: false, fyi: "off" });
  expect(await act("nt-set", { id: "steady", text: "island" })).toMatchObject({ error: "unknown" });
  expect(await act("nt-set", { id: "fyi", text: "loud" })).toMatchObject({ error: "unknown" });
  may = false;
  for (const v of ["nt-open", "nt-yes", "nt-no", "nt-set", "nt-test"]) expect(await act(v, { id: "ask:" + a.id, text: "off" })).toMatchObject({ error: "readonly" });
  may = true;
  expect((await act("nt-yes", { id: "ask:" + a.id })).ok).toEqual({});
  expect(await act("nt-no", { id: "ask:" + a.id })).toMatchObject({ error: "gone" });
  amend(desk, "nothing", { seen: true });
});

test("the island takes what cannot go on without the user, and the app says so without a word about macOS", async () => {
  await ask(desk, A, SMALL, now);
  await tell(desk, "没发出去", { id: "f", tier: "fault", title: "小林" });
  await tell(desk, "值班停了", { id: "stopped", tier: "fault", title: "值班停了" });
  stopped = true;
  await n.look();
  expect(shown().map((x) => [x.id.split(":")[0], x.island === true])).toEqual([["ask", true], ["f", false], ["stopped", true]]);
  n.told("f", "denied"); n.told("stopped", "island"); n.told(shown()[0]!.id, "island");
  expect(n.view().allowed).toBe(false);
  expect(notices(desk).filter((x) => x.shown).length).toBe(2);
});

test("the island is a choice, and not one for what only informs", async () => {
  expect(choose(desk, "decide", "banner")).toBe(true);
  expect(choose(desk, "fyi", "island")).toBe(false);
  await ask(desk, A, SMALL, now);
  await n.look();
  expect(shown()).toHaveLength(1);
  expect(shown()[0]!.island).toBeUndefined();
  expect(choose(desk, "decide", "island")).toBe(true);
  expect(choice(desk).decide).toBe("island");
});

test("one yes on the island: only at this Mac, unlocked, signed, and for what is small and shows whole", async () => {
  let may = true, screen = "";
  const s = new AppSession(desk, { now: () => now, mayAct: async () => may, run: async (...c) => (c[0] === "ocs" ? "" : screen), running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => ({}) as never });
  const yes = (id: string) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: "agree-once", id } })) as Promise<{ ok?: object; error?: string }>;
  const small = await ask(desk, A, SMALL, now), grave = await ask(desk, A, "清掉旧数据", now, undefined, { final: "删了就找不回来" });
  desk.set("ask:" + grave.id, { ...desk.get<Ask>("ask:" + grave.id)!, gather: undefined }); // its three minutes are over
  expect(await yes(small.id)).toMatchObject({ error: "unknown" }); // a phone
  s.notices = n;
  await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: 1, people: true }));
  const asks = (s.state() as { asks: { id: string; once?: boolean; final?: string }[] }).asks;
  expect(asks.find((x) => x.id === small.id)).toMatchObject({ once: true });
  expect(asks.find((x) => x.id === grave.id)).toMatchObject({ final: "删了就找不回来" });
  expect(asks.find((x) => x.id === grave.id)!.once).toBeUndefined();
  may = false;
  expect(await yes(small.id)).toMatchObject({ error: "readonly" });
  may = true;
  screen = "<key>CGSSessionScreenIsLocked</key><true/>";
  expect(await yes(small.id)).toMatchObject({ error: "failed" });
  screen = "";
  expect(await yes(grave.id)).toMatchObject({ error: "expired" });
  expect(openAsks(desk)).toHaveLength(2);
  expect((await yes(small.id)).ok).toEqual({});
  expect(openAsks(desk).map((x) => x.id)).toEqual([grave.id]);
  expect(await yes(small.id)).toMatchObject({ error: "gone" });
});
