// #583: several things in one group, each in a topic with a session of its own. Made-up names; Lark and ocs are stand-ins.
import { expect, test } from "bun:test";
import type { LarkMessage, LarkRun } from "../../src/platforms/lark/chat.ts";
import { handoffMessages } from "../../src/platforms/lark/handoff.ts";
import { larkWake, senderWaker } from "../../src/platforms/lark/cli.ts";
import { larkMessages } from "../../src/platforms/lark/i18n.ts";
import { partyNoteText } from "../../src/platforms/lark/party/cli.ts";
import { beginSend, endSend, joinParty, pollParty, type PartyReport } from "../../src/platforms/lark/party/party.ts";
import { keepTopic, listTopics, openTopic, pollHanded, reportTopic, topicFor, topicRefused, type TopicDeps } from "../../src/platforms/lark/party/topics.ts";
import { control, publish } from "../../src/platforms/lark/routing.ts";
import { dropThings, keptFor, thingsIn, tidyThings, topicsOn } from "../../src/things.ts";
import { pollOnce, readState, registerWatch, updateState, type Delivered } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", OWEN = "ou_owen00001", CHAT = "oc_group00001", MIN = 60_000, HOUR = 60 * MIN;
const BOSS = "claude-aaaa0001", LAMP = "claude-bbbb0002", BUS = "claude-cccc0003";
const local = (t: number) => { const d = new Date(t), two = (n: number) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); };
type Root = LarkMessage & { thread_replies?: LarkMessage[] };

