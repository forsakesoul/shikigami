// People who decide for the user: only the user sets them, only their own answers count, the first one stands, the user's comes first.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { Database } from "bun:sqlite";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { answerNote, asked, decide, instead, openAsks, pollAsks, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { perform, type Act, type Panel } from "../src/platforms/lark/oncall-controls.ts";
import { decidesHere, delegate, delegateWords, isGrave, settingFor, settings, suggest, wishes, type By } from "../src/platforms/lark/oncall-delegate.ts";
import { askThem, begin, goesTo, pollDelegates, textHits } from "../src/platforms/lark/oncall-deputy.ts";
import { oncall } from "../src/platforms/lark/oncall-cli.ts";
import { sameProject } from "../src/platforms/lark/know.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { recordSent } from "../src/platforms/lark/sent-log.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { asking, isAnswer } from "../src/platforms/lark/routing.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { readState, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", KIT = "ou_kit", UMA = "ou_uma", ANN = "ou_ann", G = "oc_team", S = "claude-aaaa0001", TEXT = "Shall we switch the test page to the new layout? It takes a minute and I can switch it back", HOUR = 3_600_000;
const names: Record<string, string> = { [ME]: "Remo Vale", [KIT]: "Kit", [UMA]: "Uma", [ANN]: "Ann" }, dm = (id: string) => "oc_dm_" + id.slice(3);
type Msg = { message_id: string; chat_id: string; sender: { id: string; sender_type: string }; msg_type: string; content: string; reply_to?: string; create_time: string; deleted?: boolean; thread_id?: string };
const before = process.env.OCS_HOME;
let desk: Desk, chat: Msg[], reactions: { on: string; emoji: string; by: string; at: number }[], woken: { to: string; text: string }[], taken: Record<string, [number, number]>, sends: string[][], inGroup: string[], lark: boolean, told: string[];
const pad = (n: number) => String(n).padStart(2, "0"), clock = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const write = (by: string, content: string, more: Partial<Msg> = {}): string => {
  const id = "om_" + (chat.length + 1);
  chat.push({ message_id: id, chat_id: G, sender: { id: by, sender_type: "user" }, msg_type: "text", content, create_time: clock(), ...more });
  return id;
};
const react = (on: string, emoji: string, by: string) => reactions.push({ on, emoji, by, at: Date.now() });
const later = (ms: number) => setSystemTime(new Date(Date.now() + ms));
const stored = (id: string) => desk.get<Ask>("ask:" + id)!;
const look = async () => { later(61_000); await pollDelegates(desk); await pollAsks(desk); };
const posted = (a: Ask, n = 0) => stored(a.id).to!.posts[n]!.message!;
beforeEach(() => {
  setSystemTime(new Date(2026, 11, 24, 10)); // by day: at night nobody is asked
  process.env.OCS_HOME = tempDir("delegate-ocs-");
  chat = []; reactions = []; woken = []; taken = {}; sends = []; told = []; inGroup = [ME, KIT, UMA, ANN]; lark = true;
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.self = async () => [] as never;
  api.get = async (...args: string[]) => {
    if (!lark) throw Error("offline");
    const flag = (f: string) => args[args.indexOf(f) + 1]!, params = () => JSON.parse(flag("--params"));
    switch (args[1]) {
      case "+search-user": return { users: flag("--user-ids").split(",").filter((x) => names[x]).map((x) => ({ open_id: x, localized_name: names[x], p2p_chat_id: dm(x) })) };
      case "chat.members": return { items: inGroup.map((x) => ({ member_id: x, name: names[x] })), has_more: false };
      case "freebusys": { const b = taken[JSON.parse(flag("--data")).user_id]; return { freebusy_list: b ? [{ start_time: new Date(b[0]).toISOString(), end_time: new Date(b[1]).toISOString() }] : [] }; }
      case "chats": return { name: "Layout team", chat_mode: "group" };
      case "+messages-mget": return { messages: chat.filter((m) => flag("--message-ids").split(",").includes(m.message_id)) };
      case "+chat-messages-list": return { messages: chat.filter((m) => m.chat_id === flag("--chat-id")).slice().reverse().sort((a, b) => (args.includes("asc") ? a.create_time.localeCompare(b.create_time) || Number(a.message_id.slice(3)) - Number(b.message_id.slice(3)) : 0)), has_more: false };
      case "+threads-messages-list": return { messages: chat.filter((m) => m.thread_id === flag("--thread")) };
      case "reactions":
        if (args[2] === "create") { react(params().message_id, JSON.parse(flag("--data")).reaction_type.emoji_type, ME); return {}; }
        return { items: reactions.filter((r) => r.on === params().message_id).map((r) => ({ reaction_type: { emoji_type: r.emoji }, operator: { operator_id: r.by, operator_type: "user" }, action_time: String(r.at) })) };
    }
    if (args.includes("--user-id") && flag("--user-id") === ME) { told.push(flag("--text")); return { message_id: "om_self" + told.length }; }
    sends.push(args);
    const to = args.includes("--chat-id") ? flag("--chat-id") : chat.find((m) => m.message_id === flag("--message-id"))!.chat_id;
    return { message_id: write(ME, JSON.parse(flag("--content")).text.replace(/<at[^>]*>(.*?)<\/at>/g, "@$1"), { chat_id: to, ...(args.includes("--message-id") ? { reply_to: flag("--message-id") } : {}) }), chat_id: to };
  };
  desk = new Desk(api, join(tempDir("delegate-"), "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "en");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push({ to: c.at(-2)!, text: c.at(-1)! }); return '{"stored":true,"wake":"delivered","exit":0}'; } return ""; };
});
afterEach(() => { setSystemTime(); desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

const view = (panel?: Panel, lang: "zh" | "en" | "ja" | "es" = "en") => screen(desk.status(), lang, { icon: () => undefined, pane: () => undefined, names: new Map(), panel });
const acts = (panel?: Panel) => view(panel).buttons.flatMap((b) => (b.target.kind === "act" ? [b.target.act] : []));
/** The user's two clicks. */
const press = async (what: Act["do"], pick: (a: any) => boolean = () => true) => {
  const panel = await perform(desk, acts().find((x) => x.do === "ask" && x.then.do === what && pick(x.then))!, undefined);
  await perform(desk, acts(panel).find((x) => x.do === what)!, panel);
  return panel;
};
const set = async (where: Parameters<typeof suggest>[2], ...ids: string[]) => { await suggest(desk, S, where, ids); await press("delegate"); };
const put = async (place: Parameters<typeof askThem>[3] = { chat: G }, about: Parameters<typeof askThem>[4] = {}, text = TEXT) => (await askThem(desk, S, text, place, about)).ask;

test("a session only suggests; the user's confirmed press sets it, and ends it at once", async () => {
  const w = await suggest(desk, S, { chat: G }, [KIT, UMA]);
  expect(w).toMatchObject({ key: "group:" + G, people: [{ id: KIT, name: "Kit" }, { id: UMA, name: "Uma" }] }); // names from Lark
  expect(settings(desk)).toEqual([]);
  expect(goesTo(desk, { chat: G }, TEXT, {})).toEqual({ why: "nobody" });
  await expect(perform(desk, { do: "delegate", key: w.key, at: w.at }, undefined)).rejects.toThrow("Expired");
  const panel = await perform(desk, acts().find((x) => x.do === "ask" && x.then.do === "delegate")!, undefined);
  expect(view(panel).text.replace(/\s+/g, "")).toContain("Whatyouanswercomesfirst"); // wrapped anywhere
  // Another suggestion since then is not what the user saw.
  later(1000);
  await suggest(desk, S, { chat: G }, [ANN]);
  await expect(perform(desk, (panel as Extract<Panel, { kind: "ask" }>).then, panel)).rejects.toThrow("Changed");
  expect(settings(desk)).toEqual([]);
  await press("delegate");
  expect(settings(desk)).toMatchObject([{ people: [{ id: ANN }] }]);
  expect(wishes(desk)).toEqual([]);
  expect(view().text).toContain("group Layout team: Ann");
  await perform(desk, acts().find((x) => x.do === "undelegate")!, undefined);
  expect(settings(desk)).toEqual([]);
  for (const [where, ids] of [[{ chat: G }, [ME]], [{ chat: G }, ["ou_nobody"]], [{ chat: G }, []], [{ chat: G, all: true }, [KIT]], [{}, [KIT]], [{ all: true }, [KIT, KIT]]] as const) await expect(suggest(desk, S, where, [...ids])).rejects.toThrow();
  await expect(delegate(desk, ["set", "--all", KIT], () => S)).rejects.toThrow("suggest");
  // Another Lark login has settings of its own.
  await set({ all: true }, KIT);
  desk.set("plan", { ...desk.plan(), owner: "ou_other" });
  expect(settings(desk)).toEqual([]);
});

test("agreeing to one question sets nothing else, and high-risk matters are a switch of their own that starts off", async () => {
  await set({ chat: G }, KIT);
  const s = settings(desk)[0]!;
  expect(s.grave).toBeUndefined();
  await expect(perform(desk, { do: "grave", key: s.key, at: s.at, on: true }, undefined)).rejects.toThrow("Expired");
  for (const [text, about] of [["Shall I delete the old rows?", {}], ["可以上线吗", {}], ["Shall I buy two more seats?", {}], ["Kann ich den Token erneuern?", {}], [TEXT, { final: "the old page is gone" }]] as const) expect(goesTo(desk, { chat: G }, text, about)).toEqual({ why: "grave" });
  const a = await put({ chat: G }, { final: "the old page is gone" });
  expect(a.to).toBeUndefined();
  await press("grave");
  expect(goesTo(desk, { chat: G }, "Shall I delete the old rows?", {})).toMatchObject({ grave: true });
  expect(goesTo(desk, { chat: G }, TEXT, { blocked: true })).toEqual({ why: "blocked" }); // a host's check is the user's to lift
  await perform(desk, acts().find((x) => x.do === "grave")!, undefined); // off needs no question
  expect(settings(desk)[0]!.grave).toBeFalse();
  // Somebody new does not inherit it.
  await press("grave");
  await set({ chat: G }, UMA);
  expect(settings(desk)[0]).toMatchObject({ people: [{ id: UMA }] });
  expect(settings(desk)[0]!.grave).toBeUndefined();
  expect(isGrave(TEXT)).toBeFalse();
});

test("the closest setting counts: group, project, everywhere; else the user", async () => {
  expect(settingFor(desk, { chat: G, project: "atlas" })).toBeUndefined();
  await set({ all: true }, ANN);
  sameProject(desk, "atlas", "atlas-web", true);
  await set({ project: "atlas" }, UMA);
  await set({ chat: G }, KIT);
  const who = (at: Parameters<typeof settingFor>[1]) => settingFor(desk, at)?.people[0]!.id;
  expect([who({ chat: G, project: "atlas" }), who({ chat: "oc_other", project: "Atlas" }), who({ project: "atlas-web" }), who({ project: "ledger" }), who({})]).toEqual([KIT, UMA, UMA, ANN, ANN]);
  // A name that a session adds later does not widen what the user agreed to.
  sameProject(desk, "atlas", "ledger", true);
  expect(who({ project: "ledger" })).toBe(ANN);
  // The closest one without the switch does not fall through to a wider one that has it.
  await press("grave", (a) => a.key === "all");
  expect(goesTo(desk, { chat: G }, "Shall I delete the old rows?", {})).toEqual({ why: "grave" });
  expect(goesTo(desk, { project: "ledger" }, "Shall I delete the old rows?", {})).toHaveProperty("to");
  for (const l of ["zh", "en", "ja", "es"] as const) expect(delegateWords[l].confirm({ kind: "all" }, [{ id: ANN, name: "Ann" }])).toMatch(/所有群和私聊|all groups and direct chats|すべてのグループと個人チャット|todos los grupos y chats directos/);
});

test("asked in the group in one message; others and bots do not count, the person's reply does, and the session hears under which setting", async () => {
  await set({ chat: G }, KIT, UMA);
  const a = await put();
  expect(sends).toHaveLength(1);
  expect(JSON.parse(sends[0]![sends[0]!.indexOf("--content") + 1]!).text).toBe('<at user_id="ou_kit">Kit</at> <at user_id="ou_uma">Uma</at> ' + TEXT);
  expect(told).toEqual([]); // nothing to the user
  expect((await put()).id).toBe(a.id); // the same open one is not sent twice
  expect(view().text).toContain("Waiting for Kit, Uma in Layout team");
  write(ANN, "yes, do it", { reply_to: posted(a) });
  write(KIT, "yes, do it", { reply_to: posted(a), sender: { id: KIT, sender_type: "app" } } as never);
  write(KIT, "yes to something else");
  react(posted(a), "THUMBSUP", ANN);
  await look();
  expect(stored(a.id).state).toBe("open");
  react(posted(a), "THUMBSUP", UMA);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "yes", by: { who: "delegate", id: UMA, name: "Uma", scope: { kind: "group", chat: G } } });
  expect(woken).toHaveLength(1);
  expect(woken[0]!.to).toBe(S);
  expect(woken[0]!.text).toContain("Uma agreed");
  expect(woken[0]!.text).toContain("the user set Kit, Uma to decide for them in the group Layout team");
  expect(reactions.some((r) => r.on === posted(a) && r.emoji === "Get" && r.by === ME)).toBeTrue(); // seen on the question, no message
  expect(sends).toHaveLength(1);
  const out: string[] = [], log = console.log;
  console.log = (x: string) => out.push(x);
  try { asked(desk, [a.id]); } finally { console.log = log; }
  expect(JSON.parse(out[0]!)).toMatchObject({ answer: "yes", answeredBy: { who: "delegate", openId: UMA, name: "Uma" }, under: { scope: "group", chat: G, people: ["Kit", "Uma"], highRisk: false } });
});

test("a word that they will get back is no answer, nor is what their AI wrote", async () => {
  await set({ chat: G }, KIT);
  const a = await put();
  write(KIT, "Let me check and get back to you", { reply_to: posted(a) });
  write(KIT, "[sent by AI] Yes, go ahead", { reply_to: posted(a) });
  await look();
  await look();
  expect(stored(a.id).state).toBe("open");
  expect(woken).toEqual([]);
  await expect(begin(desk, a.id)).rejects.toThrow("waits for an answer");
  write(KIT, "go ahead", { reply_to: posted(a) });
  await look();
  expect(stored(a.id)).toMatchObject({ state: "words", words: "go ahead", by: { id: KIT } });
  // Their AI passed on what they said themselves.
  const b = await put({ chat: G }, {}, "Shall we also switch the footer?");
  write(KIT, "[sent by AI, approved by me] yes, do", { reply_to: posted(b) });
  await look();
  expect(stored(b.id)).toMatchObject({ state: "words", words: "yes, do" });
});

test("a written answer is passed on as words, and the reply stays with this one question", async () => {
  await set({ chat: G }, KIT);
  const a = await put({ chat: G, under: write(ANN, "what about the page?") });
  expect(sends[0]).toContain("+messages-reply");
  react(posted(a), "THUMBSUP", KIT);
  write(KIT, "after lunch please", { reply_to: posted(a) });
  await look();
  expect(stored(a.id)).toMatchObject({ state: "words", words: "after lunch please" });
  expect(answerNote(stored(a.id), "zh")).toContain("没说同意就别做");
  chat.push({ ...chat[0]!, message_id: "om_x", chat_id: "oc_elsewhere" });
  await expect(put({ chat: G, under: "om_x" }, {}, "Shall we also switch the footer?")).rejects.toThrow("--reply-to");
});

test("the user's own answer comes first, also afterwards; what a session sent from their account is not theirs", async () => {
  await set({ chat: G }, KIT);
  const a = await put();
  const bySession = write(ME, "yes, go", { reply_to: posted(a) });
  recordSent(process.env, { ids: [bySession], text: "yes, go" });
  await look();
  expect(stored(a.id).state).toBe("open");
  react(posted(a), "THUMBSUP", KIT);
  react(posted(a), "ThumbsDown", ME);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "no", by: { who: "user", id: ME } });
  const b = await put({ chat: G }, {}, "Shall we also switch the footer?");
  react(posted(b), "THUMBSUP", KIT);
  await look();
  expect(stored(b.id).by?.id).toBe(KIT);
  later(2 * HOUR);
  write(ME, "not this week", { reply_to: posted(b) });
  await look();
  expect(stored(b.id)).toMatchObject({ state: "words", words: "not this week", by: { who: "user" }, before: { state: "yes", by: { id: KIT } } });
  expect(woken.at(-1)!.text).toContain("the earlier answer does not");
  // And from the tab, while somebody else is asked.
  const c = await put({ chat: G }, {}, "Shall we switch the header too?");
  expect(decide(desk, c.id, "yes", "tab")).toBeTrue();
  expect(stored(c.id).by).toEqual({ who: "user", id: ME });
});

