// The user's own leave: one sentence fills in a card, only their yes makes it hold, and it is over by the date. All names are invented.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { isApproved, mark, marksOf, opening, outgoing, setMark, unmark, without } from "../src/mark.ts";
import { larkOut } from "../src/platforms/lark/mark.ts";
import { setTrait } from "../src/platforms/lark/card.ts";
import { sameProject } from "../src/platforms/lark/know.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, decide, letGo, openAsks, pollAsks, proposeLeave, yesAtOnce, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import { settingFor, settings, still, type Asked } from "../src/platforms/lark/oncall-delegate.ts";
import { goesTo } from "../src/platforms/lark/oncall-deputy.ts";
import { byAi } from "../src/platforms/lark/oncall-policy.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { agrees, beginOwn, card, endOwn, markOwn, leaveNow, ownLeave, ownRound, ownSaid, plan, type Plan } from "../src/platforms/lark/own-leave.ts";
import { leave } from "../src/platforms/lark/own-leave-cli.ts";
import { changeMind, leaveView, welcome } from "../src/platforms/lark/leave-back.ts";
import { note as noteStep, setFree } from "../src/platforms/lark/oncall-mandate.ts";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", GU = "ou_gu", G = "oc_team", OUT = "oc_guests", S = "claude-aaaa0001", HOUR = 3_600_000, log = console.log;
const names: Record<string, string> = { [LIN]: "林知夏", [GU]: "顾言" };
const NOW = new Date(2026, 11, 29, 12).getTime();
const day = (d: number, h = 12, m = 0) => new Date(2026, 11, d, h, m).getTime(); // 32 is January 1
type Row = { message_id: string; chat_id: string; sender: { id: string; sender_type: string }; msg_type: string; content: string; reply_to?: string; create_time: string };
let desk: Desk, told: string[], self: Row[], woken: string[], reactions: { on: string; emoji: string }[], kept: Record<string, string | undefined>;
beforeEach(() => {
  setSystemTime(NOW);
  kept = { OCS_HOME: process.env.OCS_HOME, SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME };
  process.env.OCS_HOME = tempDir("leave-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("leave-");
  told = []; self = []; woken = []; reactions = [];
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => self.slice().reverse() as never;
  api.get = async (...args: string[]) => {
    const flag = (f: string) => args[args.indexOf(f) + 1]!;
    if (args[1] === "reactions") return { items: reactions.filter((r) => r.on === JSON.parse(flag("--params")).message_id).map((r) => ({ reaction_type: { emoji_type: r.emoji }, operator: { operator_id: ME, operator_type: "user" } })) };
    if (args[1] === "chats") return { name: "Atlas team", chat_mode: "group", external: JSON.parse(flag("--params")).chat_id === OUT };
    if (args[1] === "chat.members") return { items: [LIN, GU].map((x) => ({ member_id: x, name: names[x] })), has_more: false };
    if (args[1] === "+search-user") return { users: flag("--user-ids").split(",").filter((x) => names[x]).map((x) => ({ open_id: x, localized_name: names[x] })) };
    if (args.includes("--text")) { told.push(flag("--text")); return { message_id: "om_told" + told.length }; }
    return { items: [] };
  };
  desk = new Desk(api, join(process.env.SHIKIGAMI_HOME, "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh"); desk.set("self", "oc_self"); desk.set("lastSelf", "om_0");
  desk.present = async () => false;
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c.at(-1)!); return '{"stored":true,"wake":"delivered","exit":0}'; } return ""; };
  for (const k of [LIN, GU]) setTrait(desk, k, names[k]!, "team", "星图组", NOW);
  sameProject(desk, "星图", "atlas", true); sameProject(desk, "对账", "ledger", true);
});
afterEach(() => { console.log = log; setSystemTime(); desk.db.close(); for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const PLAN: Plan = { from: "2026-12-29", to: "2027-01-05", rules: [{ scope: { kind: "project", project: "星图", names: ["atlas"] }, people: [{ id: GU, name: "顾言" }] }, { scope: { kind: "project", project: "对账", names: ["ledger"] }, people: [] }], mark: true };
const start = async (p: Plan = PLAN) => { const a = await proposeLeave(desk, p); decide(desk, a.id, "yes", "tab"); return a; };
/** The user writes to themselves, and the service looks. */
const write = async (text: string, reply_to?: string) => {
  const d = new Date();
  self.push({ message_id: "om_" + (self.length + 1), chat_id: "oc_self", sender: { id: ME, sender_type: "user" }, msg_type: "text", content: text, create_time: d.toLocaleString("sv-SE").slice(0, 16), ...(reply_to ? { reply_to } : {}) });
  await desk.control();
};
const stored = (id: string) => desk.get<Ask>("ask:" + id)!;

test("the sentence is read in four languages, and what is unclear sets nothing", () => {
  const read = (s: string) => ownSaid(s, NOW), span = { from: "2026-12-29", to: "2027-01-05" };
  expect(read("我休假到 1 月 5 日，星图项目的事问顾言，对账的事等我")).toEqual({ span, parts: [{ where: "星图", kind: "project", who: ["顾言"] }, { where: "对账" }], mark: true });
  expect(read("I'm on leave until Jan 5, ask Tess about Atlas, billing can wait for me")).toEqual({ span, parts: [{ where: "Atlas", who: ["Tess"] }, { where: "billing" }], mark: true });
  expect(read("1月5日まで休暇です、アトラスの件は田中さんに聞いて")).toEqual({ span, parts: [{ where: "アトラス", who: ["田中"] }], mark: true });
  expect(read("estoy de vacaciones hasta el 5 de enero, pregunta a Ana sobre Atlas")).toEqual({ span, parts: [{ where: "Atlas", who: ["Ana"] }], mark: true });
  expect(read("我休假到1月5日，其他的事问顾言和林知夏，不带标记")).toEqual({ span, parts: [{ where: "", who: ["顾言", "林知夏"] }], mark: false });
  expect(read("我要休假")).toEqual({ span: "open", parts: [], mark: true });
  expect(read("我休假到1月5日，星图那边看着办")).toEqual({ unclear: "星图那边看着办" });
  for (const s of ["我回来了", "式神 我回来了", "I'm back", "戻りました", "ya volví"]) expect(read(s)).toEqual({ back: true });
  for (const s of ["林知夏休假到1月5日", "我休假到1月5日可以吗？", "我明天上线", "明天提醒我开会", "Karl is on leave until Jan 5"]) expect([s, read(s)]).toEqual([s, undefined]);
});
test("somebody or something not known is asked about, never guessed", () => {
  const know = { person: (n: string) => (n === "顾言" ? { key: GU, name: n } : n === "小林" ? "several" as const : n === "Ann" ? { key: "wechat:ann", name: n } : undefined), groups: [{ chat: G, name: "周会" }, { chat: "oc_a", name: "两个" }, { chat: "oc_b", name: "两个" }], project: (n: string) => ({ name: n, also: [], known: n === "星图" }) };
  const make = (s: string) => plan(ownSaid(s, NOW) as never, know, "zh");
  expect(make("我休假到1月5日，周会群问顾言")).toMatchObject({ rules: [{ scope: { kind: "group", chat: G, title: "周会" }, people: [{ id: GU }] }] });
  for (const s of ["星图的事问小林", "星图的事问Ann", "星图的事问何川", "两个群问顾言", "没听过的事问顾言"]) expect([s, make("我休假到1月5日，" + s)]).toEqual([s, expect.stringContaining("什么都没设")]);
  expect(make("我要休假")).toContain("休到哪天");
});

test("one sentence, one card, one yes; then it says so, and nothing held before", async () => {
  await write("我休假到1月5日，星图项目的事问顾言，对账项目的事等我");
  const a = openAsks(desk)[0]!;
  expect(a.leave).toEqual(PLAN);
  expect(told).toHaveLength(1);
  for (const x of ["12月29日", "1月5日", "项目「星图」：问 顾言", "项目「对账」：等你回来", "只等你", "[休假中 · AI 代答]", "👍"]) expect(told[0]).toContain(x);
  expect(leaveNow(desk)).toBeUndefined();
  expect(marksOf().leave).toBeUndefined();
  expect(goesTo(desk, { project: "atlas" }, "Shall we use the new layout?", {})).toEqual({ why: "nobody" });
  expect(yesAtOnce(a)).toBeFalse();
  reactions.push({ on: "om_told1", emoji: "THUMBSUP" });
  await pollAsks(desk);
  expect(ownLeave(desk)).toMatchObject(PLAN);
  expect(told.at(-1)).toContain("到期自动恢复");
  await pollAsks(desk);
  expect(told).toHaveLength(2);
  expect(woken).toEqual([]); // no session asked for it
});
test("a no, other words or a newer card leave nothing; a free hand does not answer it", async () => {
  await write("我休假到1月5日");
  const first = openAsks(desk)[0]!;
  await write("我休假到1月6日");
  expect(stored(first.id).state).toBe("expired");
  expect(decide(desk, first.id, "yes", "lark")).toBeFalse();
  const second = openAsks(desk)[0]!;
  letGo(desk, true);
  expect(stored(second.id).state).toBe("open");
  await write("星图改成问林知夏", second.message!);
  await pollAsks(desk);
  expect(stored(second.id).state).toBe("no");
  expect(told.at(-1)).toContain("没有设");
  expect(ownLeave(desk)).toBeUndefined();
  expect(["好", "可以", "ok", "Yes.", "はい", "sí"].every(agrees)).toBeTrue();
  expect(["好，但是星图问林知夏", "不行", "看看"].some(agrees)).toBeFalse();
});

test("it lies on top of what is set, the closest still counts, and the last day over, all is as before", async () => {
  const at = NOW - 5 * 86_400_000, s = (key: string, scope: object, id: string, grave = false) => [key, { key, scope, people: [{ id, name: names[id] }], at, ...(grave ? { grave: true } : {}) }];
  desk.set("delegates", { owner: ME, list: Object.fromEntries([s("project:星图", PLAN.rules[0]!.scope, LIN, true), s("group:" + G, { kind: "group", chat: G, title: "周会" }, LIN)]) });
  const was = settings(desk), who = (p: { chat?: string; project?: string }) => settingFor(desk, p)?.people.map((x) => x.id);
  const old = { key: "project:星图", people: [{ id: LIN, name: "林知夏" }], posts: [], set: at, scope: PLAN.rules[0]!.scope } as Asked;
  expect(still(desk, old)).toHaveLength(1);
  await start();
  expect([who({ project: "atlas" }), who({ project: "ledger" }), who({ chat: G, project: "atlas" }), who({})]).toEqual([[GU], [], [LIN], undefined]);
  expect(goesTo(desk, { project: "ledger" }, "Shall we use the new layout?", {})).toEqual({ why: "nobody" });
  expect(goesTo(desk, { project: "atlas" }, "Shall I delete the old rows?", {})).toEqual({ why: "grave" });
  expect(still(desk, old)).toEqual([]); // the one from before does not decide meanwhile
  expect(settings(desk)).toEqual(was);
  const during = { ...old, people: [{ id: GU, name: "顾言" }] };
  setSystemTime(day(36, 23, 59));
  expect(still(desk, during)).toHaveLength(1);
  setSystemTime(day(37, 0, 0)); // also when no service has looked yet
  expect(still(desk, during)).toEqual([]);
  expect(who({ project: "atlas" })).toEqual([LIN]);
  expect(outgoing("好的", {})).toBe("好的");
  await ownRound(desk, () => []);
  expect(desk.get("leave:me")).toBeUndefined();
  expect(marksOf().leave).toBeUndefined();
  expect(settings(desk)).toEqual(was);
});
test("it may begin later", async () => {
  await start({ ...PLAN, from: "2026-12-31" });
  expect(leaveNow(desk)).toBeUndefined();
  expect(outgoing("好的", {})).toBe("好的");
  setSystemTime(day(31, 0, 1));
  expect(leaveNow(desk)).toBeDefined();
  expect(outgoing("好的", {})).toBe("[休假中 · AI 代答] 好的");
});

test("what waits for the user comes once a day at ten and does not lapse meanwhile", async () => {
  await start();
  await pollAsks(desk);
  told.length = 0;
  const a = await ask(desk, S, "Shall we use the new layout?"), b = await ask(desk, S, "Look at the log?", undefined, undefined, { blocked: true });
  for (const h of [13, 18]) { setSystemTime(day(29, h)); await pollAsks(desk); }
  setSystemTime(day(30, 9, 50)); await pollAsks(desk);
  expect(told).toEqual([]);
  setSystemTime(day(30, 10, 1)); await pollAsks(desk);
  expect(told).toHaveLength(2); // the list, and the one that needs an answer of its own kind
  await ask(desk, S, "And the footer?");
  setSystemTime(day(30, 15)); await pollAsks(desk);
  expect(told).toHaveLength(2);
  setSystemTime(day(36, 20)); await pollAsks(desk);
  expect([stored(a.id).state, stored(b.id).state]).toEqual(["open", "open"]);
  setSystemTime(day(37, 0, 1)); await ownRound(desk, () => []); await pollAsks(desk);
  expect(stored(a.id).state).toBe("open");
  setSystemTime(day(39, 23)); await pollAsks(desk);
  expect(stored(a.id).state).toBe("open");
  setSystemTime(day(40, 1)); await pollAsks(desk);
  expect(stored(a.id).state).toBe("expired");
});

test("back early: a sentence or the tab ends it, and on-call goes on", async () => {
  desk.set("plan", { ...desk.plan(), allSince: 1 });
  await start();
  await write("我回来了");
  expect(ownLeave(desk)).toBeUndefined();
  expect(told.at(-1)).toContain("值班代答没有动");
  expect(desk.plan().allSince).toBe(1);
  await start();
  const page = () => screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map() });
  expect(page().text).toContain("项目「星图」：问 顾言");
  const b = page().buttons.find((x) => x.target.kind === "act" && x.target.act.do === "back")!;
  await perform(desk, (b.target as Extract<typeof b.target, { kind: "act" }>).act, undefined);
  expect(ownLeave(desk)).toBeUndefined();
  expect(page().buttons.some((x) => x.target.kind === "act" && x.target.act.do === "back")).toBeFalse();
  expect(endOwn(desk)).toBeFalse();
});