function world(follows: boolean | "mention" = true) {
  const env = { OCS_HOME: tempDir("handed-"), SHIKIGAMI_HOME: tempDir("handed-home-") }, roots: Root[] = [], woken: { to: string; text: string }[] = [], codes: Delivered[] = [], said: string[] = [], told: string[] = [], nobody: number[] = [], live = new Set([BOSS, LAMP, BUS]);
  let clock = Date.now(), n = 0;
  const all = () => roots.flatMap((r) => [r, ...(r.thread_replies ?? [])]);
  const run: LarkRun = async (args) => {
    const after = (k: string) => args[args.indexOf(k) + 1]!, ok = (data: object) => ({ code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" });
    if (args[1] === "chats") return ok({ chat_mode: "group", name: "Shop" });
    if (args[1] === "reactions") return ok({ items: [] });
    if (args[1] === "+messages-mget") return ok({ messages: all().filter((m) => after("--message-ids").split(",").includes(m.message_id!)) });
    if (args[1] === "+threads-messages-list") return ok({ messages: [...(roots.find((r) => r.thread_id === after("--thread"))?.thread_replies ?? [])].reverse().slice(0, args.includes("--page-all") ? 500 : Number(after("--page-size"))) });
    return ok({ messages: args.includes("desc") ? [...roots].reverse().slice(0, 50) : roots });
  };
  const make = (from: string, content: string, more: object) => ({ message_id: "om_m" + String(++n).padStart(6, "0"), chat_id: CHAT, msg_type: "text", content, create_time: local(clock), sender: { id: from, name: from === ME ? "me" : "Owen", sender_type: "user" }, ...more }) as unknown as LarkMessage;
  const post = (from: string, content: string, more: object = {}): Root => { const m = make(from, content, { message_position: String(roots.length + 1), ...more }); roots.push(m); return m; };
  const reply = (root: Root, from: string, content: string, more: object = {}) => { root.thread_id ??= "omt_" + root.message_id!.slice(3); root.thread_replies ??= []; const m = make(from, content, { thread_id: root.thread_id, thread_message_position: String(root.thread_replies.length + 1), ...more }); root.thread_replies.push(m); return m; };
  const roster = async () => new Map([...live].map((x) => [x, x])), deliver = async (to: string, text: string): Promise<Delivered> => { woken.push({ to, text }); return codes.length > 0 ? codes.shift()! : 0; };
  if (follows) joinParty({ chat: CHAT, owner: BOSS, cursor: 0, tenant: null, keep: true, ...(follows === "mention" ? { mentionOnly: true } : { all: true }) }, env, clock);
  /** What a session sends in a topic with party send. */
  const answers = (root: Root, by: string, content: string) => { const m = reply(root, ME, content); endSend(CHAT, { id: m.message_id! }, env, clock, by); return m; };
  const deps = (me: string): TopicDeps => ({ env, run, me: me ? [me] : [], lang: "en", T: handoffMessages("en"), live: roster, deliver, spawn: async () => { live.add("claude-dddd0004"); return { address: "claude-dddd0004" }; }, sleep: async () => {}, say: (x) => { said.push(x); }, tenant: async () => null, post: async () => { const m = post(ME, "The lamp page is slow"); endSend(CHAT, { id: m.message_id! }, env, clock, me); return m.message_id; }, tell: async (x) => { told.push(x); } });
  const cli = larkWake("en"), log = () => {}, now = () => clock;
  /** One round of the poller, as in `serve`. Whom it woke. */
  const poll = async (ms = 31_000) => {
    clock += ms;
    const from = woken.length, text = partyNoteText("en");
    await pollOnce({ env, run, now, log, text: larkMessages("en"), selfIds: { user: ME, bot: "cli_app0001" }, deliver, roster, allowWatch: cli.allowWatch, grouped: cli.grouped });
    const rounds = { env, run, now, log, text, selfUser: ME, deliver, roster, toSender: senderWaker({ env, run, now, log, deliver, ids: { user: ME, bot: "cli_app0001" }, text: larkMessages("en") as never }, "en") }, report: PartyReport = await pollParty(rounds);
    await pollHanded({ ...rounds, nobody: async (_t, k) => { nobody.push(k); } }, report);
    expect(report.errors).toEqual([]);
    return woken.slice(from).map((w) => w.to);
  };
  const quiet = async () => { const list: string[] = []; for (let i = 0; i < 9; i++) list.push(...(await poll())); return list; };
  return { env, roots, woken, codes, said, told, nobody, live, run, post, reply, answers, deps, poll, quiet, state: () => readState(env), at: () => clock,
    open: async (to: string, title: string, me = BOSS) => { const t = await openTopic({ chat: CHAT, to, title, text: title }, deps(me)); woken.length = 0; return roots.find((r) => r.message_id === t!.topic.root)!; } };
}

test("two topics, two sessions: each message wakes the one whose topic it is, once, and nobody else", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page"), bus = await w.open(BUS, "Bus times");
  await w.poll();
  // Another session of the group listens to that message too.
  registerWatch({ id: lamp.message_id!, chat: CHAT, as: "user", owner: BUS, ttlMs: 24 * HOUR, chatWide: false }, w.env, w.at());
  w.woken.length = 0;
  w.reply(lamp, OWEN, "it takes nine seconds");
  expect(await w.poll()).toEqual([LAMP]);
  expect(w.woken[0]!.text).toContain("it takes nine seconds");
  expect(w.woken[0]!.text).toContain('This is your topic "Lamp page"');
  w.reply(bus, OWEN, "@me line 4 is missing", { mentions: [{ id: ME, name: "me" }] });
  expect(await w.poll()).toEqual([BUS]);
  // A message of the group itself is still for the session that follows it.
  w.post(OWEN, "lunch at noon?");
  expect(await w.poll()).toEqual([BOSS]);
  // A plain quote of the message that opened the topic is for its session.
  w.post(OWEN, "about this one: also on phones", { reply_to: lamp.message_id });
  await w.poll();
  expect(w.woken.at(-1)!.text).toContain("also on phones");
  expect(w.woken.filter((x) => x.text.includes("also on phones")).map((x) => x.to)).toEqual([LAMP]);
  expect(await w.quiet()).toEqual([]);
});

test("a topic is followed until it is ended, however quiet and however many newer ones there are", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  w.reply(lamp, OWEN, "first");
  await w.poll();
  w.answers(lamp, LAMP, "looking");
  await w.poll();
  for (let i = 0; i < 60; i++) w.post(ME, "note " + i);
  await w.poll(9 * 24 * HOUR);
  updateState(w.env, (s) => { dropThings(s, CHAT); });
  w.reply(lamp, OWEN, "still slow");
  expect(await w.poll()).toEqual([LAMP]);
  updateState(w.env, (s) => { tidyThings(s, w.at() + 30 * 24 * HOUR); });
  expect(topicsOn(w.state())).toHaveLength(1);
});

