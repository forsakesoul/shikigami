// The switch "Free hand": sessions do what can be undone without asking; the rest is left for the summary.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, decide, instead, openAsks, pollAsks, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { digest, end, FREE, freeHand, given, isFree, note, steps } from "../src/platforms/lark/oncall-mandate.ts";
import { perform, type Act, type Panel } from "../src/platforms/lark/oncall-controls.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", S = "claude-aaaa0001", B = "claude-bbbb0002", HOUR = 3_600_000, MIN = 60_000;
const before = process.env.OCS_HOME;
let desk: Desk, reactions: { reaction_type: { emoji_type: string }; operator: { operator_id: string } }[], mine: object[], sent: string[], woken: string[][], wake: string | null, lark: boolean;
const stored = (id: string) => desk.get<Ask>("ask:" + id)!;
beforeEach(() => {
  setSystemTime(new Date(2026, 11, 24, 12)); // by day: at night what can wait is held back
  process.env.OCS_HOME = tempDir("ask-ocs-");
  reactions = []; mine = []; sent = []; woken = []; lark = true; wake = '{"stored":true,"wake":"delivered","exit":0}';
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => mine as never;
  api.get = async (...args: string[]) => {
    if (!lark) throw Error("offline");
    if (args[1] === "reactions") return { items: reactions };
    sent.push(args[args.indexOf("--text") + 1]!);
    return { message_id: "om_ask" + sent.length };
  };
  desk = new Desk(api, join(tempDir("ask-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c); return wake; } return ""; };
});
afterEach(() => { setSystemTime(); desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

const view = (panel?: Panel) => screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map(), panel });
const acts = (panel?: Panel) => view(panel).buttons.flatMap((b) => (b.target.kind === "act" ? [b.target.act] : []));
const on = async () => { const panel = await perform(desk, acts().find((x) => x.do === "ask" && x.then.do === "free")!, undefined); await perform(desk, acts(panel).find((x) => x.do === "free")!, panel); };

test("only the user's confirmed press switches it on; off needs no question", async () => {
  await expect(perform(desk, { do: "free", on: true }, undefined)).rejects.toThrow("Expired");
  expect(isFree(desk)).toBe(false);
  const panel = await perform(desk, acts().find((x) => x.do === "ask" && x.then.do === "free")!, undefined);
  expect(view(panel).text).toContain("包括发生产");
  await on();
  expect(isFree(desk)).toBe(true);
  await perform(desk, acts().find((x) => x.do === "free")!, undefined);
  expect(isFree(desk)).toBe(false);
  expect(view().text).toContain("关着");
});

test("any session notes and does what can be undone; the user gets the summary and can stop it", async () => {
  const t = Date.now();
  expect(() => note(desk, S, "切流量", "切回来", undefined, t)).toThrow("No mandate");
  await on();
  note(desk, S, "切流量", "切回来", undefined, t + 1);
  note(desk, B, "加拦截", "删掉这条", undefined, t + 2);
  expect(() => note(desk, B, "加拦截", " ", undefined, t + 3)).toThrow("--undo");
  expect(freeHand(desk, t + 3)).toMatchObject({ count: 2 });
  expect(given(desk, t + 3)).toEqual([]);
  expect(view().text).toContain("开着，做了 2 件");
  await pollAsks(desk, t + 9 * HOUR + 60_000);
  // Nothing waits for them: one line, without what was done, how to undo it, or an address.
  expect(sent.at(-1)).toBe("会话自己做了 2 件，都记了怎么撤回，不用你管。明细用 shikigami oncall mandate done 看。");
  expect(steps(desk, (x) => (x === S ? "对账" : undefined), t + 9 * HOUR)).toMatch(/^对账\n• \S+ \S+ 切流量\n  怎么撤回：切回来\n\nclaude-bbbb0002\n• .*加拦截\n  怎么撤回：删掉这条$/);
  mine = [{ message_id: "om_r", reply_to: "om_ask" + sent.length, msg_type: "text", content: "收回", sender: { id: ME } }];
  await pollAsks(desk, t + 10 * HOUR);
  expect(isFree(desk, t + 10 * HOUR)).toBe(false);
  expect(() => note(desk, S, "再切", "切回来", undefined, t + 10 * HOUR)).toThrow("No mandate");
});

test("it runs beside a mandate, survives months, and ends with another login", async () => {
  const t = Date.now(), a = await ask(desk, S, "事故处理", t, undefined, { mandate: { hours: 5, with: [] } });
  decide(desk, a.id, "yes", "tab", undefined, t);
  await on();
  expect(note(desk, S, "切流量", "切回来", undefined, t + 1).id).toBe(FREE);
  expect(note(desk, S, "切流量", "切回来", a.id, t + 1).id).toBe(a.id);
  expect(isFree(desk, t + 200 * 24 * HOUR)).toBe(true);
  desk.set("plan", { ...desk.plan(), owner: "ou_new" });
  expect(isFree(desk)).toBe(false);
  desk.set("plan", { ...desk.plan(), owner: ME });
  expect(end(desk, FREE)).toBe(true);
});

test("what cannot be undone is left without a message, what the host stopped still reaches the user; reading is agreed to at once", async () => {
  await on();
  for (const flags of [{}, { single: true }, { changes: true }, { mandate: true }]) expect(instead(desk, S, "切流量", flags)).toContain("oncall act");
  for (const flags of [{ final: true }, { blocked: true }, { readOnly: true }]) expect(instead(desk, S, "删旧表", flags)).toBeUndefined();
  expect(await ask(desk, S, "看日志", undefined, undefined, { readOnly: true })).toMatchObject({ state: "yes", via: "standing" });
  expect(sent).toEqual([]);
  await ask(desk, S, "删旧表", undefined, undefined, { final: "删掉的数据回不来" });
  expect(sent).toEqual([]);
  expect(openAsks(desk)).toEqual([]); // for three minutes more may be added
  await pollAsks(desk, Date.now() + 4 * MIN);
  expect(view().text).toContain("撤不回的是：删掉的数据回不来");
  expect(view().text).toContain("没做，写进汇总了");
  await ask(desk, S, "被宿主拦下", undefined, undefined, { blocked: true });
  expect(sent).toHaveLength(1);
});

test("what cannot be undone comes up on the Mac at once and once, not in Lark; nothing if requests are off", async () => {
  const t = Date.now(), { choose, forgetNotice, noticeOf } = await import("../src/platforms/lark/notify.ts");
  await on();
  const a = await ask(desk, S, "删旧表", t, undefined, { final: "数据回不来" });
  await pollAsks(desk, t + 5_000);
  expect(noticeOf(desk, "ask:" + a.id)).toBeUndefined();
  await pollAsks(desk, t + 3 * MIN);
  expect(noticeOf(desk, "ask:" + a.id)).toMatchObject({ tier: "decide", to: "mac", open: { ask: a.id } });
  forgetNotice(desk, "ask:" + a.id);
  await pollAsks(desk, t + 3 * MIN + 5_000);
  expect(noticeOf(desk, "ask:" + a.id)).toBeUndefined();
  choose(desk, "decide", "off");
  const b = await ask(desk, S, "买域名", t + 4 * MIN, undefined, { final: "钱退不了" });
  await pollAsks(desk, t + 8 * MIN);
  expect(noticeOf(desk, "ask:" + b.id)).toBeUndefined();
  expect(sent).toEqual([]);
});

test("a row says what somebody wrote who waits for a word", async () => {
  const { firstLine } = await import("../src/platforms/lark/oncall-app.ts");
  expect(firstLine("「林知夏」在等你一句话：\n> 周五行吗\n\n值班没有回。").split("\n")[0]).toBe("「林知夏」在等你一句话：周五行吗");
  expect(firstLine("Lea is waiting for a word from you:\n> Friday?").split("\n")[0]).toBe("Lea is waiting for a word from you: Friday?");
});

test("the summary lists what was left; only the user's words with its number have it done", async () => {
  const t = Date.now();
  await on();
  const a = await ask(desk, S, "删旧表", t, undefined, { final: "数据回不来" }), b = await ask(desk, B, "买域名", t + 1, undefined, { final: "钱退不了" });
  await pollAsks(desk, t + HOUR);
  expect(sent).toEqual([]);
  await pollAsks(desk, t + 9 * HOUR + 60_000);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toBe("✋ 有 2 件撤不回的等你定，还没做，不回就不做。\n【1】删旧表。撤不回的是：数据回不来。要做就回「做 1」。\n【2】买域名。撤不回的是：钱退不了。要做就回「做 2」。");
  reactions = [{ reaction_type: { emoji_type: "THUMBSUP" }, operator: { operator_id: ME } }]; // "seen" is not a yes
  mine = [{ message_id: "om_r1", reply_to: "om_ask1", msg_type: "text", content: "好", sender: { id: ME } }];
  await pollAsks(desk, t + 10 * HOUR);
  expect([stored(a.id).state, stored(b.id).state]).toEqual(["open", "open"]);
  mine = [{ message_id: "om_r2", reply_to: "om_ask1", msg_type: "text", content: "做 2", sender: { id: ME } }];
  await pollAsks(desk, t + 11 * HOUR);
  expect([stored(a.id).state, stored(b.id).state]).toEqual(["open", "yes"]);
  expect(woken.map((w) => w.at(-2))).toEqual([B]);
  await pollAsks(desk, t + 34 * HOUR); // listed once
  expect(sent).toHaveLength(1);
  await pollAsks(desk, t + 80 * HOUR); // over, and nobody is woken for that
  expect(stored(a.id).state).toBe("expired");
  expect(woken).toHaveLength(1);
});

test("what waited goes back to its session without a yes; a message to a chat and what the host stopped stay", async () => {
  const a = await ask(desk, S, "切流量"), m = await ask(desk, S, "事故处理", undefined, undefined, { mandate: { hours: 5, with: [] } });
  const b = await ask(desk, B, "被宿主拦下", undefined, undefined, { blocked: true }), c = await ask(desk, B, "发给同事", undefined, { chat: "oc_k", hash: "x" });
  await on();
  expect(openAsks(desk).map((x) => x.id).sort()).toEqual([b.id, c.id].sort());
  expect(desk.get<Ask>("ask:" + a.id)!.state).toBe("words");
  expect(desk.get<Ask>("ask:" + m.id)!.state).toBe("words");
  await pollAsks(desk);
  expect(woken.map((w) => w.at(-2))).toEqual([S, S]);
  expect(woken[0]!.at(-1)).toContain("没有同意也没有拒绝");
});

test("several such things of one session become one question before anybody sees it, with one answer; another session's stay apart", async () => {
  const t = Date.now();
  await on();
  const a = await ask(desk, S, "删旧表", t, undefined, { final: "数据回不来", noWay: "备份放不下" }), b = await ask(desk, S, "删旧日志\n影响：查不到去年的", t + MIN, undefined, { final: "日志回不来" }), c = await ask(desk, B, "买域名", t + MIN, undefined, { final: "钱退不了" });
  expect(b.id).toBe(a.id);
  expect(c.id).not.toBe(a.id);
  expect((await ask(desk, S, "删旧表", t + MIN, undefined, { final: "数据回不来" })).parts).toHaveLength(2); // the same is not added twice
  expect(openAsks(desk)).toEqual([]);
  await pollAsks(desk, t + 3 * MIN);
  expect(openAsks(desk).find((x) => x.id === a.id)).toMatchObject({ left: true, text: "1. 删旧表\n\n2. 删旧日志\n影响：查不到去年的", final: "1. 数据回不来；2. 日志回不来", noWay: "备份放不下" });
  // It can be read now, so it does not grow any more.
  expect((await ask(desk, S, "删旧图", t + 3 * MIN, undefined, { final: "图回不来" })).id).not.toBe(a.id);
  await pollAsks(desk, t + 9 * HOUR + MIN);
  expect(sent[0]).toContain("有 3 件撤不回的等你定");
  expect(sent[0]).toContain("【1】2 件一起：删旧表；删旧日志。撤不回的是：1. 数据回不来；2. 日志回不来。要做就回「做 1」。");
  mine = [{ message_id: "om_r3", reply_to: "om_ask1", msg_type: "text", content: "做 1", sender: { id: ME } }];
  await pollAsks(desk, t + 10 * HOUR);
  expect(stored(a.id).state).toBe("yes");
  expect(woken[0]!.at(-1)).toContain("> 2. 删旧日志");
});

test("without a free hand they are gathered too, and then asked like any other", async () => {
  const t = Date.now();
  const a = await ask(desk, S, "删旧表", t, undefined, { final: "数据回不来" });
  await ask(desk, S, "删旧日志", t + 1, undefined, { final: "日志回不来" });
  expect(sent).toEqual([]);
  await pollAsks(desk, t + 3 * MIN);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("2. 删旧日志");
  expect(sent[0]).toContain("撤不回的是：1. 数据回不来；2. 日志回不来");
  expect(stored(a.id)).toMatchObject({ state: "open", message: "om_ask1" });
  expect(stored(a.id).left).toBeUndefined();
});

test("what waits comes first, by the names the user knows; nothing to say, nothing sent; each summary reaches the Mac", async () => {
  const { forgetNotice, noticeOf } = await import("../src/platforms/lark/notify.ts"), t = Date.now(), late = t + 9 * HOUR + MIN;
  await on();
  expect(await digest(desk, late)).toBeUndefined();
  expect(sent).toEqual([]);
  desk.set("notify-app", process.pid);
  for (let i = 0; i < 24; i++) note(desk, S, "第 " + i + " 步", "退回第 " + i + " 步", undefined, t + i);
  await digest(desk, late, [{ id: "x", owner: B, at: t, text: "删旧表\n很长的说明", final: "数据回不来。" }], (x) => (x === B ? "整理数据" : undefined));
  expect(sent).toEqual(["✋ 有 1 件撤不回的等你定，还没做，不回就不做。\n【1】整理数据：删旧表。撤不回的是：数据回不来。要做就回「做 1」。\n\n会话自己做了 24 件，都记了怎么撤回，不用你管。明细在 App 的日报里。"]);
  expect(noticeOf(desk, "digest")!.text).toBe(sent[0]!.replace("不回就不做。", "不回就不做。在 App 里定。").replace("要做就回「做 1」。", ""));
  desk.set("notice:digest", { ...noticeOf(desk, "digest")!, sent: late, shown: late }); // the last one was shown and stays in the store
  note(desk, S, "再一步", "退回", undefined, late + 1);
  await digest(desk, late + 12 * HOUR);
  expect(noticeOf(desk, "digest")).toMatchObject({ text: "会话自己做了 1 件，都记了怎么撤回，不用你管。明细在 App 的日报里。", open: { page: "daily", day: "2026-12-24" } });
  expect(noticeOf(desk, "digest")!.sent).toBeUndefined();
  forgetNotice(desk, "digest");
  for (const l of ["en", "ja", "es"]) {
    desk.set("locale", l);
    note(desk, S, "x", "y", undefined, late + 13 * HOUR);
    desk.set("digest-tried", 0);
    await digest(desk, late + 24 * HOUR, [{ id: "x", owner: B, at: t, text: "Delete the old table", final: "the data" }]);
    expect(sent.at(-1)).toMatch(/【1】Delete the old table/);
    expect(sent.at(-1)!.split("\n")).toHaveLength(4);
    expect(sent.at(-1)).not.toContain("claude-");
  }
});