test("the mark: a date only where Lark says nobody is from outside; exceptions and the user's own yes stay", async () => {
  await start();
  await ownRound(desk, () => [G, OUT]);
  expect([larkOut("好的", { chat: G }), larkOut("好的", { chat: OUT }), larkOut("好的", { chat: "oc_new" }), larkOut("好的", { person: LIN })]).toEqual(["[休假到 1/5 · AI 代答] 好的", "[休假中 · AI 代答] 好的", "[休假中 · AI 代答] 好的", "[休假中 · AI 代答] 好的"]);
  expect([larkOut("On it", { chat: G }), larkOut("確認します", { chat: G }), larkOut("¿Puedes mirarlo?", { chat: G })]).toEqual(["[on leave until Jan 5 · AI reply] On it", "[1/5 まで休暇・AI 代理返信] 確認します", "[ausente hasta el 5 ene · responde la IA] ¿Puedes mirarlo?"]);
  expect(larkOut("好的", { chat: G, approved: true })).toBe("[AI 代发，本人已确认] 好的");
  setMark("chats", [G], false);
  expect(larkOut("好的", { chat: G })).toBe("好的");
  expect(marksOf().leave).toEqual({ from: PLAN.from, to: PLAN.to }); // another change keeps it
  expect(card(desk, PLAN, { free: true, kept: 0 })).toContain("不带标记」的 1 处");
});
test("every form comes off again, is known as an AI's, and is no yes of a person", () => {
  for (const text of ["行", "Fine", "了解です", "¿Puedes?", "## Plan\nfirst"]) for (const to of [undefined, "2027-01-05", "2026-12-31"]) {
    const once = mark(text, false, { to });
    expect(once).not.toBe(text);
    expect(unmark(once)).toBe(text);
    expect(mark(once)).toBe(mark(text));
    expect(isApproved(once)).toBeFalse();
    expect(byAi({ sender: { id: LIN, sender_type: "user" }, msg_type: "text", content: once } as never, ME)).toBeTrue();
  }
});
test("without the leave mark the usual setting holds", async () => {
  await start({ ...PLAN, mark: false });
  expect(outgoing("好的", {})).toBe("好的");
  expect(leaveNow(desk)).toBeDefined();
});

