// Learning how the user writes in one chat: only what they typed, tried out before anything is kept.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chatVoices, setChatVoice, voiceIn } from "../src/chat-voice.ts";
import { mayBeLong, tooLong } from "../src/platforms/length.ts";
import { ChatLearner, ENOUGH, exampleOf, split, textOf } from "../src/platforms/lark/chat-learn.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import type { Desk } from "../src/platforms/lark/oncall.ts";
import type { Sample, StyleSource } from "../src/platforms/lark/style.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const RIDE = "oc_ride", NOW = Date.parse("2026-12-31T04:00:00Z"), DAY = 86_400_000;
let env: NodeJS.ProcessEnv, prompts: string[], cancelled: string[], reads: number[], replies: (prompt: string) => string | undefined;
beforeEach(() => {
  const home = tempDir("chat-learn-");
  env = { HOME: home, OCS_HOME: join(home, "ocs"), SHIKIGAMI_HOME: join(home, "s") };
  prompts = []; cancelled = []; reads = [];
  replies = (p) => p.startsWith("Describe") ? JSON.stringify({ rules: "很短\n不用句号", examples: [2, 1, 99] }) : JSON.stringify({ replies: Array(3).fill(p.includes("很短") ? "行\n七点" : "好的，没有问题。") });
});
afterEach(() => { replies = () => undefined; });
const desk = () => {
  const runs = new Map<string, string>();
  return { agent: (what: string, ...rest: string[]) => {
    if (what === "cancel") { cancelled.push(rest[0]!); return {}; }
    if (what === "result") { const reply = replies(runs.get(rest[0]!)!); return reply === undefined ? { id: rest[0], state: "running" } : { id: rest[0], state: "ended", code: 0, residual: false, reply }; }
    const id = rest[rest.indexOf("--run-id") + 1]!;
    runs.set(id, rest.at(-1)!); prompts.push(rest.at(-1)!);
    return { id };
  } } as unknown as Desk;
};
/** One question and one answer an hour, the newest first in time at the end. */
const chatOf = (n: number, from = 20): LarkMessage[] => Array.from({ length: n }, (_, i) => {
  const t = NOW - from * DAY + i * 3_600_000;
  return [{ message_id: "q" + i, content: "第" + "一二三四五六七八九十"[i % 10] + "圈几点" + "啊哦呀"[i % 3] + "?", msg_type: "text", sender: { id: "ou_a", name: "阿木林" }, create_time: String(t) },
    { message_id: "a" + i, content: "七点" + "甲乙丙丁戊己庚辛壬癸"[i % 10] + "子丑寅卯"[Math.floor(i / 10) % 4], msg_type: "text", sender: { id: "me", name: "我自己" }, create_time: String(t + 60_000) }] as unknown as LarkMessage[];
}).flat();
const source = (messages: LarkMessage[]): StyleSource => ({ self: "me", recorded: false, isChat: () => true, kind: async () => "group", direct: async () => ({ chats: [], more: false }),
  read: async (_, since) => { reads.push(Math.round((NOW - since) / DAY)); return { messages: messages.filter((m) => Number(m.create_time) >= since), complete: true }; } });
const learner = () => new ChatLearner(desk(), env, async () => { await Bun.sleep(1); });
const run = (l: ChatLearner, messages: LarkMessage[], changed = () => {}) => l.start(RIDE, { chat: RIDE }, "group", () => source(messages), new Set(), "zh", changed, NOW);

test("it learns, shows three questions in three ways, and keeps nothing before a yes", async () => {
  const l = learner(), seen: (string | undefined)[] = [];
  await run(l, chatOf(40), () => seen.push(l.of(RIDE)?.state));
  expect(seen).toEqual(["reading", "writing", "ready"]);
  const v = l.of(RIDE)!;
  expect(v).toMatchObject({ days: 30, n: 40, usual: 4, long: 4, turn: 1 });
  expect(v.tries).toHaveLength(3);
  expect(v.tries[0]).toMatchObject({ now: "好的，没有问题。", then: "行\n七点" });
  // What it is tried on was not learnt from, and is no example.
  for (const t of v.tries) { expect(prompts[0]).not.toContain(JSON.stringify([t.was])); expect(v.examples.some((e) => e.endsWith("→ " + t.was))).toBeFalse(); expect(prompts[1] + prompts[2]!).not.toContain(t.was); }
  expect(v.examples).toHaveLength(5);
  expect(existsSync(join(env.OCS_HOME!, "chat-voice.json"))).toBeFalse();
  expect(l.drop(RIDE, v.examples[0]!)).toBeTrue();
  expect(l.drop(RIDE, "never was one")).toBeFalse();
  const text = l.text(RIDE);
  expect(text.split("\n")).toHaveLength(6);
  expect(l.use(RIDE, NOW)).toBeTrue();
  expect(voiceIn({ chat: RIDE }, env)).toBe(text);
  expect(chatVoices(env)[RIDE]!.learnt).toEqual({ n: 40, at: NOW, usual: 4, long: 4 });
  expect(l.of(RIDE)).toBeUndefined();
});