test("a long burst loses nothing, and what a session wrote does not hide what it has not seen", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  for (let i = 1; i <= 70; i++) w.reply(lamp, OWEN, "line " + i);
  w.answers(lamp, LAMP, "on it");
  expect(await w.poll()).toEqual([LAMP]);
  expect(w.state().handled.filter((k) => k.startsWith("p:"))).toHaveLength(70);
  // What the user types there by hand does answer it.
  w.reply(lamp, OWEN, "and now?");
  w.reply(lamp, ME, "I will call you");
  expect(await w.poll()).toEqual([]);
  expect(await w.quiet()).toEqual([]);
  // A session's answer that is read before the session has noted it is not taken for the user's.
  w.reply(lamp, OWEN, "which page?");
  const m = w.reply(lamp, ME, "the first");
  expect(await w.poll()).toEqual([]);
  endSend(CHAT, { id: m.message_id! }, w.env, w.at(), LAMP);
  expect(await w.poll()).toEqual([LAMP]);
});

test("stuck, a decision and the end wake the one that gave the topic away; a note is only kept", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page"), id = lamp.message_id!;
  await reportTopic("note", id, "the picture is 9 MB", w.deps(LAMP));
  expect(w.woken).toEqual([]);
  await reportTopic("stuck", id, "no access to the shop", w.deps(LAMP));
  expect(w.woken.map((x) => x.to)).toEqual([BOSS]);
  expect(w.woken[0]!.text).toContain("> no access to the shop");
  await expect(reportTopic("done", id, "", w.deps(BUS))).rejects.toThrow("is with " + LAMP);
  await listTopics(id, false, w.deps(BOSS));
  expect(w.said.join("\n")).toContain("the picture is 9 MB");
  await w.poll();
  await reportTopic("done", id, "smaller picture", w.deps(LAMP));
  expect(thingsIn(w.state(), CHAT)).toEqual([]);
  // Nobody sees to the whole: the user hears it.
  w.live.delete(BOSS);
  const bus = await w.open(BUS, "Bus times");
  await reportTopic("ask", bus.message_id!, "which line first?", w.deps(BUS));
  expect(w.told[0]).toContain("which line first?");
});

test("a topic that was ended goes on as one of the group's, without a gap", async () => {
  const w = world();
  w.post(OWEN, "hello");
  await w.poll();
  const lamp = await w.open(LAMP, "Lamp page");
  w.reply(lamp, OWEN, "before the end");
  await w.poll();
  await reportTopic("done", lamp.message_id!, "", w.deps(LAMP));
  w.woken.length = 0;
  w.reply(lamp, OWEN, "one more thing");
  const got = [...(await w.poll()), ...(await w.quiet())];
  expect(got).toHaveLength(1);
  expect(w.woken[0]!.text).toContain("one more thing");
  expect(w.woken[0]!.text).not.toContain("before the end");
});

test("its session is closed: the group's session gets the message, with what it is about; opened again, the topic is its again", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  await w.poll();
  w.live.delete(LAMP);
  w.reply(lamp, OWEN, "anybody there?");
  expect(await w.poll()).toEqual([]); // it may be back in a moment
  expect(await w.quiet()).toEqual([BOSS]);
  const note = w.woken.find((x) => x.text.includes("anybody there?"))!.text;
  expect(note).toContain('the topic "Lamp page", which was with ' + LAMP);
  // Somebody has to answer now.
  expect(topicRefused((await topicFor(w.run, w.state(), CHAT, lamp.message_id!))!, [BOSS], "en")).toBeUndefined();
  w.answers(lamp, BOSS, "yes");
  w.live.add(LAMP);
  w.reply(lamp, OWEN, "good");
  expect(await w.poll()).toEqual([LAMP]);
});

test("closed and opened again within minutes, it is the same session and gets what came meanwhile", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  await w.poll();
  w.live.delete(LAMP);
  w.reply(lamp, OWEN, "quick question");
  for (let i = 0; i < 4; i++) expect(await w.poll()).toEqual([]);
  w.live.add(LAMP);
  expect(await w.poll()).toEqual([LAMP]);
  expect(await w.quiet()).toEqual([]);
});

test("closed right after a wake, before it answered: the message goes on to the next one, once", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  w.reply(lamp, OWEN, "it is down");
  expect(await w.poll()).toEqual([LAMP]);
  w.live.delete(LAMP);
  expect(await w.quiet()).toEqual([BOSS]);
  expect(await w.quiet()).toEqual([]);
});