test("an objection before the start stops it and goes to the user", async () => {
  await set({ chat: G }, KIT, UMA);
  const a = await put();
  react(posted(a), "THUMBSUP", KIT);
  await look();
  write(UMA, "fine by me +1", { reply_to: posted(a) });
  write(UMA, "ok", { reply_to: posted(a) });
  await look();
  expect(stored(a.id).state).toBe("yes");
  woken = [];
  later(60_000);
  const message = posted(a);
  write(UMA, "please wait, the demo is today", { reply_to: message });
  await expect(begin(desk, a.id)).rejects.toThrow("Do not start"); // looks once more by itself
  expect(stored(a.id)).toMatchObject({ state: "open", moved: { yes: "Kit", no: "Uma", said: "please wait, the demo is today" }, before: { state: "yes" } });
  expect(stored(a.id).to).toBeUndefined();
  expect(woken[0]!.text).toContain("that yes no longer counts");
  await pollAsks(desk);
  expect(told.at(-1)).toContain("Kit agreed, then Uma objected");
  react(message, "THUMBSUP", KIT);
  await look();
  expect(stored(a.id).state).toBe("open"); // now only the user
  decide(desk, a.id, "yes", "tab");
  expect((await begin(desk, a.id)).begun).toBeNumber();
});

test("an objection after the start tells the session and the user, once, and the record stays", async () => {
  await set({ chat: G }, KIT, UMA);
  const a = await put();
  react(posted(a), "THUMBSUP", KIT);
  await look();
  await begin(desk, a.id);
  woken = []; told = [];
  react(posted(a), "ThumbsDown", UMA);
  await look();
  await look();
  expect(stored(a.id)).toMatchObject({ state: "yes", objected: { by: { id: UMA } } });
  expect(woken).toHaveLength(1);
  expect(woken[0]!.text).toContain("You have begun: stop");
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("Uma objects");
});