test("a session only suggests, with names from Lark, and hears the answer", async () => {
  const out: string[] = []; console.log = (x: string) => { out.push(x); };
  const run = (...args: string[]) => leave(desk, args, () => true, () => S);
  await run("suggest", "2026-12-29", "2027-01-05", "--project", "atlas", GU, "--all", "wait");
  const a = openAsks(desk)[0]!;
  expect(a).toMatchObject({ owner: S, leave: { mark: true, rules: [{ scope: { kind: "project", project: "星图" }, people: [{ id: GU, name: "顾言" }] }, { scope: { kind: "all" }, people: [] }] } });
  expect(ownLeave(desk)).toBeUndefined();
  decide(desk, a.id, "yes", "tab");
  await pollAsks(desk);
  expect(woken).toHaveLength(1);
  await run();
  expect(JSON.parse(out.at(-1)!)).toMatchObject({ from: "2026-12-29", to: "2027-01-05" });
  await run("off");
  expect(ownLeave(desk)).toBeUndefined();
  for (const bad of [["on"], ["suggest", "soon", "later"], ["suggest", "2027-01-05", "2026-12-30"], ["suggest", "2026-12-29", "2027-01-05", "--all"], ["suggest", "2026-12-29", "2027-01-05", "--all", ME], ["suggest", "2026-12-29", "2027-01-05", "--all", "ou_nobody"], ["off"]]) await expect(run(...bad)).rejects.toThrow();
});