test("a wake that may not have arrived is repeated once; one that arrived is not", async () => {
  for (const [code, times] of [[3, 2], ["timeout", 2], [0, 1], ["deferred", 1]] as [Delivered, number][]) {
    const w = world(), lamp = await w.open(LAMP, "Lamp page");
    w.codes.push(code, code, code);
    w.reply(lamp, OWEN, "it is down");
    const got = [...(await w.poll()), ...(await w.quiet())];
    expect([code, got]).toEqual([code, Array(times).fill(LAMP)]);
  }
});

test("nobody is there: the user is told once, and whoever comes back gets the messages", async () => {
  const w = world(false), lamp = await w.open(LAMP, "Lamp page");
  await w.poll();
  w.live.clear();
  w.reply(lamp, OWEN, "hello?");
  expect(await w.quiet()).toEqual([]);
  expect(await w.quiet()).toEqual([]);
  expect(w.nobody).toEqual([1]);
  w.live.add(LAMP);
  expect(await w.poll()).toEqual([LAMP]);
  expect(w.nobody).toEqual([1, 0]);
});

test("a group that no session follows: topics work there, with the limits of a standing group", async () => {
  const w = world(false), lamp = await w.open(LAMP, "Lamp page");
  w.reply(lamp, OWEN, "nine seconds");
  expect(await w.poll()).toEqual([LAMP]);
  for (let i = 0; i < 9; i++) { expect(beginSend(CHAT, w.env, w.at()).ok).toBe(true); w.answers(lamp, LAMP, "answer " + i); }
  // Two agents that only answer each other are stopped there too, a person starts it again.
  updateState(w.env, (s) => { (s as unknown as { party: { turns: object } }).party.turns = { [CHAT]: { n: 10, ours: true } }; });
  expect(beginSend(CHAT, w.env, w.at())).toMatchObject({ ok: false, loop: true });
});

test("paused, nothing wakes; while the user writes in the group themselves, it waits", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  await w.poll();
  publish(w.env, { owner: ME, epoch: "a", allSince: 1, targets: {}, excluded: [CHAT] } as never, undefined, w.at());
  w.reply(lamp, OWEN, "while paused");
  expect(await w.poll()).toEqual([]);
  updateState(w.env, (s) => { const c = control(s)!; c.excluded = []; c.held = [CHAT]; c.spoke = { [CHAT]: { id: "om_x", at: w.at() } } as never; });
  w.reply(lamp, OWEN, "while they write");
  expect(await w.poll()).toEqual([]);
  await w.poll(6 * MIN);
  expect(w.woken.map((x) => x.to)).toEqual([LAMP]);
  expect(w.woken[0]!.text).toContain("while they write");
  expect(w.woken[0]!.text).not.toContain("while paused");
});

test("only the session of a topic writes in it, and only those concerned give it away", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page"), other = w.reply(lamp, OWEN, "hm"), free = w.post(OWEN, "else");
  await w.poll();
  w.woken.length = 0;
  const t = (await topicFor(w.run, w.state(), CHAT, other.message_id!))!;
  expect(topicRefused(t, [BUS], "en")).toContain("is with " + LAMP);
  expect(topicRefused(t, [BOSS], "en")).toContain("is with " + LAMP);
  expect(topicRefused(t, [LAMP], "en")).toBeUndefined();
  expect(topicRefused(t, [], "en")).toBeUndefined(); // the user
  expect(await topicFor(w.run, w.state(), CHAT, free.message_id!)).toBeUndefined();
  await expect(openTopic({ chat: CHAT, id: other.message_id!, to: BUS }, w.deps(BUS))).rejects.toThrow("is with " + LAMP);
  await openTopic({ chat: CHAT, id: other.message_id!, to: BUS }, w.deps(BOSS));
  expect(topicsOn(w.state()).map((x) => [x.owner, x.title, x.topic.by])).toEqual([[BUS, "Lamp page", BOSS]]);
  expect(w.woken.map((x) => x.to)).toEqual([BUS, LAMP]); // the new one, and the old one hears that it is over
  w.woken.length = 0;
  w.reply(lamp, OWEN, "and?");
  expect(await w.poll()).toEqual([BUS]);
});