test("without the group they are asked one by one in direct chats: the first, then the next instead of a reminder", async () => {
  await set({ project: "atlas" }, KIT, UMA);
  inGroup = [ME, ANN];
  const a = await put({ chat: G, project: "atlas" });
  expect(chat.map((m) => m.chat_id)).toEqual([dm(KIT)]);
  expect(chat[0]!.content).toBe(TEXT); // no mention
  await look();
  expect(sends).toHaveLength(1);
  later(4 * HOUR);
  await look();
  expect(chat.map((m) => m.chat_id)).toEqual([dm(KIT), dm(UMA)]);
  later(5 * HOUR);
  await look();
  expect(sends).toHaveLength(2); // nobody is asked twice
  write(KIT, "yes", { chat_id: dm(KIT) }); // people do not quote there
  await look();
  expect(stored(a.id)).toMatchObject({ state: "words", words: "yes", by: { id: KIT, scope: { kind: "project", project: "atlas" } } });
  expect(answerNote(stored(a.id), "en")).toContain("for the project atlas");
});

test("in a direct chat an answer without a quote counts only while it is clear what it is about", async () => {
  await set({ all: true }, KIT);
  const a = await put({}), b = await put({}, {}, "Shall we also switch the footer?");
  write(KIT, "yes", { chat_id: dm(KIT) });
  await look();
  expect(openAsks(desk)).toHaveLength(2);
  write(KIT, "no, later", { chat_id: dm(KIT), reply_to: posted(b) });
  await look();
  expect([stored(a.id).state, stored(b.id).state]).toEqual(["open", "words"]);
  write(ME, "how was the trip?", { chat_id: dm(KIT) });
  await look();
  chat = chat.filter((m) => m.content !== "yes");
  write(KIT, "great", { chat_id: dm(KIT) });
  const c = await put({}, {}, "Shall we switch the header too?");
  decide(desk, a.id, "no", "tab");
  write(ME, "see you there", { chat_id: dm(KIT) });
  write(KIT, "sure", { chat_id: dm(KIT) });
  await look();
  expect(stored(c.id).state).toBe("open"); // that was about the trip
});

