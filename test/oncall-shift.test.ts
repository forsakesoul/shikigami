// On-call goes from one Mac to another: late is fine, twice is not (shift.ts). The two share an account and nothing else.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import type { Plan, Scope, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const two = (n: number) => String(n).padStart(2, "0");
const minute = (at: number) => { const d = new Date(at); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); };
type Said = { chat: string; id: string; who: string; text: string; at: number };
let clock: number, said: Said[], sent: string[], gone: Set<string>, study: Mac, laptop: Mac;
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const write = (who: string, text: string, chat = "oc_lin") => said.unshift({ chat, id: "om_" + (said.length + 1), who, text, at: clock });

type Answer = { ok?: any; error?: string; message?: string };
type Mac = { name: string; desk: Desk; app: AppSession; prompts: string[]; hold?: Promise<void>; step: (step: string, shift: string, more?: object) => Promise<Answer>; duty: () => any; rounds: (n?: number) => Promise<void>; target: (chat: string, name: string, scope?: Exclude<Scope, "all">) => Target };
function mac(name: string): Mac {
  // Everybody has another ID in every app of the user.
  const own = (who: string) => "ou_" + name + "_" + who, api = new OncallApi(own("me"));
  api.identity = () => own("me");
  api.read = async (t) => {
    if (gone.has(name + t.chat)) throw Error("No such chat");
    return { messages: said.filter((m) => m.chat === t.chat && Math.floor(m.at / MIN) >= Math.floor(t.since / MIN)).map((m) => ({ chat_id: m.chat, message_id: m.id, content: m.text, msg_type: "text", create_time: minute(m.at), sender: { id: own(m.who), sender_type: "user" } }) as unknown as LarkMessage), has_more: false };
  };
  api.membership = async () => {};
  api.discover = async (since, until) => [...new Map(said.filter((m) => m.at >= since && m.at <= until && m.who !== "me").map((m) => [m.chat, { chat: m.chat, scope: "person" as const, name: m.who, peer: own(m.who), since }])).values()];
  api.send = async (t, _m, body, _id, guard, mark) => { await guard(); mark(); await self.hold; sent.push(name + ": " + body); write("me", body, t.chat); return null as never; };
  api.get = async () => ({});
  const desk = new Desk(api, tempDir("oncall-shift-")), runs = new Map<string, string>(), prompts: string[] = [];
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    const id = a[0] === "result" || a[0] === "status" ? a[1]! : a[a.indexOf("--run-id") + 1]!;
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); runs.set(id, name + " answers " + prompts.length); return { id }; }
    return { id, host: "codex", session: "s", state: "ended", code: 0, residual: false, cancel: 0, reply: JSON.stringify({ reply: runs.get(id) }) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: own("me"), epoch: name, allSince: 0, targets: {}, excluded: [] } satisfies Plan);
  desk.set("self", "oc_self"); desk.set("locale", "en");
  const beat = () => { desk.set("heartbeat", Date.now()); desk.set("lastPoll", Date.now()); };
  const app = new AppSession(desk, { now: () => clock, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}) } as unknown as Deps);
  const duty = () => { beat(); return (app.state() as any).duty[0]; };
  const self: Mac = {
    name, desk, app, prompts, duty,
    step: (step, shift, more = {}) => app.handle((beat(), JSON.stringify({ id: 1, do: "shift", app: "lark", who: duty().who, step, shift, ...more }))) as Promise<Answer>,
    rounds: async (n = 4) => { for (let i = 0; i < n; i++) { await desk.tick(); pass(1_000); } },
    target: (chat, who, scope = "person") => ({ chat, scope, name: who, ...(scope === "person" ? { peer: own(who) } : {}), since: START - 60 * MIN }),
  };
  return self;
}
const cover = (m: Mac, ...targets: Target[]) => m.desk.set("plan", { ...m.desk.plan(), targets: Object.fromEntries(targets.map((t) => [t.chat, t])) });
const to = (m: Mac) => ({ to: { id: m.duty().mac, name: m.name } });
/** Both run their rounds, as they do all the time. */
const rounds = async (n = 4) => { for (let i = 0; i < n; i++) { await study.rounds(1); await laptop.rounds(1); } };

beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-shift-ocs-");
  clock = START; setSystemTime(clock);
  said = []; sent = []; gone = new Set();
  study = mac("study"); laptop = mac("laptop");
  cover(study, study.target("oc_lin", "lin"));
});
afterEach(() => { study.desk.db.close(); laptop.desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("what the first had not answered yet the second answers, once, and what is answered stays so", async () => {
  write("ann", "Morning", "oc_ann");
  cover(study, study.target("oc_lin", "lin"), study.target("oc_ann", "ann"));
  await study.rounds();
  expect(sent).toEqual(["study: study answers 1"]);
  write("lin", "Is the build out?");
  await study.rounds(1); // the draft is under way
  const given = await study.step("give", "s1", to(laptop));
  expect(given.ok.busy).toBe(false);
  expect(study.duty()).toMatchObject({ on: false, moving: { id: "s1", to: { name: "laptop" } } });
  expect(JSON.stringify(given.ok.cover)).not.toContain("ou_"); // IDs of people mean nothing on the other Mac
  expect((await laptop.step("take", "s1", { cover: given.ok.cover })).ok).toEqual({ missing: [] });
  expect(laptop.duty()).toMatchObject({ on: true, took: ["s1"] });
  expect(laptop.desk.plan().targets.oc_lin).toMatchObject({ peer: "ou_laptop_lin" });
  await rounds();
  expect(sent).toEqual(["study: study answers 1", "laptop: laptop answers 1"]);
  // The answer of the first was not the user speaking: there is no rest there.
  write("ann", "And the other one?", "oc_ann");
  await rounds();
  expect(sent.at(-1)).toBe("laptop: laptop answers 2");
  expect(sent).toHaveLength(3);
});

test("a chat that waits for the AI allowance has no answer yet: the other Mac gives it, once", async () => {
  const agent = study.desk.agent;
  study.desk.agent = (...a: string[]) => (a[0] === "result" || a[0] === "status" ? { ...(agent(...a) as object), state: "failed", code: 1, reply: null, trouble: "quota" } : agent(...a));
  write("lin", "Is the build out?");
  pass(2 * MIN);
  await study.rounds();
  expect(study.desk.rooms()[0]).toMatchObject({ status: "review", why: "quota" });
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: given.cover });
  await study.step("done", "s1");
  await rounds();
  pass(10 * MIN); // when the first would have tried again
  await rounds();
  expect(sent).toEqual(["laptop: laptop answers 1"]);
});

test("a chat that has used up the messages of the hour is answered by the other Mac, once", async () => {
  for (let i = 0; i < 10; i++) study.desk.db.run("insert into events values(?,?,?,?)", [START - 55 * MIN, "oc_lin", "sending", ""]);
  write("lin", "Is the build out?");
  pass(2 * MIN);
  await study.rounds();
  expect(study.desk.rooms()[0]).toMatchObject({ status: "review", why: "limit" });
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: given.cover });
  await study.step("done", "s1");
  await rounds();
  pass(4 * MIN); // when the first would have gone on
  await rounds();
  expect(sent).toEqual(["laptop: laptop answers 1"]);
});

test("an answer on its way out is waited for, and not given again", async () => {
  let land = () => {};
  study.hold = new Promise((done) => { land = done; });
  write("lin", "Is the build out?");
  await study.rounds(1);
  const out = study.rounds(2);
  while (study.desk.rooms()[0]?.status !== "sending") await Bun.sleep(1);
  expect((await study.step("give", "s1", to(laptop))).ok.busy).toBe(true);
  expect((await study.step("give", "s1", to(laptop))).ok.busy).toBe(true);
  land();
  await out;
  const given = (await study.step("give", "s1", to(laptop))).ok;
  expect(given.busy).toBe(false);
  await laptop.step("take", "s1", { cover: given.cover });
  await rounds();
  expect(sent).toEqual(["study: study answers 1"]);
  write("lin", "Thanks, and the notes?");
  await rounds();
  expect(sent).toHaveLength(2);
});

test("one whose service died while it sent is waited for no longer than two minutes", async () => {
  study.desk.set("flying:x", clock);
  expect((await study.step("give", "s1", to(laptop))).ok.busy).toBe(true);
  pass(2 * MIN);
  expect((await study.step("give", "s1", to(laptop))).ok.busy).toBe(false);
});