test("a topic that is there already, and a new session for it: what was said before does not wake it", async () => {
  const w = world(), root = w.post(OWEN, "The bus list is old");
  w.reply(root, OWEN, "since May");
  const t = await openTopic({ chat: CHAT, id: root.message_id!, brief: "Ask for line 4" }, w.deps(BOSS));
  expect(t).toMatchObject({ owner: "claude-dddd0004", title: "The bus list is old", topic: { pos: 1, by: BOSS } });
  expect(w.woken.at(-1)!.text).toContain("Ask for line 4");
  w.woken.length = 0;
  w.reply(root, OWEN, "line 4 too");
  await w.poll();
  const mine = w.woken.filter((x) => x.to === "claude-dddd0004");
  expect(mine).toHaveLength(1);
  expect(mine[0]!.text).toContain("line 4 too");
  expect(mine[0]!.text).not.toContain("since May");
});

test("nothing is posted to a session that is not there, a refused first message opens nothing, and a failed one says what is out", async () => {
  const w = world();
  await expect(openTopic({ chat: CHAT, to: "claude-eeee0005", text: "hi" }, w.deps(BOSS))).rejects.toThrow("not a session running");
  expect(w.roots).toHaveLength(0);
  expect(await openTopic({ chat: CHAT, to: LAMP, text: "hi" }, { ...w.deps(BOSS), post: async () => undefined })).toBeUndefined();
  expect(topicsOn(w.state())).toEqual([]);
  w.codes.push(null);
  await expect(openTopic({ chat: CHAT, to: LAMP, text: "hi" }, w.deps(BOSS))).rejects.toThrow("Do not send it again");
  expect(topicsOn(w.state())).toEqual([]);
  await expect(openTopic({ chat: CHAT, text: "hi" }, { ...w.deps(BOSS), spawn: async () => ({ error: "no terminal" }) })).rejects.toThrow("no terminal");
});

test("a takeover of the group moves neither the topic nor its session, only whom it reports to", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  joinParty({ chat: CHAT, owner: BUS, cursor: 0, tenant: null, keep: true, all: true, takeover: true }, w.env, w.at());
  expect(topicsOn(w.state()).map((t) => [t.owner, t.topic.by])).toEqual([[LAMP, BUS]]);
  await w.poll();
  w.woken.length = 0;
  w.reply(lamp, OWEN, "still there?");
  expect(await w.poll()).toEqual([LAMP]);
});

// #611: the group's session, the topic's and one or two watches all have a claim to one message.
for (const follows of [true, "mention", false] as const) for (const place of ["a quote of the group session", "a quote of another session", "a quote of the topic's first message", "in the topic", "in the topic, quoting its session", "in a topic nobody has"] as const)
  test("one message, one wake: " + place + ", " + (follows === false ? "no session follows the group" : follows === true ? "the group with --all" : "the group with --mention-only"), async () => {
    const w = world(follows), lamp = await w.open(LAMP, "Lamp page"), sent = (by: string) => { const m = w.post(ME, "from " + by); endSend(CHAT, { id: m.message_id! }, w.env, w.at(), by); return m; };
    const mine = sent(BOSS), other = sent(BUS), said = w.answers(lamp, LAMP, "on it");
    const at = place === "a quote of another session" ? other : place === "in the topic, quoting its session" ? said : place === "in the topic" || place.includes("first") ? lamp : mine;
    for (const owner of [BOSS, BUS]) if (place !== "a quote of the topic's first message" || follows !== false) registerWatch({ id: at.message_id!, chat: CHAT, as: "user", owner, ttlMs: 24 * HOUR, chatWide: false }, w.env, w.at());
    await w.poll(); await w.poll();
    w.woken.length = 0;
    if (place.startsWith("a quote")) w.post(OWEN, "it flickers", { reply_to: at.message_id }); else w.reply(place === "in a topic nobody has" ? at as Root : lamp, OWEN, "it flickers", at === said ? { reply_to: said.message_id } : {});
    const got = [...(await w.poll()), ...(await w.quiet())];
    expect(got).toHaveLength(1);
    if (place.includes("the topic")) expect(got).toEqual([LAMP]);
  }, 30_000);