/** Somebody named on the card answered. */
const answered = (id: string, state: "yes" | "no" | "words", at: number, more: Partial<Ask> = {}) => desk.set("ask:" + id, { id, owner: S, text: "Shall we use layout " + id + "?", at: at - HOUR, state, decided: at, told: true, by: { who: "delegate", id: GU, name: "顾言" }, to: { key: "project:星图", scope: PLAN.rules[0]!.scope, people: PLAN.rules[0]!.people, set: NOW, posts: [], closed: true }, ...more } satisfies Ask);
test("back: what others decided and the sessions did stays for a month, and only what has not begun can be changed", async () => {
  setFree(desk, true);
  noteStep(desk, S, "before the leave", "undo it", undefined, NOW - HOUR);
  await start({ ...PLAN, to: "2027-01-25" });
  expect(leaveView(desk, "zh")).toMatchObject({ on: true, rules: ["项目「星图」：问 顾言", "项目「对账」：等你回来"] });
  answered("a1", "words", day(30), { words: "A", begun: day(30, 13) });
  answered("a2", "yes", day(31)); answered("a3", "no", day(32));
  setSystemTime(day(30)); noteStep(desk, S, "restarted the test server", "start the old one", undefined, day(30));
  setSystemTime(day(56)); await pollAsks(desk); noteStep(desk, S, "changed the footer", "change it back", undefined, day(56)); // four weeks on
  setSystemTime(day(57, 0, 1)); await ownRound(desk, () => []);
  told.length = 0;
  await welcome(desk);
  expect(told).toEqual([]); // not at midnight
  setSystemTime(day(57, 9, 1)); await welcome(desk); await welcome(desk);
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("休假结束了");
  expect(told[0]).not.toContain("layout"); // not what it was about
  const v = leaveView(desk, "zh")!;
  expect(v.on).toBeFalse();
  expect(v.decided.map((d) => [d.id, d.answer, d.begun, d.change])).toEqual([["a1", "words", true, false], ["a2", "yes", false, true], ["a3", "no", false, false]]);
  expect(v.did.map((d) => d.text)).toEqual(["restarted the test server", "changed the footer"]);
  for (const id of ["a1", "a3", "nope"]) expect(changeMind(desk, id)).toBeFalse();
  woken.length = 0;
  const b = screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map() }).buttons.flatMap((x) => (x.target.kind === "act" && x.target.act.do === "mind" ? [x.target.act] : []));
  expect(b).toEqual([{ do: "mind", id: "a2" }]);
  await perform(desk, b[0]!, undefined);
  await pollAsks(desk);
  expect(stored("a2")).toMatchObject({ state: "no", via: "tab", by: { who: "user" } });
  expect(woken.some((x) => x.includes("a2") && x.includes("不同意"))).toBeTrue();
  expect(leaveView(desk, "zh")!.decided.map((d) => d.id)).toEqual(["a1", "a3"]);
  setSystemTime(day(57 + 31)); await pollAsks(desk);
  expect(leaveView(desk, "zh")).toBeUndefined();
  expect(desk.get("ask:a1")).toBeUndefined();
});
test("the app gets the same, ends the leave and puts the page away; an app that may not act does neither", async () => {
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(desk, deps), act = (what: string, more: object = {}) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<any>, now = () => (s.state() as any).leave;
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  expect(now()).toBeUndefined();
  await start();
  expect(now()).toMatchObject({ on: true, rules: ["项目「星图」：问 顾言", "项目「对账」：等你回来"] });
  answered("a2", "yes", NOW);
  deps.mayAct = async () => false;
  for (const x of ["leave-end", "leave-mind", "leave-seen"]) expect(await act(x, { id: "a2" })).toMatchObject({ error: "readonly" });
  deps.mayAct = async () => true;
  expect(await act("leave-end")).toEqual({ id: 1, ok: {} });
  told.length = 0; setSystemTime(day(30, 9, 5)); await welcome(desk);
  expect(told).toEqual([]); // the user ended it and knows
  expect(now()).toMatchObject({ on: false, decided: [{ id: "a2", change: true }] });
  await act("leave-seen");
  expect(now()).toBeUndefined();
});
/** The app of this Mac, which can set leaves; without people it is a phone. */
const window_ = (people = true) => {
  if (desk.plan()) desk.set("plan", { ...desk.plan(), targets: Object.fromEntries([LIN, GU].map((x) => ["oc_" + x, { chat: "oc_" + x, name: names[x], scope: "person", peer: x, from: 0 }])) });
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(desk, deps); (s as unknown as { withPeople: boolean }).withPeople = people;
  const act = (what: string, more: object = {}) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<any>;
  return { act, state: () => s.state() as any, set: (p: object) => act("leave-set", { text: JSON.stringify({ mark: true, ...p }) }), confirm: (r: any) => s.handle(JSON.stringify({ id: 2, do: "confirm", question: r.ask.question })) as Promise<any> };
};
test("set in the app: the same card, one yes, and no second request", async () => {
  const w = window_(), old = await proposeLeave(desk, PLAN);
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  expect(w.state()).toMatchObject({ absent: [], leaveWith: { projects: expect.arrayContaining([{ id: "星图", name: "星图" }]) } });
  const r = await w.set({ from: "2026-12-30", to: "2027-01-02", rules: [{ scope: "project", id: "星图", people: [GU] }, { scope: "all", people: [LIN, GU] }] });
  expect(ownLeave(desk)).toBeUndefined(); // not before the yes
  expect(r.ask.detail).toBe(card(desk, { from: "2026-12-30", to: "2027-01-02", rules: [{ scope: { kind: "project", project: "星图", names: ["atlas"] }, people: [{ id: GU, name: "顾言" }] }, { scope: { kind: "all" }, people: [{ id: LIN, name: "林知夏" }, { id: GU, name: "顾言" }] }], mark: true }, { free: false, kept: 0 }, "zh"));
  expect(await w.confirm(r)).toMatchObject({ ok: {} });
  expect(ownLeave(desk)).toMatchObject({ from: "2026-12-30", to: "2027-01-02", mark: true });
  expect(stored(old.id).state).toBe("expired");
  expect(openAsks(desk)).toEqual([]);
  expect(w.state().leave).toMatchObject({ on: true, from: "2026-12-30", to: "2027-01-02", mark: true, plan: [{ scope: "project", id: "星图", people: [{ id: GU }] }, { scope: "all" }] });
  expect(leaveNow(desk)).toBeUndefined();
  setSystemTime(day(33)); expect(leaveNow(desk)).toBeDefined(); // January 2, the last day, counts
  setSystemTime(day(34, 0, 1)); expect(leaveNow(desk)).toBeUndefined();
});
test("one day only, and days that cannot be", async () => {
  const w = window_(), one = await w.set({ from: "2026-12-29", to: "2026-12-29" });
  await w.confirm(one);
  expect(leaveNow(desk)).toBeDefined();
  setSystemTime(day(30, 0, 1)); expect(leaveNow(desk)).toBeUndefined();
  for (const p of [{ from: "2026-12-28", to: "2026-12-29" }, { from: "2027-01-03", to: "2027-01-02" }, { from: "2027-01-01", to: "2027-06-30" }]) expect(await w.set(p)).toMatchObject({ error: "failed" });
  for (const p of [{ from: "2026-02-30", to: "2027-01-02" }, { from: "", to: "2027-01-02" }, { from: "2027-01-01", to: "2027-01-02", rules: [{ scope: "all", people: ["ou_stranger"] }] }, { from: "2027-01-01", to: "2027-01-02", rules: [{ scope: "all", people: [ME] }] }, { from: "2027-01-01", to: "2027-01-02", rules: [{ scope: "group", id: "oc_unknown", people: [GU] }] }]) expect(await w.set(p)).toMatchObject({ error: "gone" });
});
test("changed after it began, it keeps what was decided; moved ahead, it is over until then", async () => {
  const w = window_();
  await start();
  const began = NOW + 1;
  setSystemTime(began); answered("a2", "yes", began);
  setSystemTime(day(31));
  await w.confirm(await w.set({ from: "2026-12-29", to: "2027-01-08" }));
  expect(ownLeave(desk)).toMatchObject({ to: "2027-01-08", at: day(31) });
  expect(ownLeave(desk)!.since).toBeLessThanOrEqual(NOW);
  await w.act("leave-end");
  expect(leaveView(desk, "zh")!.decided.map((d) => d.id)).toEqual(["a2"]);
  await w.act("leave-seen");
  await w.confirm(await w.set({ from: "2026-12-31", to: "2027-01-08" }));
  await w.confirm(await w.set({ from: "2027-01-04", to: "2027-01-08" }));
  expect(leaveNow(desk)).toBeUndefined();
  expect(ownLeave(desk)!.since).toBeUndefined();
});
test("everything waits: also where somebody decides otherwise", async () => {
  const w = window_(), r = await w.set({ from: "2026-12-29", to: "2027-01-02", wait: true });
  await w.confirm(r);
  expect(ownLeave(desk)!.rules).toEqual([{ scope: { kind: "all" }, people: [] }]);
});
test("a phone sees it and ends it, and sets nothing; without Lark days can be set, and nobody named", async () => {
  const p = window_(false);
  await start();
  expect(p.state().absent).toBeUndefined();
  expect(p.state().leave.plan).toBeUndefined();
  expect(JSON.stringify(p.state().leave)).not.toContain(GU);
  expect(await p.set({ from: "2026-12-30", to: "2027-01-02" })).toMatchObject({ error: "unknown" });
  expect(await p.act("lv-note", { id: LIN, text: "2026-12-30 2027-01-02" })).toMatchObject({ error: "unknown" });
  expect(await p.act("leave-end")).toEqual({ id: 1, ok: {} });
  expect(ownLeave(desk)).toBeUndefined();
  desk.set("plan", undefined);
  const w = window_();
  expect(w.state().leaveWith).toBeUndefined();
  expect(await w.set({ from: "2026-12-30", to: "2027-01-02", wait: true })).toMatchObject({ error: "gone" });
  await w.confirm(await w.set({ from: "2026-12-30", to: "2027-01-02" }));
  expect(ownLeave(desk)).toMatchObject({ from: "2026-12-30", rules: [] });
});
test("a colleague's leave is noted, changed and ended in the app", async () => {
  const w = window_(), note = (id: string, text: string) => w.act("lv-note", { id, text });
  expect(await note(LIN, "2026-12-30 2027-01-01")).toEqual({ id: 1, ok: {} });
  expect(w.state().absent).toEqual([{ id: LIN, name: "林知夏", app: "lark", from: "2026-12-30", to: "2027-01-01", back: "2027-01-04", why: "", waits: 0 }]);
  await note(LIN, "2027-01-05 2027-01-05");
  expect(w.state().absent).toMatchObject([{ from: "2027-01-05", to: "2027-01-05", back: "2027-01-06" }]);
  expect(await note(LIN, "2026-12-01 2026-12-28")).toMatchObject({ error: "failed" });
  for (const id of [ME, "ou_stranger", ""]) expect(await note(id, "2026-12-30 2027-01-01")).toMatchObject({ error: "gone" });
  expect(await w.act("lv-off", { id: LIN })).toEqual({ id: 1, ok: {} });
  expect(await w.act("lv-off", { id: LIN })).toMatchObject({ error: "gone" });
  expect(w.state().absent).toEqual([]);
});
test("a leave that never began leaves no page", async () => {
  await start({ ...PLAN, from: "2027-01-02" });
  endOwn(desk);
  expect(leaveView(desk, "zh")).toBeUndefined();
  expect(desk.get("leave-back")).toBeUndefined();
});