test("cut off after the first stopped: both are quiet, and it can be finished or taken back, never both", async () => {
  write("lin", "Is the build out?");
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await rounds();
  expect(sent).toEqual([]);
  // Called off at the second, so the first may go on.
  expect((await laptop.step("void", "s1")).ok).toEqual({ took: false });
  expect((await study.step("back", "s1")).ok).toEqual({ back: true });
  // A step that was still under way arrives late.
  expect(await laptop.step("take", "s1", { cover: given.cover })).toMatchObject({ error: "failed", message: "void" });
  expect(await study.step("give", "s1", to(laptop))).toMatchObject({ error: "failed", message: "idle" });
  expect([study.duty().on, laptop.duty().on]).toEqual([true, false]);
  expect(study.duty().moving).toBeUndefined();
  await rounds();
  expect(sent).toEqual(["study: study answers 1"]);
});

test("the answer to the last step got lost: it turns out that the second has begun, and the first stays quiet", async () => {
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: given.cover });
  const epoch = laptop.desk.plan().epoch;
  // Again from the start, as the app of the other Mac may do it too.
  expect((await study.step("give", "s1", to(laptop))).ok).toMatchObject({ busy: false });
  expect((await laptop.step("take", "s1", { cover: given.cover })).ok).toEqual({ missing: [] });
  expect(laptop.desk.plan().epoch).toBe(epoch);
  expect((await laptop.step("void", "s1")).ok).toEqual({ took: true });
  expect([study.duty().on, laptop.duty().on]).toEqual([false, true]);
  // Told so, the first does not wait for anything any more.
  expect(study.duty().moving).toBeDefined();
  await study.step("done", "s1");
  expect(study.duty().moving).toBeUndefined();
  expect((await study.step("back", "s1")).ok).toEqual({ back: false });
  expect([study.duty().on, laptop.duty().on]).toEqual([false, true]);
});

test("a missing destination cannot stop the active Mac", async () => {
  expect(await study.step("give", "bad", { to: { id: "", name: "Unknown" } })).toMatchObject({ error: "failed" });
  expect(study.duty().on).toBe(true);
});

test("two changes at once, one each way, never leave both on duty because of it", async () => {
  cover(laptop, laptop.target("oc_ann", "ann"));
  const a = (await study.step("give", "s1", to(laptop))).ok, b = (await laptop.step("give", "s2", to(study))).ok;
  expect(await laptop.step("take", "s1", { cover: a.cover })).toMatchObject({ message: "busy" });
  expect(await study.step("take", "s2", { cover: b.cover })).toMatchObject({ message: "busy" });
  expect([study.duty().on, laptop.duty().on]).toEqual([false, false]);
});

test("there and back again at once", async () => {
  const a = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: a.cover });
  const b = (await laptop.step("give", "s2", to(study))).ok;
  expect((await study.step("take", "s2", { cover: b.cover })).ok).toEqual({ missing: [] });
  expect([study.duty().on, laptop.duty().on]).toEqual([true, false]);
  expect(study.desk.plan().targets.oc_lin).toMatchObject({ peer: "ou_study_lin" });
});

test("the user switched the first on again meanwhile: a late step does not stop it", async () => {
  await study.step("give", "s1", to(laptop));
  study.desk.coverAll(clock);
  expect(await study.step("give", "s1", to(laptop))).toMatchObject({ message: "idle" });
  await perform(study.desk, { do: "unall" }, undefined, clock);
  expect(study.duty().moving).toBeUndefined();
});

test("a Mac that only drafts, or cannot read the app, takes nothing over", async () => {
  const given = (await study.step("give", "s1", to(laptop))).ok;
  laptop.desk.setTrial(true);
  expect(laptop.duty().can).toBe(false);
  expect(await laptop.step("take", "s1", { cover: given.cover })).toMatchObject({ error: "failed" });
  laptop.desk.setTrial(false);
  (laptop.app as unknown as { fault: () => string }).fault = () => "stopped";
  expect(await laptop.step("take", "s1", { cover: given.cover })).toMatchObject({ error: "failed" });
  expect(laptop.desk.plan().targets).toEqual({});
});