test("silence: one reminder by day, then it lapses and is no yes", async () => {
  await set({ chat: G }, KIT);
  const a = await put();
  later(4 * HOUR);
  await look();
  await look();
  expect(sends).toHaveLength(2);
  expect(sends[1]).toContain("+messages-reply");
  write(KIT, "?", { reply_to: "om_nothing" });
  later(18 * HOUR); // the night after
  await look();
  expect(sends).toHaveLength(2);
  later(3 * HOUR);
  await look();
  expect(stored(a.id).state).toBe("expired");
  expect(woken.at(-1)!.text).toContain("No answer is not a yes");
  expect(woken.at(-1)!.text).toContain("--user");
  await expect(begin(desk, a.id)).rejects.toThrow("expired");
});

test("nothing goes out at night, and a reply to the reminder counts", async () => {
  await set({ chat: G }, KIT);
  setSystemTime(new Date(2026, 11, 24, 23, 30));
  const a = await put();
  await look();
  expect(sends).toEqual([]);
  setSystemTime(new Date(2026, 11, 25, 8, 5));
  await look();
  expect(sends).toHaveLength(1);
  later(4 * HOUR);
  await look();
  write(KIT, "go ahead", { reply_to: stored(a.id).to!.posts[0]!.reminder! });
  await look();
  expect(stored(a.id).words).toBe("go ahead");
});

test("the quiet hours are those the user chose, also for whoever decides", async () => {
  desk.set("notify", { from: 12, to: 14 });
  await set({ chat: G }, KIT);
  expect(settings(desk)[0]!.by).toBe(S); // who suggested it stays
  setSystemTime(new Date(2026, 11, 24, 13));
  await put();
  await look();
  expect(sends).toEqual([]);
  setSystemTime(new Date(2026, 11, 24, 23, 30));
  await look();
  expect(sends).toHaveLength(1);
});

test("ending the setting takes the question back to the user, and a yes of somebody who was taken off does not count", async () => {
  await set({ chat: G }, KIT, UMA);
  const a = await put();
  await perform(desk, acts().find((x) => x.do === "undelegate" && x.id === KIT)!, undefined);
  react(posted(a), "THUMBSUP", KIT);
  await look();
  expect(stored(a.id).state).toBe("open");
  const by: By = { who: "delegate", id: KIT };
  expect(decide(desk, a.id, "yes", "lark", undefined, Date.now(), false, by)).toBeFalse();
  await perform(desk, acts().find((x) => x.do === "undelegate" && !x.id)!, undefined);
  react(posted(a), "THUMBSUP", UMA);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "open", moved: { names: "Kit, Uma" } });
  expect(told.at(-1)).toContain("you changed the setting");
  // Agreed, then ended before the start.
  await set({ chat: G }, KIT);
  const b = await put({ chat: G }, {}, "Shall we also switch the footer?");
  react(posted(b), "THUMBSUP", KIT);
  await look();
  await perform(desk, acts().find((x) => x.do === "undelegate" && !x.id)!, undefined);
  await expect(begin(desk, b.id)).rejects.toThrow("ended the setting");
});

test("what cannot be sent goes to the user after a few tries, with one key for all of them", async () => {
  await set({ chat: G }, KIT);
  const send = desk.api.get, keys: string[] = [];
  desk.api.get = async (...args: string[]) => { if (args[1] === "+messages-send" && args.includes("--chat-id")) { keys.push(args[args.indexOf("--idempotency-key") + 1]!); throw Error("offline"); } return send(...args); };
  const a = await put();
  for (let i = 0; i < 6; i++) await look();
  expect(new Set(keys).size).toBe(1);
  expect(keys).toHaveLength(5);
  expect(stored(a.id).to).toBeUndefined();
  expect(told.at(-1)).toContain(TEXT);
  lark = false;
  expect(await askThem(desk, S, "Shall we also switch the footer?", { chat: G })).toMatchObject({ why: "gone" });
});

