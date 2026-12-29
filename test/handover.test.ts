// The note that hands over what is open before a leave: put together by an AI, given out by the program, and sent only on the user's own press. All names are invented.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { Ledger, type Matter } from "../src/daily.ts";
import { heardDays, setLeave } from "../src/platforms/lark/away.ts";
import { put as task } from "../src/platforms/lark/board.ts";
import { setTrait } from "../src/platforms/lark/card.ts";
import { handoverAct, handoverRound, handoverView, linksIn, material, noteFor, sheetOf, take, type Line } from "../src/platforms/lark/handover.ts";
import { sameProject } from "../src/platforms/lark/know.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession, PROTOCOL, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { endOwn, ownLeave, setOwn, type Rule } from "../src/platforms/lark/own-leave.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", GU = "ou_gu", G = "oc_team", S = "claude-aaaa0001", T = "claude-bbbb0002", names: Record<string, string> = { [LIN]: "林知夏", [GU]: "顾言" };
const NOW = new Date(2026, 11, 29, 12).getTime(), MINUTE = 60_000;
let desk: Desk, ledger: Ledger, now: number, out: { to: string; text: string; key: string }[], lose: boolean, asked: string[], kept: Record<string, string | undefined>;
beforeEach(() => {
  setSystemTime(NOW);
  kept = { OCS_HOME: process.env.OCS_HOME, SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME };
  process.env.OCS_HOME = tempDir("hand-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("hand-");
  now = NOW; out = []; lose = false; asked = [];
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => [];
  api.get = async (...a: string[]) => {
    const flag = (f: string) => a[a.indexOf(f) + 1]!;
    if (a[1] === "+search-user") return { users: flag("--user-ids").split(",").map((x) => ({ open_id: x, localized_name: names[x], p2p_chat_id: "oc_" + x.slice(3) })) };
    if (a[1] !== "+messages-send") throw Error("offline");
    out.push({ to: flag("--chat-id"), text: JSON.parse(flag("--content")).text, key: flag("--idempotency-key") });
    if (lose) { lose = false; throw Error("lost"); }
    return { message_id: "om_" + out.length };
  };
  desk = new Desk(api, join(process.env.SHIKIGAMI_HOME, "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh"); desk.set("self", "oc_self");
  for (const k of [LIN, GU]) setTrait(desk, k, names[k]!, "team", "星图组", NOW);
  sameProject(desk, "星图", "atlas", true); sameProject(desk, "对账", "ledger", true);
  ledger = new Ledger(":memory:");
  ledger.worked([{ id: S, name: "导出接口", project: "atlas", text: "接口写完了，测试环境能用", at: NOW - MINUTE, status: "blocked" }, { id: T, name: "对账脚本", project: "ledger", text: "在跑", at: NOW - MINUTE, status: "done" }]);
});
afterEach(() => { setSystemTime(); desk.db.close(); ledger.close(); for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });

const star: Rule = { scope: { kind: "project", project: "星图", names: ["atlas"] }, people: [{ id: GU, name: "顾言" }] }, mine: Rule = { scope: { kind: "project", project: "对账", names: ["ledger"] }, people: [] };
const leave = (...rules: Rule[]) => { setOwn(desk, { from: "2026-12-30", to: "2027-01-05", rules, mark: true }, now); return ownLeave(desk, now)!; };
const round = (items: object[] | string) => handoverRound(desk, { now: () => now, ledger: () => ledger, ask: async (q) => { asked.push(q); return typeof items === "string" ? { ok: false, why: "quota" } : { ok: true, text: JSON.stringify({ items }) }; } }, new AbortController().signal);
const item = (from: number[], title: string, more: object = {}) => ({ from, title, stands: "", may: "", own: false, ...more });
const view = () => handoverView(desk, now) as any;
const act = (verb: string, id = "", text = "") => handoverAct(desk, verb, id, text, () => now);
const press = async (id: string) => { const q = await act("ho-send", id); return typeof q === "object" ? { text: q.detail, got: await q.do() } : q; };

test("what is open is gathered with its project and links; private life, secrets, paths and other apps are not", () => {
  task(desk, undefined, { what: "导出接口分页 https://github.com/acme/atlas/pull/128 PR #128 在 /Users/me/atlas", owner: S, next: "每页 50 条还是 100 条", chat: G });
  task(desk, undefined, { what: "口令 password=hunter2hunter2", owner: S });
  task(desk, undefined, { what: "周末聚餐", owner: S, chat: "wx_friend" });
  const m = (id: string, more: Partial<Matter>): Matter => ({ id, title: id, outcome: "", state: "open", who: "", name: "", group: true, others: [], app: "lark", chat: G, where: "星图群", from: NOW - 5 * MINUTE, to: NOW - MINUTE, sent: 1, session: "", sessionName: "", life: false, ...more });
  ledger.put({ day: "2026-12-29", made: 1, headline: "", tries: 0, decided: [], open: [], matters: [m("登录页文案", { outcome: "等设计给最后一版" }), m("搬家", { life: true }), m("微信的事", { app: "wechat" }), m("发完了", { state: "done" })] });
  const { lines, held } = material(desk, ledger, NOW);
  desk.set("ask:0a0a0a0a", { id: "0a0a0a0a", owner: T, text: "对账要不要重跑 https://docs.example.com/d/1", at: NOW - MINUTE, state: "open" });
  expect(material(desk, ledger, NOW).lines.find((x) => x.text.startsWith("对账要不要重跑"))).toMatchObject({ project: "对账", links: ["https://docs.example.com/d/1"] });
  expect(lines.map((x) => [x.kind, x.project])).toEqual([["task", "星图"], ["matter", "星图"], ["session", "星图"]]);
  expect(lines[0]).toMatchObject({ text: "导出接口分页 PR 128 在 next: 每页 50 条还是 100 条", links: [], chat: G }); // the board keeps no links;
  expect(JSON.stringify(lines)).not.toMatch(/Users|hunter|聚餐|搬家|微信的事|发完了|对账脚本/);
  expect(held).toBe(1);
  expect(linksIn("http://a.com/x https://10.0.0.2/x https://nas.local/x https://a.com/x?token=abc https://u:p@a.com/ https://docs.a.com/d/1。")).toEqual(["https://docs.a.com/d/1"]);
});

test("who gets what follows from whom the user named; what is not clear is not guessed", () => {
  const l = leave(star, mine, { scope: { kind: "group", chat: G, title: "发布群" }, people: [{ id: LIN, name: "林知夏" }] });
  const line = (text: string, project: string, chat?: string): Line => ({ kind: "task", text, project, where: "", links: [], ...(chat ? { chat } : {}) });
  const list = [line("分页每页 50 条", "星图"), line("对账", "对账"), line("群里的事", "", G), line("不知道哪个项目", ""), line("别的项目", "别处"), line("删掉旧表", "星图"), line("漏掉的", "星图")];
  const got = take(desk, l, JSON.stringify({ items: [item([1], "分页", { stands: "写完了 80%", may: "每页 50 条吗" }), item([2], "对账"), item([3], "群里的事"), item([4], "不清楚的"), item([5], "别的项目"), item([6], "旧表", { may: "删掉旧表" }), item([1], "又一次"), item([99], "编的")] }), list)!;
  expect(got.pieces.map((p) => [p.title, p.to?.name, p.unclear ?? false, p.own ?? false])).toEqual([["分页", "顾言", false, false], ["对账", undefined, false, false], ["群里的事", "林知夏", false, false], ["不清楚的", undefined, true, false], ["别的项目", undefined, false, false], ["旧表", "顾言", false, true]]);
  expect(got.pieces[0]).toMatchObject({ stands: "", may: "每页 50 条吗" }); // 80% stands nowhere
  expect(got.missed).toBe(1);
  expect(take(desk, l, "no", list)).toBeNull();
  // Somebody away on these days gets nothing.
  setLeave(desk, GU, "顾言", { from: "2027-01-01", to: "2027-01-02" }, "", NOW);
  expect(take(desk, l, JSON.stringify({ items: [item([1], "分页")] }), list)!.pieces[0]!.to).toBeUndefined();
});

test("it is written once for a leave, told, and nothing goes out without the user's press on the whole text", async () => {
  task(desk, undefined, { what: "导出接口分页 https://github.com/acme/atlas/pull/128", owner: S, next: "每页 50 条还是 100 条" });
  await round([]);
  expect([asked.length, view()]).toEqual([0, undefined]); // no leave
  leave(mine); await round([]);
  expect([asked.length, view()]).toEqual([0, undefined]); // nobody to hand over to
  now += MINUTE; leave(star, mine);
  await round([item([1], "导出接口分页", { stands: "写完了", may: "每页 50 条还是 100 条" }), item([2], "发布", { own: true, stands: "还没发" })]); await round([]);
  expect(asked).toHaveLength(1);
  expect(notices(desk).map((n) => n.text)).toEqual(["交接单写好了。你看过、点了才会发出去。"]);
  now += 3 * 86_400_000; await round([]);
  expect(out).toEqual([]);
  now = NOW + 2 * MINUTE;
  expect(view()).toMatchObject({ state: "ready", people: [{ name: "顾言", unsure: false, pieces: [{ title: "导出接口分页", own: false }, { own: true }] }], rest: [], choices: [{ id: GU }] });
  const first = view().people[0].pieces[0], link = "https://github.com/acme/atlas/pull/128";
  expect(await act("ho-edit", first.id, JSON.stringify({ title: first.title, stands: first.stands, may: first.may, links: link + " https://nas.local/x" }))).toBe("gone");
  expect(await act("ho-edit", first.id, JSON.stringify({ title: first.title, stands: first.stands, may: first.may, links: link }))).toBeUndefined();
  const text = "我 12月30日 – 1月5日休假，这几件事这段时间麻烦你：\n\n1. 导出接口分页（星图）\n做到哪：写完了\n可能要你定：每页 50 条还是 100 条\n资料：https://github.com/acme/atlas/pull/128\n\n2. 发布（星图）\n这件等我回来。\n\n要定的时候会在飞书里问你，背景和选项会写全。";
  expect(await press(GU)).toEqual({ text, got: undefined });
  expect(out).toMatchObject([{ to: "oc_gu", text }]);
  // Their Shikigami reads the days off it.
  expect(heardDays.span("12月30日 – 1月5日", NOW)).toEqual({ from: "2026-12-30", to: "2027-01-05" });
  expect(view().people[0].sent).toBeString();
  const id = view().people[0].pieces[0].id;
  expect([await press(GU), await act("ho-edit", id, '{"title":"x","stands":"","may":""}'), await act("ho-to", id, ""), await act("ho-make")]).toEqual(["gone", "gone", "gone", "gone"]);
  expect(out).toHaveLength(1);
  endOwn(desk, now); await round([]);
  expect([view(), desk.get("handover")]).toEqual([undefined, undefined]);
});

test("a lost answer is sent again with the same key only, and not once Lark would take it for a new one", async () => {
  leave(star); await round([item([1], "导出接口")]);
  lose = true;
  expect(await press(GU)).toMatchObject({ got: "failed" });
  expect(view().people[0]).toMatchObject({ unsure: true });
  expect(await press(GU)).toMatchObject({ got: undefined });
  expect(new Set(out.map((x) => x.key)).size).toBe(1);
  expect(view().people[0].unsure).toBe(false);
  now += MINUTE; leave(star); await round([item([1], "导出接口")]);
  lose = true; await press(GU); now += 60 * MINUTE;
  expect(await press(GU)).toMatchObject({ got: "gone" });
  expect(out).toHaveLength(3);
});

test("the user changes, moves and leaves out; a text that changed after it was shown is not sent", async () => {
  leave(star, { scope: { kind: "group", chat: G, title: "发布群" }, people: [{ id: LIN, name: "林知夏" }] });
  await round([item([1], "导出接口")]);
  const id = view().people[0].pieces[0].id, q = (await act("ho-send", GU)) as { do: () => Promise<unknown> };
  expect(await act("ho-edit", id, JSON.stringify({ title: "导出接口分页", stands: "写完了", may: "" }))).toBeUndefined();
  expect(await q.do()).toBe("gone");
  expect(noteFor(ownLeave(desk, now)!, sheetOf(desk, now)!.sheet!.pieces, GU, "zh")).toContain("1. 导出接口分页（星图）\n做到哪：写完了");
  expect(await act("ho-to", id, "")).toBeUndefined();
  expect(view()).toMatchObject({ people: [], rest: [{ id }] });
  expect(await act("ho-send", GU)).toBe("gone");
  expect(await act("ho-to", id, "ou_stranger")).toBe("gone");
  expect(await act("ho-to", id, LIN)).toBeUndefined();
  for (const bad of ["nonsense", "null", '{"title":""}', JSON.stringify({ title: "x", stands: "password=hunter2hunter2", may: "" })]) expect(await act("ho-edit", id, bad)).toBe("gone");
  desk.set("trial", true);
  expect(desk.trial() ? await press(LIN) : { got: "failed" }).toMatchObject({ got: "failed" });
  expect(out).toEqual([]);
});

test("without an answer of the AI it says so, and is tried again only when the user asks", async () => {
  leave(star); await round("quota"); await round("quota");
  expect([asked.length, view().state, view().why]).toEqual([1, "failed", "quota"]);
  expect(await act("ho-make")).toBeUndefined();
  await round([item([1], "导出接口")]);
  expect(view().state).toBe("ready");
});

test("only the app on this Mac sees it, and sending asks with the whole text", async () => {
  leave(star); await round([item([1], "导出接口")]);
  const deps = { now: () => now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({ list: () => [] }) } as unknown as Deps, s = new AppSession(desk, deps);
  const send = (m: object) => s.handle(JSON.stringify({ id: 1, ...m })) as Promise<any>;
  expect((s.state() as any).handover).toBeUndefined();
  expect(await send({ do: "act", act: { do: "ho-send", id: GU } })).toMatchObject({ error: "unknown" });
  await send({ do: "hello", protocol: PROTOCOL, people: true });
  expect((s.state() as any).handover.people).toHaveLength(1);
  const { ask } = await send({ do: "act", act: { do: "ho-send", id: GU } });
  expect(ask).toMatchObject({ name: "顾言", detail: expect.stringContaining("1. 导出接口（星图）") });
  expect(out).toEqual([]);
  await send({ do: "confirm", question: ask.question });
  expect(out).toHaveLength(1);
});