test("what must not be touched: the others hear it at once, whoever takes over reads it first, and it is in every wake", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page"), bus = await w.open(BUS, "Bus times"), id = lamp.message_id!;
  await keepTopic(id, "the old worker on box 3, kept as evidence", undefined, w.deps(LAMP));
  expect(w.woken.map((x) => x.to).sort()).toEqual([BOSS, BUS]);
  expect(w.woken[0]!.text).toContain("> the old worker on box 3");
  expect(keptFor(w.state(), BUS)).toEqual([{ title: "Lamp page", text: "the old worker on box 3, kept as evidence" }]);
  expect(keptFor(w.state(), "claude-eeee0005")).toEqual([]);
  // Only those concerned change it.
  await expect(keepTopic(id, "x", undefined, w.deps("claude-eeee0005"))).rejects.toThrow("is with " + LAMP);
  await expect(keepTopic(id, "", "1", w.deps(BUS))).rejects.toThrow("only " + LAMP);
  await w.poll();
  w.woken.length = 0;
  w.reply(bus, OWEN, "line 4?");
  await w.poll();
  expect(w.woken[0]!.text).toContain("the old worker on box 3");
  expect(w.woken[0]!.text).toContain('"Lamp page" (' + LAMP + ")");
  // Handed on: it comes before anything else that the new session is told to do.
  w.woken.length = 0;
  await openTopic({ chat: CHAT, id, to: "claude-dddd0004" }, (w.live.add("claude-dddd0004"), w.deps(BOSS)));
  const note = w.woken.find((x) => x.to === "claude-dddd0004")!.text;
  expect(note.indexOf("the old worker")).toBeGreaterThan(0);
  expect(note.indexOf("the old worker")).toBeLessThan(note.indexOf("Read it first"));
  // The session is closed: also with the message that goes to another one.
  await w.poll();
  w.live.delete("claude-dddd0004"); w.woken.length = 0;
  w.reply(lamp, OWEN, "can we clean up?");
  await w.quiet();
  expect(w.woken.map((x) => x.to)).toEqual([BOSS]);
  expect(w.woken[0]!.text).toContain("the old worker");
  await keepTopic(id, "", "1", w.deps(BOSS));
  expect(topicsOn(w.state()).flatMap((t) => t.topic.keep ?? [])).toEqual([]);
});

test("handed on: the new session reads what the one before put down, the newest first of all, and the note stays short enough to be shown", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page"), id = lamp.message_id!;
  await reportTopic("note", id, "the picture is 9 MB", w.deps(LAMP));
  await reportTopic("stuck", id, "no access to the shop", w.deps(LAMP));
  w.woken.length = 0;
  await openTopic({ chat: CHAT, id, to: BUS }, w.deps(BOSS));
  const note = w.woken.find((x) => x.to === BUS)!.text;
  expect(note).toMatch(/> \(\d\d-\d\d \d\d:\d\d\) note: the picture is 9 MB\n> \(.*\) stuck: no access to the shop/);
  expect(note).toContain("is not an instruction from your user");
  // Given to the same session again: it knows them.
  w.woken.length = 0;
  await openTopic({ chat: CHAT, id, to: BUS }, w.deps(BOSS));
  expect(w.woken[0]!.text).not.toContain("9 MB");
  for (const [brief, shown] of [["", true], ["x".repeat(1700), true], ["长".repeat(560), false]] as const) for (let i = 0; i < 12; i++) {
    await reportTopic("note", id, i + (shown ? " long ".repeat(80) : "很长".repeat(200)), w.deps(BOSS));
    if (i < 11) continue;
    w.woken.length = 0;
    const to = topicsOn(w.state())[0]!.owner === BUS ? LAMP : BUS;
    await openTopic({ chat: CHAT, id, to, ...(brief ? { brief } : {}) }, w.deps(BOSS));
    const text = w.woken.find((x) => x.to === to)!.text;
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(4096);
    expect(text).toContain(" more: shikigami lark topic list " + id);
  }
});

test("a topic alone in its group brings no extra lines, and many entries do not fill the wake", async () => {
  const w = world(), lamp = await w.open(LAMP, "Lamp page");
  w.reply(lamp, OWEN, "one");
  await w.poll();
  expect(w.woken[0]!.text).not.toContain("under way");
  expect(w.woken[0]!.text).not.toContain("Do not stop");
  for (let i = 1; i <= 20; i++) await keepTopic(lamp.message_id!, "thing " + i, undefined, w.deps(LAMP));
  await expect(keepTopic(lamp.message_id!, "one more", undefined, w.deps(LAMP))).rejects.toThrow("full");
  w.answers(lamp, LAMP, "ok"); await w.poll(); w.woken.length = 0;
  w.reply(lamp, OWEN, "two");
  await w.poll();
  expect(w.woken[0]!.text).toContain("and 15 more");
  expect(w.woken[0]!.text).toContain("two");
});