test("another account of the user is none of this", async () => {
  expect(await laptop.app.handle(JSON.stringify({ id: 1, do: "shift", app: "lark", who: "0123456789abcdef", step: "alone" }))).toMatchObject({ error: "gone" });
});

test("a chat that is not there is named, what was switched off stays off, and groups of sessions wait", async () => {
  updateState(process.env, (x) => { (x as unknown as { party: object }).party = { members: [{ chat: "oc_g", owner: "claude-a", title: "Release" }] }; });
  cover(study, study.target("oc_lin", "lin"), study.target("oc_team", "Team", "group"));
  study.desk.shut(study.target("oc_ann", "ann"));
  gone.add("laptopoc_team");
  expect(study.duty().groups).toEqual(["Release"]);
  const given = (await study.step("give", "s1", to(laptop))).ok;
  expect(study.desk.plan().excluded).toContain("oc_g");
  expect((await laptop.step("take", "s1", { cover: given.cover })).ok).toEqual({ missing: ["Team"] });
  expect(Object.keys(laptop.desk.plan().targets)).toEqual(["oc_lin"]);
  expect(laptop.desk.isShut("oc_ann")).toBe(true);
  // Back on duty in any way, the session has its group again.
  study.desk.coverAll(clock);
  expect(study.desk.plan().excluded).toEqual(["oc_ann"]);
});

test("words of the user are heeded across the change: five quiet minutes", async () => {
  write("lin", "Is the build out?");
  write("me", "Let me see");
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: given.cover });
  write("lin", "Thanks for looking, and the notes?");
  await rounds();
  expect(sent).toEqual([]);
  pass(5 * MIN);
  await rounds();
  expect(sent).toEqual(["laptop: laptop answers 1"]);
});

test("what waited longer than ten minutes is not answered out of the blue", async () => {
  study.desk.coverAll(clock);
  const given = (await study.step("give", "s1", to(laptop))).ok;
  write("lin", "Is the build out?");
  pass(20 * MIN);
  write("ann", "Hello?", "oc_ann");
  await laptop.step("take", "s1", { cover: given.cover });
  await rounds();
  expect(sent).toEqual(["laptop: laptop answers 1"]);
  expect(said[0]!.chat).toBe("oc_ann");
});

test("one of two stays on duty, with what both looked after", async () => {
  cover(laptop, laptop.target("oc_ann", "ann"));
  write("ann", "Hello?", "oc_ann");
  await laptop.rounds(1);
  const given = (await study.step("give", "s1", to(laptop))).ok;
  await laptop.step("take", "s1", { cover: given.cover });
  expect(Object.keys(laptop.desk.plan().targets).sort()).toEqual(["oc_ann", "oc_lin"]);
  await rounds();
  expect(sent).toHaveLength(1);
});

test("the other Mac cannot be reached and the user wants the first after all: from now on, with what it looked after", async () => {
  await study.step("give", "s1", to(laptop));
  write("lin", "Is the build out?");
  pass(MIN);
  expect((await study.step("alone", "", { cover: study.duty().scope })).ok).toEqual({ missing: [] });
  await study.rounds();
  expect(sent).toEqual([]);
  expect(Object.keys(study.desk.plan().targets)).toEqual(["oc_lin"]);
});

test("without the other Mac nothing is covered but what that one was seen to look after", async () => {
  study.desk.shut(study.target("oc_ann", "ann"));
  const seen = study.duty().scope;
  expect(seen).toMatchObject({ all: false, targets: [{ chat: "oc_lin" }], off: [{ chat: "oc_ann" }] });
  // Without that, or with nothing in it, it does not begin at all.
  for (const cover of [undefined, null, {}, { all: false, targets: [], off: [] }]) expect(await laptop.step("alone", "", { cover })).toMatchObject({ error: "failed" });
  expect(laptop.duty()).toMatchObject({ on: false });
  expect(laptop.duty().scope).toBeUndefined();
  expect((await laptop.step("alone", "", { cover: seen })).ok).toEqual({ missing: [] });
  expect(laptop.desk.plan()).toMatchObject({ allSince: 0, excluded: ["oc_ann"] });
  expect(Object.keys(laptop.desk.plan().targets)).toEqual(["oc_lin"]);
  write("ben", "Hello?", "oc_ben");
  await laptop.rounds();
  expect(sent).toEqual([]);
});