test("a paused group, a trial and people the user wants to see first: the user is asked", async () => {
  await set({ chat: G }, KIT);
  desk.set("review", [G]);
  expect(goesTo(desk, { chat: G }, TEXT, {})).toEqual({ why: "shown" });
  desk.set("review", []);
  desk.set("trial", true);
  expect(goesTo(desk, { chat: G }, TEXT, {})).toEqual({ why: "held" });
});

test("the text is checked before it goes out", async () => {
  await set({ chat: G }, KIT);
  const bad = async (text: string, why: string) => { await expect(put({ chat: G }, {}, text)).rejects.toThrow(why); };
  await bad("Can claude-aaaa0001 go on with the layout?", "secret, an ID");
  await bad("Merge 3f9ac1d27b into the test branch?", "secret, an ID");
  await bad("See /Users/x/notes, fine to go on?", "secret, an ID");
  await bad("Shikigami wants to know if the layout is fine", "Write as the user");
  await bad("Remo Vale asks if the layout is fine", "names the user");
  await bad("Is the layout fine? ".repeat(20), "Too long");
  expect(sends).toEqual([]);
  expect(openAsks(desk)).toEqual([]);
  // What was said in a direct chat that this session answers stays there.
  desk.set("direct:" + dm(ANN), true);
  updateState(process.env, (x) => { (x as unknown as { party: object }).party = { members: [{ chat: dm(ANN), owner: S, active: 1, title: "Ann" }] }; });
  write(ANN, "honestly I think the new layout looks rather cheap to our partners", { chat_id: dm(ANN) });
  await bad("The new layout looks rather cheap to our partners. Keep the old one?", "direct chat");
  // Chinese goes through the style check.
  const slop = join(tempDir("slop-"), "slop"), env = { HOME: tempDir("home-"), PATH: "/usr/bin:/bin", OCS_STOP_SLOP: slop };
  writeFileSync(slop, '#!/bin/sh\necho \'{"meta":{"mode":"chat"},"items":[{"id":"IM3","flagged":false}]}\'\n'); chmodSync(slop, 0o755);
  expect(textHits("测试页换成新版行吗？不行我再换回去", [], [], "zh", [], env)).toEqual([]);
  expect(textHits("测试页换成新版行吗？", [], [], "zh", [], { ...env, OCS_STOP_SLOP: "off" }).join()).toContain("没跑成");
  expect(textHits("这条请示你看下", [], [], "zh", [], env).join()).toContain("请示");
  // No more than three wait at once.
  for (const x of ["footer", "header", "sidebar"]) await put({ chat: G }, {}, "Shall we switch the " + x + "?");
  await bad("Shall we switch the menu?", "already wait");
});

test("asking somebody else does not use up the user's three a day", async () => {
  await set({ chat: G }, KIT);
  for (const x of ["footer", "header", "sidebar"]) { const a = await put({ chat: G }, {}, "Shall we switch the " + x + "?"); decide(desk, a.id, "no", "tab"); }
  expect(instead(desk, S, TEXT, {})).toBeUndefined();
});

test("the Mac app shows whom a request waits for, and sets people only with the ID of its question", async () => {
  const deps: Deps = { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => undefined as never };
  const s = new AppSession(desk, deps), act = (what: string, more: object = {}) => s.handle(JSON.stringify({ id: 1, do: "act", act: { do: what, ...more } })) as Promise<any>;
  desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now());
  await suggest(desk, S, { all: true }, [KIT, UMA]);
  expect((s.state() as any).suggested).toMatchObject([{ id: "all", scope: "all", people: [{ id: KIT, name: "Kit" }, { id: UMA }] }]);
  const { ask } = await act("delegate", { id: "all" });
  expect(ask.detail).toContain("affects all groups and direct chats");
  expect(settings(desk)).toEqual([]);
  expect(await s.handle(JSON.stringify({ id: 2, do: "confirm", question: ask.question }))).toEqual({ id: 2, ok: {} });
  expect((s.state() as any).delegates).toMatchObject([{ id: "all", scope: "all", grave: false }]);
  const a = await put({});
  expect((s.state() as any).asks).toMatchObject([{ id: a.id, waitsFor: "Kit" }]);
  expect((s.state() as any).asks[0].canLater).toBeUndefined();
  expect((await act("grave", { id: "all" })).ask.detail).toContain("cannot be undone");
  expect(await act("undelegate", { id: "all", person: KIT })).toEqual({ id: 1, ok: {} });
  expect(settings(desk)[0]!.people).toEqual([{ id: UMA, name: "Uma" }]);
  expect(await act("undelegate", { id: "all", person: "ou_x" })).toMatchObject({ error: "gone" });
  deps.mayAct = async () => false;
  for (const x of ["delegate", "undelegate", "grave", "ungrave", "nodelegate"]) expect(await act(x, { id: "all" })).toMatchObject({ error: "readonly" });
});

test("no command sets, ends or widens it", async () => {
  for (const args of [["delegate", "--all", KIT], ["delegate", "set", KIT], ["delegate", "end", "all"], ["delegate", "grave", "all"]]) await expect(oncall(args, undefined, () => S)).rejects.toThrow();
});

test("in direct chats whoever is in a meeting comes after the others, and nobody is reminded in the middle of one", async () => {
  await set({ project: "atlas" }, KIT, UMA);
  inGroup = [ME, ANN];
  const now = Date.now(), H = 3_600_000;
  taken = { [KIT]: [now, now + H] };
  await put({ chat: G, project: "atlas" });
  expect(chat.map((m) => m.chat_id)).toEqual([dm(UMA)]);
  await set({ project: "alone" }, KIT);
  taken = { [KIT]: [now, now + 6 * H] };
  await put({ chat: G, project: "alone" }, {}, TEXT.replace(/\?$/, " today?"));
  expect(chat.at(-1)!.chat_id).toBe(dm(KIT)); // the only one: asked all the same
  for (let i = 0; i < 5; i++) { later(H); await pollDelegates(desk); }
  const reminded = () => chat.filter((m) => m.chat_id === dm(KIT) && m.reply_to);
  expect(reminded()).toEqual([]);
  later(90 * 60_000); await pollDelegates(desk);
  expect(reminded()).toHaveLength(1);
});

