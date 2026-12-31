// How often the user talks to whom, and what that makes of the rings. All invented.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTrait } from "../src/platforms/lark/card.ts";
import { forget, setTag } from "../src/platforms/lark/know.ts";
import { befriend } from "../src/platforms/lark/friends.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { link, meeting } from "../src/platforms/lark/people.ts";
import { peopleView, type Contact } from "../src/platforms/lark/people-view.ts";
import { barOf, countPrivate, countTalk, dayOf, ENOUGH, OFTEN, privateDue, WEEKLY } from "../src/platforms/lark/talk.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", LIN = "ou_lin", GU = "ou_gu", LU = "ou_lu", NEW = "ou_new", BOT = "ou_bot", DAY = 86_400_000, NOW = new Date(2026, 11, 28, 12).getTime();
type Sent = { id: string; to: string; ago: number; type?: string; text?: string; marked?: true; group?: { mentions?: string[]; answers?: string } };
let desk: Desk, sent: Sent[], calls: string[][], contacts: Contact[], env: { OCS_HOME: string }, during: (() => void) | undefined, fail: boolean;
const time = (ago: number) => { const d = new Date(NOW - ago * DAY); return dayOf(d.getTime()) + " " + String(d.getHours()).padStart(2, "0") + ":00"; };
beforeEach(() => {
  env = { OCS_HOME: tempDir("talk-ocs-") };
  mkdirSync(join(env.OCS_HOME, "lark"), { recursive: true });
  writeFileSync(join(env.OCS_HOME, "lark", "agent-sent.jsonl"), JSON.stringify({ at: NOW - 80 * DAY, ids: ["om_agent"] }) + "\n");
  sent = []; calls = []; during = undefined; fail = false;
  contacts = [{ key: LIN, app: "lark", name: "林知夏" }, { key: GU, app: "lark", name: "顾言" }, { key: LU, app: "lark", name: "陆小满" }];
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.get = async (...a: string[]) => {
    calls.push(a); during?.();
    if (fail) throw Error("timeout");
    const flag = (n: string) => a[a.indexOf(n) + 1]!;
    if (a[1] === "+search-user") return { users: flag("--user-ids").split(",").filter((u) => u !== BOT).map((u) => ({ open_id: u, localized_name: u === NEW ? "何川" : "x" })) };
    if (a[1] === "+messages-mget") return { messages: flag("--message-ids").split(",").map((id) => ({ message_id: id, sender: { id: id.replace("om_by_", "ou_"), sender_type: id === "om_by_bot" ? "app" : "user" } })) };
    const from = Date.parse(flag("--start")), to = Date.parse(flag("--end")), p2p = flag("--chat-type") === "p2p";
    const hits = sent.filter((s) => (s.group === undefined) === p2p && NOW - s.ago * DAY >= from && NOW - s.ago * DAY < to);
    // Two pages, to see that both are read.
    const second = a.includes("--page-token"), part = second ? hits.slice(1) : hits.slice(0, 1);
    return { has_more: !second && hits.length > 1, page_token: "t", messages: part.map((s) => ({ message_id: s.id, chat_id: "oc_x", create_time: time(s.ago), msg_type: s.type ?? "text", content: s.text ?? "好", ...(s.marked ? { marked: true } : {}), sender: { id: ME, sender_type: "user" }, ...(s.group ? { mentions: s.group.mentions?.map((id) => ({ id })), reply_to: s.group.answers } : { chat_partner: { open_id: s.to } }) })) };
  };
  desk = new Desk(api, tempDir("talk-"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("know", { on: true, at: 0, queue: [], total: 0 });
});
afterEach(() => desk.db.close());
const say = (to: string, ago: number, over: Partial<Sent> = {}) => sent.push({ id: "om_" + sent.length, to, ago, ...over });
const all = async (now = NOW) => { for (let i = 0; i < 25 && (await countTalk(desk, now, env)); i++); };
const view = (now = NOW) => peopleView(desk, contacts, now, "zh"), ring = (key: string) => view().people.find((p) => p.accounts.some((a) => a.key === key))?.talk?.ring;

test("three rings, by what the user wrote and by nothing else", async () => {
  for (let i = 0; i < OFTEN; i++) say(LIN, i + 0.1);
  for (let i = 0; i < WEEKLY - 1; i++) say(GU, i + 0.1);
  await all();
  expect([ring(LIN), ring(GU), ring(LU)]).toEqual([1, 2, 3]);
  // Filling in a card, a tag, being the boss: nobody moves.
  setTrait(desk, LU, "陆小满", "title", "设计师", NOW);
  setTrait(desk, "me", "me", "boss", "陆小满", NOW, LU);
  setTag(desk, LU, "陆小满", "老板", true, NOW);
  expect(ring(LU)).toBe(3);
  expect(view().people.map((p) => p.name)).toEqual(["林知夏", "顾言", "陆小满"]);
  expect(view().people[0]!.talk).toMatchObject({ days: OFTEN, last: dayOf(NOW - 0.1 * DAY) });
  expect(view().counted).toEqual({ state: "done", often: WEEKLY });
});

test("how many days are often depends on the user", () => {
  const busy = Array.from({ length: ENOUGH }, () => 20);
  expect(barOf([])).toBe(WEEKLY);
  expect(barOf(busy)).toBe(OFTEN);
  expect(barOf([...busy.slice(1), 6, 5, 1])).toBe(6);
  expect(barOf([12, 9, 3, 2, 1])).toBe(WEEKLY); // few people: about once a week
});

test("days alone count for more than a late word in a group", async () => {
  for (const ago of [40, 41, 42, 43, 44]) say(GU, ago); // often, but not this month
  say(LIN, 9);
  say("", 0.1, { group: { mentions: [LU] } });
  await all();
  expect(view().people.map((p) => [p.name, p.talk!.ring])).toEqual([["顾言", 2], ["林知夏", 2], ["陆小满", 2]]);
  expect(view().people[0]!.talk).toMatchObject({ days: 0, long: 5 });
});

test("in Lark, who only wrote in the same large group is for the list, until one of the two turns to the other", async () => {
  contacts.length = 0;
  const room = (who: string, name: string, spoke?: ReadonlyMap<string, readonly string[]>) => meeting(desk, [{ who: "me", name: "me" }, { who, name }, { who: "ou_else", name: "江野" }], "oc_1", NOW - DAY, spoke), seldom = () => view().people.filter((p) => p.seldom).map((p) => p.name).sort();
  room(LIN, "林知夏"); room(GU, "顾言"); room(LU, "陆小满"); room("ou_boss", "贺知舟");
  expect(seldom()).toEqual([]); // not counted yet: nobody knows
  say("", 1, { group: { mentions: [LIN] } });
  await all();
  expect(seldom()).toEqual(["江野", "贺知舟", "陆小满", "顾言"].sort());
  room(GU, "顾言", new Map([[GU, [dayOf(NOW - DAY)]]])); // they answered the user
  room(GU, "顾言"); // and that stays
  setTrait(desk, LU, "陆小满", "title", "设计师", NOW); // the user noted something
  setTrait(desk, "me", "me", "boss", "贺知舟", NOW, "ou_boss");
  expect(seldom()).toEqual(["江野"]);
});

test("many messages of one day are one day; older than 90 days is nothing", async () => {
  for (let i = 0; i < 20; i++) say(LIN, 0.01 * (i + 1));
  say(GU, 95);
  await all();
  expect(view().people.find((p) => p.name === "林知夏")!.talk).toMatchObject({ ring: 2, days: 1 });
  expect(ring(GU)).toBe(3);
});

test("agents, forwards, bots and @all do not count; an answer or a mention in a group does", async () => {
  say(LIN, 1, { id: "om_agent" });
  say(LIN, 1.5, { marked: true }); // had the AI mark
  say(LIN, 2, { type: "merge_forward" });
  say("", 1, { group: { mentions: ["@_all", "all"], answers: "om_by_bot" } });
  say(LIN, 85, { text: "已完成处理。目前情况如下：\n- 第一项已经修复\n- 第二项已经验证\n- 第三项正在进行" }); // before there was a record of agents
  await all();
  expect(ring(LIN)).toBe(3);
  say("", 3, { group: { mentions: [GU] } });
  say("", 4, { group: { answers: "om_by_lu" } });
  desk.set("talk", null);
  await all();
  expect([ring(GU), ring(LU)]).toEqual([2, 2]);
  expect(view().people.find((p) => p.name === "陆小满")!.talk).toEqual({ ring: 2, days: 0, group: dayOf(NOW - 4 * DAY) });
});

test("while it counts nobody has a ring; it goes on after a failure", async () => {
  say(LIN, 1);
  await countTalk(desk, NOW, env);
  expect(view().counted.state).toBe("counting");
  expect(ring(LIN)).toBeUndefined();
  fail = true;
  await expect(countTalk(desk, NOW, env)).rejects.toThrow();
  fail = false;
  const before = calls.length;
  await all();
  expect(calls.length - before).toBeLessThan(40); // the first part is not read again
  expect(ring(LIN)).toBe(2);
});

test("once a day only what is new", async () => {
  await all();
  const n = calls.length;
  expect(await countTalk(desk, NOW + DAY / 2, env)).toBe(false);
  expect(calls).toHaveLength(n);
  sent.push({ id: "om_later", to: LU, ago: -0.9 });
  await countTalk(desk, NOW + DAY, env);
  expect(calls.length - n).toBeLessThanOrEqual(4);
  expect(peopleView(desk, contacts, NOW + DAY, "zh").people.find((p) => p.name === "陆小满")!.talk).toMatchObject({ ring: 2, days: 1 });
});

test("only while the learning is on, and forgotten with the rest", async () => {
  say(LIN, 1);
  desk.set("know", { on: false, at: 0, queue: [], total: 0 });
  expect(await countTalk(desk, NOW, env)).toBe(false);
  expect(calls).toEqual([]);
  expect(view().counted.state).toBe("off");
  desk.set("know", { on: true, at: 0, queue: [], total: 0 });
  await all();
  forget(desk);
  expect(desk.get("talk") ?? null).toBeNull();
  // Forgotten while a part is read: it does not come back.
  desk.set("know", { on: true, at: 0, queue: [], total: 0 });
  during = () => { during = undefined; forget(desk); };
  expect(await countTalk(desk, NOW, env)).toBe(false);
  expect(desk.get("talk") ?? null).toBeNull();
});

test("nothing that was written is kept; whoever was missing on the page is there, a bot is not", async () => {
  say(NEW, 1, { text: "明早九点对账" });
  say(BOT, 1);
  await all();
  expect(JSON.stringify(desk.db.query("select v from local").all())).not.toContain("对账");
  expect(view().people.map((p) => p.name).sort()).toEqual(["何川", "林知夏", "陆小满", "顾言"].sort());
  expect(ring(NEW)).toBe(2);
});

test("groups with both of them; one person's accounts count together", async () => {
  meeting(desk, [{ who: "me", name: "me" }, { who: LU, name: "陆小满" }, { who: GU, name: "顾言" }], "oc_1", NOW - DAY);
  meeting(desk, [{ who: "me", name: "me" }, { who: LU, name: "陆小满" }, { who: GU, name: "顾言" }], "oc_2", NOW - DAY);
  contacts.push({ key: "wechat:wx_gu", app: "wechat", name: "顾言" }, { key: "wechat:wx_mum", app: "wechat", name: "林秋" });
  link(desk, { app: "lark", key: GU, name: "顾言" }, { app: "wechat", key: "wechat:wx_gu", name: "顾言" }, "said", NOW);
  await all();
  expect(view().people.find((p) => p.name === "陆小满")).toMatchObject({ groups: 2, talk: { ring: 3 } });
  // An account on Discord says nothing about how much they talk.
  link(desk, { app: "lark", key: LU, name: "陆小满" }, { app: "discord", key: "discord:@lu", name: "lu" }, "said", NOW);
  expect(view().people.find((p) => p.name === "陆小满")).toMatchObject({ talk: { ring: 3 } });
  befriend(desk, { key: "wechat:wx_mum", chat: "wx_mum", name: "林秋" }, true, NOW);
  expect(privateDue(desk, NOW)).toBe(true);
  const mine = (ago: number, own = true) => ({ message_id: "m" + ago, create_time: time(ago), msg_type: "text", content: "好", sender: { id: own ? "wx_me" : "wx_mum" } });
  const read: string[] = [];
  await countPrivate(desk, { owner: "wx_me", ours: () => false, past: async (c) => { read.push(c); return Array.from({ length: OFTEN }, (_, i) => mine(i + 0.1)) as never; } }, async () => [{ chat: "wx_gu", at: NOW - 3 * DAY }, { chat: "wx_mum", at: NOW }], NOW);
  expect(read).toEqual(["wx_mum"]); // only those the user named are read
  expect([ring("wechat:wx_gu"), ring("wechat:wx_mum")]).toEqual([2, 1]);
  expect(privateDue(desk, NOW)).toBe(false);
});