test("the mark is switched at once, and off leaves the user's own setting; a later leave can begin today", async () => {
  await start({ ...PLAN, from: "2026-12-31" });
  expect([opening("zh"), outgoing("好的", {})]).toEqual(["", "好的"]);
  expect(beginOwn(desk)).toBeTrue();
  expect(ownLeave(desk)).toMatchObject({ ...PLAN, from: "2026-12-29", to: "2027-01-05" });
  expect([opening("zh"), outgoing("好的", {})]).toEqual(["[休假中 · AI 代答]", "[休假中 · AI 代答] 好的"]);
  expect(beginOwn(desk)).toBeFalse();
  expect(markOwn(desk, false)).toBeTrue();
  expect([ownLeave(desk)!.mark, ownLeave(desk)!.rules.length, opening("zh"), outgoing("好的", {})]).toEqual([false, 2, "", "好的"]);
  setMark("all", [], true);
  expect([opening("zh"), opening("en")]).toEqual(["[AI 代发]", "[sent by AI]"]);
  markOwn(desk, true);
  expect(opening("en")).toBe("[on leave · AI reply]");
  setMark("people", [LIN], false);
  expect(without()).toBe(1);
  endOwn(desk);
  expect(opening("zh")).toBe("[AI 代发]");
  expect([markOwn(desk, true), beginOwn(desk)]).toEqual([false, false]);
});