test("their answer is the asking session's: on-call and the group's session leave it alone", async () => {
  const home = tempDir("answer-");
  asking({ OCS_HOME: home }, G, [KIT], "om_q");
  const state = readState({ OCS_HOME: home });
  expect(isAnswer(state, { reply_to: "om_q", sender: { id: KIT } })).toBe(true);
  expect(isAnswer(state, { reply_to: "om_q", sender: { id: UMA } })).toBe(false);
  expect(isAnswer(state, { reply_to: "om_other", sender: { id: KIT } })).toBe(false);
  expect(isAnswer(state, { reply_to: null, sender: { id: KIT } })).toBe(false);

  const t: Target = { chat: G, scope: "group", name: "Team", since: 1 }, api = new OncallApi(ME), d = new Desk(api, tempDir("answer-desk-"));
  api.get = async () => ({}); // never the lark-cli of this computer
  d.agent = (...a: string[]) => ({ id: a[a.indexOf("--run-id") + 1] }); // nor its codex
  const plan: Plan = { owner: ME, epoch: "one", allSince: 0, targets: { [G]: t }, excluded: [] };
  d.set("plan", plan);
  asking(process.env, G, [KIT], "om_q");
  const reply = (id: string, by: string) => ({ chat_id: G, message_id: id, msg_type: "text", content: "Can you use the old one?", reply_to: "om_q", sender: { id: by, sender_type: "user" }, create_time: clock() });
  api.read = async () => ({ messages: [reply("om_r1", KIT)] as never, has_more: false });
  await d.scan(plan, t);
  expect(d.rooms()).toEqual([]);
  // The same words from somebody who was not asked are looked at.
  api.read = async () => ({ messages: [reply("om_r2", UMA), reply("om_r1", KIT)] as never, has_more: false });
  await d.scan(plan, t);
  expect(d.rooms()).toHaveLength(1);
  d.db.close();
});

test("the command line passes the flags of delegate suggest on", async () => {
  const home = tempDir("delegate-cli-"), env = { ...process.env, HOME: home, OCS_HOME: home, SHIKIGAMI_HOME: home, LANG: "en_US.UTF-8" };
  for (const flags of [["--chat", G], ["--project", "Shop"], ["--all"]]) {
    const p = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "lark", "oncall", "delegate", "suggest", ...flags, KIT], { env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const said = await new Response(p.stderr).text() + await new Response(p.stdout).text();
    await p.exited;
    // It gets as far as the command itself, which has nobody to suggest to in an empty home.
    expect(said).not.toMatch(/unknown (?:flag|option)|usage/i);
    expect(said).toMatch(/not set up|Only for a session|session|No chat app is connected/i);
  }
});

const DM = dm(KIT);
test("a group's setting does not reach into direct chats: the question says so, and so do the list and the status", async () => {
  for (const l of ["zh", "en", "ja", "es"] as const) {
    expect(delegateWords[l].confirm({ kind: "group", chat: G, title: "Team" }, [{ id: KIT, name: "Kit" }])).toMatch(/只管这个群|this group only|このグループだけ|solo para este grupo/);
    expect(delegateWords[l].confirm({ kind: "all" }, [{ id: KIT, name: "Kit" }])).not.toMatch(/只管这个群|this group only|このグループだけ|solo para este grupo/);
  }
  await set({ chat: G }, KIT);
  expect(goesTo(desk, { chat: DM }, TEXT, {})).toEqual({ why: "nobody" });
  expect(view().text.replace(/\s+/g, " ")).toContain("Kit (not direct chats or other groups)");
  expect(desk.status().delegates[0]).toMatchObject({ counts: expect.stringContaining("not in direct chats") });
});

test("the first request from the direct chat of somebody who decides in a group: one handshake agrees to it and lets them decide there too", async () => {
  await set({ chat: G }, KIT);
  const other = await put({ chat: dm(ANN) });
  expect(other.widen).toBeUndefined(); // Ann decides nowhere
  const a = await put({ chat: DM }, {}, TEXT + "?");
  expect(a).toMatchObject({ widen: { chat: DM, person: { id: KIT, name: "Kit" }, group: "Layout team", grave: false } });
  expect(a.pooled).toBeUndefined();
  expect(told.at(-1)).toContain("🤝 yes, and Kit also decides in your direct chat");
  expect(told.at(-1)).toContain("high-risk matters still come to you");
  expect((await put({ chat: DM }, {}, "And shall we keep it for the evening?")).widen).toBeUndefined(); // offered once
  const on = stored(a.id).message!;
  react(on, "SHAKE", KIT); // only the user's own
  await look();
  expect(stored(a.id).state).toBe("open");
  react(on, "SHAKE", ME);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "yes", wide: true });
  expect(settings(desk).find((s) => s.key === "group:" + DM)).toMatchObject({ scope: { chat: DM, direct: true, title: "Kit" }, people: [{ id: KIT }] });
  expect(settings(desk).find((s) => s.key === "group:" + DM)!.grave).toBeUndefined();
  expect(wishes(desk)).toEqual([]);
  expect(told.at(-1)).toContain("Kit now decides for you in your direct chat too");
  expect(woken.find((w) => w.text.includes(a.id))!.text).toContain("oncall ask --chat " + DM);
  // From now on it is put to them, in that chat. High-risk matters and other chats are still the user's.
  const b = await put({ chat: DM }, {}, "Shall we show the banner on Friday as well?");
  expect(b.to).toMatchObject({ key: "group:" + DM, posts: [{ to: [KIT], chat: DM }] });
  expect(b.to!.chat).toBeUndefined();
  write(KIT, "yes", { chat_id: DM, reply_to: posted(b) });
  await look();
  expect(stored(b.id)).toMatchObject({ by: { who: "delegate", id: KIT } });
  expect(goesTo(desk, { chat: DM }, "Shall I delete the old rows?", {})).toEqual({ why: "grave" });
  expect(goesTo(desk, { chat: dm(UMA) }, TEXT, {})).toEqual({ why: "nobody" });
});