test("what an agent sent, or reads like one, is not learnt from; names and numbers are no examples", async () => {
  const more = [{ message_id: "x", content: "代发的这句", msg_type: "text", marked: true, sender: { id: "me" }, create_time: String(NOW - DAY) }, { message_id: "y", content: "好的，" + "这里是一段很长的说明".repeat(15), msg_type: "text", sender: { id: "me" }, create_time: String(NOW - DAY + 1) }] as unknown as LarkMessage[];
  const l = learner();
  await run(l, [...chatOf(40), ...more]);
  expect(l.of(RIDE)!.n).toBe(40);
  expect(prompts.join()).not.toMatch(/代发的这句|很长的说明|阿木林/);
  const s = (q: string, ...reply: string[]): Sample => ({ thread: "t", date: "2026-12-01", scene: "group", basis: "filtered", context: [q], reply });
  expect(exampleOf(s("几点集合", "七点半", "桥头见"))).toBe("几点集合 → 七点半 / 桥头见");
  for (const [q, a] of [["[name]来吗", "来"], ["电话多少", "13800001111"], ["在哪看", "https://a.example/x"], ["几点", "字".repeat(61)], ["几点", "见 @[name]"]]) expect(exampleOf(s(q!, a!))).toBeUndefined();
  expect(Buffer.byteLength(textOf("规".repeat(100), Array(9).fill("问".repeat(20) + " → " + "答".repeat(20))))).toBeLessThanOrEqual(600);
  expect(split([s("好", "嗯")]).asked).toEqual([]);
});

test("too little: it looks further back, then says so and asks no AI", async () => {
  const l = learner();
  await run(l, chatOf(ENOUGH - 1));
  expect(reads).toEqual([30, 90]);
  expect(l.of(RIDE)).toMatchObject({ state: "few", days: 90, n: ENOUGH - 1 });
  expect(prompts).toEqual([]);
  expect(l.use(RIDE)).toBeFalse();
  await run(l, chatOf(40, 60));
  expect(l.of(RIDE)).toMatchObject({ state: "ready", days: 90, n: 40 });
});

test("not like them: once more from what was read, told what was wrong", async () => {
  const l = learner();
  await run(l, chatOf(40));
  await l.again(RIDE, "zh", () => {});
  expect(reads).toEqual([30]);
  expect(prompts[3]).toContain("did not sound like them");
  expect(l.of(RIDE)!.state).toBe("ready");
  replies = () => "no JSON";
  await l.again(RIDE, "zh", () => {});
  expect(l.of(RIDE)!.state).toBe("failed");
  expect(chatVoices(env)).toEqual({});
});

test("stopping ends the run, and nothing comes of it later", async () => {
  const l = learner();
  replies = () => undefined;
  const over = run(l, chatOf(40));
  while (prompts.length === 0) await Bun.sleep(1);
  l.stop("oc_other");
  expect(l.of(RIDE)!.state).toBe("writing");
  l.stop(RIDE);
  await over;
  expect([l.of(RIDE), cancelled.length]).toEqual([undefined, 1]);
});

test("a message three times as long as nearly all of theirs comes back once, with how they write there", () => {
  const at = (text: string, chat = RIDE) => tooLong({ env, app: "wechat", chat, text, lang: "zh", own: Array(9).fill("好"), others: [] }, NOW);
  const text = "这条有三十个字以上，平时没有人会觉得它很长，可是在这个群里你从来不这样说话的。";
  expect([mayBeLong(text, env), at(text)]).toEqual([false, undefined]);
  setChatVoice(RIDE, "很短\n几点 → 七点", env, NOW, { n: 40, usual: 4, long: 9 });
  expect(mayBeLong(text, env)).toBeTrue();
  expect(at(text, "oc_other")).toBeUndefined();
  expect(at(text)).toContain("几点 → 七点");
  expect(at(text)).toBeUndefined();
  // Changed by hand their length still holds; as everywhere again it does not.
  setChatVoice(RIDE, "很短", env, NOW + 1);
  expect(chatVoices(env)[RIDE]!.learnt?.long).toBe(9);
  setChatVoice(RIDE, "", env, NOW + 2);
  expect(mayBeLong(text, env)).toBeFalse();
});