test("a plain yes widens nothing; a no beside the handshake is unclear; a setting that changed meanwhile is not copied", async () => {
  await set({ chat: G }, KIT);
  const a = await put({ chat: DM });
  react(stored(a.id).message!, "THUMBSUP", ME);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "yes" });
  expect(settings(desk)).toHaveLength(1);
  // High-risk matters were added in the group: that is another setting, so it is offered again, on those terms.
  await press("grave", (x) => x.key === "group:" + G);
  later(3 * HOUR);
  const b = await put({ chat: DM }, {}, "Shall we show the banner on Friday as well?");
  expect(b.widen).toMatchObject({ grave: true });
  expect(told.at(-1)).toContain("high-risk matters are included");
  const on = stored(b.id).message!;
  react(on, "SHAKE", ME); react(on, "ThumbsDown", ME);
  await look();
  expect(stored(b.id).state).toBe("open");
  reactions = reactions.filter((r) => r.emoji !== "ThumbsDown");
  await perform(desk, acts().find((x) => x.do === "grave" && x.on === false)!, undefined);
  await look();
  expect(stored(b.id)).toMatchObject({ state: "yes" });
  expect(stored(b.id).wide).toBeUndefined();
  expect(settings(desk)).toHaveLength(1);
  expect(told.at(-1)).toContain("Nothing was set for the direct chat with Kit");
});

test("on the tab it is one button with one question, also with high-risk matters; the suggestion beside the settings does the same", async () => {
  await set({ chat: G }, KIT);
  await press("grave");
  const a = await put({ chat: DM });
  await expect(perform(desk, { do: "answer", id: a.id, yes: true, always: "wide" }, undefined)).rejects.toThrow("Expired");
  const panel = await perform(desk, acts().find((x) => x.do === "ask" && x.then.do === "answer" && x.then.always === "wide")!, undefined);
  expect(view(panel).text.replace(/\s+/g, "")).toContain("Kitalsodecidesinyourdirectchat");
  await perform(desk, acts(panel).find((x) => x.do === "answer" && x.yes && x.always === "wide")!, panel);
  expect(stored(a.id)).toMatchObject({ state: "yes", via: "tab", wide: true });
  expect(settings(desk).find((s) => s.key === "group:" + DM)).toMatchObject({ grave: true });
  await perform(desk, { do: "undelegate", key: "group:" + DM }, undefined);
  desk.set("widen:" + DM, null);
  later(3 * HOUR);
  await put({ chat: DM }, {}, "Shall we show the banner on Friday as well?");
  expect(wishes(desk)).toMatchObject([{ key: "group:" + DM, grave: true, scope: { direct: true } }]);
  expect(delegateWords.en.confirm(wishes(desk)[0]!.scope, wishes(desk)[0]!.people, true)).toContain("they also decide what cannot be undone");
  await press("delegate");
  expect(settings(desk).find((s) => s.key === "group:" + DM)).toMatchObject({ grave: true, people: [{ id: KIT }] });
});

test("nothing is offered at night, for what the host stopped, for a final step, or when Lark does not say whose chat it is", async () => {
  await set({ chat: G }, KIT);
  expect((await put({ chat: DM }, { blocked: true })).widen).toBeUndefined();
  expect((await put({ chat: DM }, { final: "the old page is gone" }, TEXT + "!")).widen).toBeUndefined();
  lark = false;
  expect((await put({ chat: DM }, {}, TEXT + " now")).widen).toBeUndefined();
  lark = true;
  setSystemTime(new Date(2026, 11, 24, 23, 30));
  expect(await put({ chat: DM }, {}, TEXT + " tonight")).toMatchObject({ pooled: true });
  setSystemTime(new Date(2026, 11, 25, 10));
  expect((await put({ chat: DM }, {}, TEXT + " today")).widen).toBeDefined();
});

test("a wake from their direct chat says whether their word counts there, once, and again when that changes", async () => {
  const home = desk.db.filename.replace(/\/oncall\/desk\.sqlite$/, ""), env = { SHIKIGAMI_HOME: home, HOME: home };
  const line = (who: string, chat: string, said: string[] = [], l: "zh" | "en" = "en") => decidesHere(env, who, chat, said, l);
  expect(line(KIT, DM).lines).toEqual([]);
  await set({ chat: G }, KIT);
  const first = line(KIT, DM);
  expect(first.lines).toHaveLength(1);
  expect(first.lines[0]).toContain("Kit decides for the user in Layout team, except high-risk matters. That does not count in this direct chat");
  expect(first.lines[0]).toContain("oncall ask --chat " + DM);
  expect(line(KIT, DM, [], "zh").lines[0]).toContain("这个私聊里不算");
  expect(line(KIT, DM, first.tells).lines).toEqual([]);
  expect(line(UMA, dm(UMA)).lines).toEqual([]);
  await press("grave");
  expect(line(KIT, DM, first.tells).lines[0]).toContain("high-risk matters included");
  const a = await put({ chat: DM });
  decide(desk, a.id, "yes", "tab", undefined, Date.now(), "wide");
  expect(line(KIT, DM, first.tells).lines[0]).toContain("in this direct chat too");
  // With a setting for everything they decide here anyway, and the wake says how to go by a yes that nobody asked for.
  await set({ all: true }, UMA);
  await set({ chat: G }, UMA);
  expect(line(UMA, dm(UMA)).lines[0]).toContain("Uma decides for the user here, except high-risk matters");
});

const OPTIONS = (question: string) => ({ background: question + " came up today", options: ["the new one", "the old one"], best: 0, otherwise: "it waits" });
const choose = (question: string, place: Parameters<typeof askThem>[3] = {}) => put(place, { choice: OPTIONS(question) }, question);
const dmKit = (content: string, more: Partial<Msg> = {}) => write(KIT, content, { chat_id: dm(KIT), ...more });
const ours = () => chat.filter((m) => m.sender.id === ME).map((m) => m.content);

test("questions with options: the first goes at once, the next ones together, and each session gets its own part", async () => {
  await set({ all: true }, KIT);
  const a = await choose("Which header?");
  expect(ours()).toHaveLength(1);
  expect(ours()[0]).toStartWith("Which header?\nWhich header? came up today\nA. the new one (advised)\nB. the old one\nWithout an answer: it waits\n\nJust reply “A”");
  later(5 * 60_000);
  const b = await choose("Which footer?"), c = await choose("Which logo?");
  await look();
  expect(ours()).toHaveLength(1);
  dmKit("B, the new one breaks on phones");
  await look();
  expect(stored(a.id)).toMatchObject({ state: "words", words: "B. the old one\nthe new one breaks on phones", picked: 1 });
  expect(woken.at(-1)!.text).toContain("Kit chose B. Do that");
  expect(ours().at(-1)).toBe("Noted: B. the old one");
  later(25 * 60_000);
  await look();
  await look();
  expect(ours()).toHaveLength(3);
  expect(ours()[2]).toMatch(/^2 things for you to decide:\n\n1\. Which footer\?[\s\S]*\n\n2\. Which logo\?/);
  expect(posted(b)).toBe(posted(c));
  dmKit("1A 2B");
  await look();
  expect([stored(b.id).picked, stored(c.id).picked]).toEqual([0, 1]);
  expect(ours().at(-1)).toBe("Noted: 1 A. the new one; 2 B. the old one");
  await look();
  expect(ours()).toHaveLength(4);
});

test("several at once: a reaction is about all, an unclear answer is asked about once, and one part at a time is fine", async () => {
  await set({ all: true }, KIT);
  setSystemTime(new Date(2026, 11, 24, 23, 30)); // at night they gather
  const a = await choose("Which header?"), b = await choose("Which footer?");
  setSystemTime(new Date(2026, 11, 25, 8, 1));
  await look();
  expect(ours()).toHaveLength(1);
  dmKit("Let me check and get back to you");
  await look();
  expect(ours()).toHaveLength(1);
  dmKit("the green one looks better");
  await look();
  dmKit("really the green one");
  await look();
  await look();
  expect(ours().slice(1)).toEqual(["Which one do you mean? Something like “1A 2B” is enough"]);
  expect([stored(a.id).state, stored(b.id).state]).toEqual(["open", "open"]);
  dmKit("2B");
  await look();
  expect([stored(a.id).state, stored(b.id).picked]).toEqual(["open", 1]);
  react(posted(a), "THUMBSUP", KIT);
  await look();
  expect(stored(a.id)).toMatchObject({ state: "yes", by: { id: KIT } });
  expect(answerNote(stored(a.id), "en")).toContain("agreed to what you advised: A. the new one.");
  expect(stored(b.id)).toMatchObject({ state: "words", picked: 1 }); // the thumb does not undo what they wrote
});

test("one reminder for the message, and a stop counts for all that is in it", async () => {
  await set({ all: true }, KIT);
  setSystemTime(new Date(2026, 11, 24, 7));
  const a = await choose("Which header?"), b = await choose("Which footer?");
  setSystemTime(new Date(2026, 11, 24, 8, 1));
  await look();
  later(4 * HOUR);
  await look();
  await look();
  expect(ours()).toHaveLength(2);
  dmKit("wait, not today");
  await look();
  expect([stored(a.id).words, stored(b.id).words]).toEqual(["wait, not today", "wait, not today"]);
});

test("a send that failed goes out again with the same questions and numbers", async () => {
  await set({ all: true }, KIT);
  setSystemTime(new Date(2026, 11, 24, 7));
  const a = await choose("Which header?"), b = await choose("Which footer?");
  setSystemTime(new Date(2026, 11, 24, 8, 1));
  const get = desk.api.get;
  desk.api.get = async (...x: string[]) => { if (x[1] === "+messages-send") { sends.push(x); throw Error("timeout"); } return get(...x); };
  await look();
  desk.api.get = get;
  const c = await choose("Which logo?");
  await look();
  await look();
  const key = (x: string[]) => x[x.indexOf("--idempotency-key") + 1];
  expect(posted(a)).toBe(posted(b));
  expect(sends.filter((x) => JSON.stringify(x).includes("Which header?")).map(key)).toEqual([key(sends[0]!), key(sends[0]!)]);
  expect(stored(c.id).to!.posts[0]!.n).toBeUndefined();
});

test("a session cannot ask a colleague without all four parts; the user gets the options as well", async () => {
  await set({ all: true }, KIT);
  const own = (await askThem(desk, S, "Shall I delete the old rows?", {}, { final: "gone for good", choice: OPTIONS("Shall I delete the old rows?") }));
  expect(own.why).toBe("grave");
  expect(own.ask.text).toContain("B. the old one");
  expect(ours()).toEqual([]);
  // The command, with a service that seems to run.
  const old = process.env.SHIKIGAMI_HOME, dir = tempDir("delegate-home-");
  process.env.SHIKIGAMI_HOME = dir;
  const here = new Desk(desk.api, join(dir, "oncall"));
  for (const r of desk.db.query("select k,v from local where k not like 'ask:%'").all() as { k: string; v: string }[]) here.set(r.k, JSON.parse(r.v));
  here.db.close();
  const lock = new Database(join(dir, "oncall", "service.sqlite"));
  lock.exec("begin exclusive");
  const run = (...args: string[]) => oncall(["ask", "--project", "atlas", ...args], undefined, () => S);
  try {
    await expect(run("Which header?")).rejects.toThrow("A colleague decides this");
    await expect(run("--option", "x", "--option", "y", "--recommend", "C", "Which header?")).rejects.toThrow("Missing or not usable: --background, --recommend, --otherwise");
    await expect(run("--no-hurry", "--background", "x", "Which header?")).rejects.toThrow("ask --checked <");
    // What cannot be undone is not sent before the session has looked for a way that can.
    await expect(run("--final", "the rows are gone", "Delete the old rows")).rejects.toThrow("first look for a way that can be undone");
    await expect(run("--final", "the rows are gone", "--no-other-way", " ", "Delete the old rows")).rejects.toThrow("Not asked yet");
    await expect(run("--no-other-way", "no room for a copy", "Delete the old rows")).rejects.toThrow("ask --checked <");
    await run("--final", "the rows are gone", "--no-other-way", "no room for a copy", "Delete the old rows");
  } finally { lock.exec("rollback"); lock.close(); if (old === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = old; }
});
