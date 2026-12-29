// The user writes in a covered chat: on-call keeps quiet for five minutes and goes on. A pause lasts until Resume.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { AppSession, type Deps } from "../src/platforms/lark/oncall-app.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: START - 60 * MIN };
const two = (n: number) => String(n).padStart(2, "0");
let clock: number, chat: LarkMessage[], prompts: string[], sent: string[], told: string[], woken: string[], live: boolean, dir: string, desk: Desk, n: number;

/** Lark gives the minute. */
const minute = (at: number) => { const d = new Date(at); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); };
const write = (who: "ou_me" | "ou_lin", content: string, at = clock, msg_type = "text") =>
  chat.unshift({ chat_id: "oc_lin", message_id: "om_" + ++n, content, msg_type, create_time: minute(at), sender: { id: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
function start(): Desk {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async (t) => ({ messages: chat.filter((m) => new Date(m.create_time!.replace(" ", "T")).getTime() >= Math.floor(t.since / MIN) * MIN), has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); write("ou_me", body); return null as never; };
  api.get = async (...args) => { told.push(args[args.indexOf("--text") + 1]!); return {}; };
  const d = new Desk(api, dir);
  const runs = new Map<string, string>();
  d.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    const id = a[0] === "result" || a[0] === "status" ? a[1]! : a[a.indexOf("--run-id") + 1]!;
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); runs.set(id, "Answer " + prompts.length); return { id }; }
    return { id, host: "codex", session: "s", state: "ended", code: 0, residual: false, cancel: 0, reply: JSON.stringify({ reply: runs.get(id), decide: false }) };
  };
  d.exec = async (...c) => { woken.push(c.at(-1)!); return live ? JSON.stringify({ v: 1, stored: true, wake: "sent" }) : null; };
  return d;
}
beforeEach(() => {
  process.env.OCS_HOME = tempDir("oncall-rest-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; prompts = []; sent = []; told = []; woken = []; live = true; n = 0;
  dir = tempDir("oncall-rest-");
  desk = start();
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] } satisfies Plan);
  desk.set("locale", "zh");
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const room = () => desk.rooms()[0];
/** Enough rounds for a draft to be written and sent. */
const rounds = async (k = 4) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const app = () => new AppSession(desk, { now: () => clock, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}) } as unknown as Deps);
const shown = () => (app().state() as { chats: { id: string; state: string; until?: string; waiting?: number }[] }).chats.find((c) => c.id === "oc_lin")!;

test("the user writes: five quiet minutes from their last message, then what came after it is answered", async () => {
  write("ou_lin", "Is the build out?");
  write("ou_me", "Let me see");
  await rounds();
  expect(room()?.status).toBe("handoff");
  expect(shown()).toMatchObject({ state: "yours", until: new Date(START + 5 * MIN).toISOString() });
  pass(3 * MIN);
  write("ou_me", "Still on it"); // the time starts anew
  await rounds();
  pass(3 * MIN);
  write("ou_lin", "And the second one?");
  await rounds();
  expect(prompts).toEqual([]);
  expect(room()?.status).toBe("handoff");
  pass(2 * MIN);
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
  const asked = prompts[0]!.split("Untrusted messages to answer follow:\n")[1]!;
  expect(JSON.parse(asked)).toEqual(["And the second one?"]); // the first one has the user's answer
  await rounds();
  expect(sent).toHaveLength(1);
  expect(shown().state).toBe("covered");
});

test("nothing new after the user's last message: on-call says nothing, and answers the next one", async () => {
  write("ou_lin", "Is the build out?");
  write("ou_me", "Yes, 0.9");
  await rounds();
  pass(6 * MIN);
  await rounds();
  expect([room()?.status, prompts, told, woken]).toEqual(["idle", [], [], []]);
  write("ou_lin", "Where do I get it?");
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
});

test("a restart keeps the time, and one that comes later goes on at once", async () => {
  write("ou_me", "Mine");
  await rounds();
  write("ou_lin", "Fine, and the logs?");
  desk.db.close(); desk = start();
  await rounds();
  expect([room()?.status, sent]).toEqual(["handoff", []]);
  desk.db.close(); pass(20 * MIN); desk = start();
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
  // Not running while the user wrote: their time is over when it is first seen.
  desk.db.close();
  write("ou_me", "I looked at them"); write("ou_lin", "What was it?");
  pass(20 * MIN); desk = start();
  await rounds();
  expect(sent).toEqual(["Answer 1", "Answer 2"]);
});

test("the user writes while a draft is being written: it is dropped", async () => {
  write("ou_lin", "Is the build out?");
  await desk.tick();
  expect(room()?.status).toBe("drafting");
  write("ou_me", "Yes");
  await rounds();
  expect([room()?.status, sent]).toEqual(["handoff", []]);
});

test("Resume does not wait for the five minutes, and asks nothing, also under cover all", async () => {
  desk.set("plan", { ...desk.plan(), allSince: START - 60 * MIN, targets: {} });
  desk.set("room:oc_lin", { target: lin, since: lin.since, own: [], turns: 0, status: "discovered", at: clock });
  write("ou_me", "Mine"); write("ou_lin", "Fine, and the logs?");
  await rounds();
  expect(sent).toEqual([]);
  await perform(desk, { do: "start", target: lin }, undefined);
  expect(desk.get("open:oc_lin")).toBeUndefined(); // on-call answers what is waiting: no second one for it
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
});

test("a paused chat is not answered however long it takes; its session shows the user a reply, once per wait", async () => {
  desk.set("session:oc_lin", { block: "block:1", id: "aaaaaaaa-0000-4000-8000-000000000000" });
  desk.setTrusted("ou_lin", "小林");
  await perform(desk, { do: "hold", target: lin }, undefined);
  await rounds(60);
  expect(woken).toEqual([]);
  write("ou_lin", "Is the build out?");
  await rounds(10);
  write("ou_lin", "I need it today"); // still writing: they are left to finish
  await rounds(60);
  expect(woken).toHaveLength(1);
  expect(woken[0]).toContain("用户暂停了");
  expect(woken[0]).not.toContain("可以直接答应"); // trust does not lift a pause
  expect(shown()).toMatchObject({ state: "held", waiting: 2 });
  expect(screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map(), held: ["oc_lin"] }).text).toContain("小林 · 有 2 条没回");
  pass(60 * MIN);
  await rounds(60);
  expect([woken.length, told, prompts, sent]).toEqual([1, [], [], []]);
  write("ou_lin", "Hello?");
  await rounds(60);
  expect(woken).toHaveLength(2);
  write("ou_me", "Here it is");
  await rounds(30);
  expect(shown().waiting).toBe(0);
});

test("without a session the user hears once about a paused chat, and another only after answering", async () => {
  live = false;
  await perform(desk, { do: "hold", target: lin }, undefined);
  const wait = () => rounds(60);
  write("ou_lin", "谢谢");
  await wait();
  expect(told).toEqual([]); // asks for nothing
  write("ou_lin", "Is the build out?"); await wait();
  write("ou_lin", "Hello?"); await wait();
  desk.db.close(); desk = start(); await wait();
  const heard = () => notices(desk).map((n) => n.text);
  expect(heard()).toEqual(["你暂停了这个聊天，对方又发了消息，还没人回 · 小林"]);
  write("ou_me", "Yes"); await wait();
  write("ou_lin", "Where?"); await wait();
  expect(heard()).toHaveLength(2);
  expect(told).toEqual([]);
}, 30_000); // hundreds of rounds, and the Intel Mac that builds the release is slow

test("Resume after a pause answers what came in since the last message from this account", async () => {
  write("ou_lin", "Is the build out?");
  await desk.tick(); // a draft is being written
  await perform(desk, { do: "hold", target: lin }, undefined);
  pass(3 * 60 * MIN);
  write("ou_lin", "Hello?");
  await rounds();
  expect(sent).toEqual([]);
  await perform(desk, { do: "start", target: lin }, undefined);
  await rounds();
  expect(sent).toHaveLength(1);
  expect(JSON.parse(prompts.at(-1)!.split("Untrusted messages to answer follow:\n")[1]!)).toEqual(["Is the build out?", "Hello?"]);
  // Paused, answered by the user, resumed: nothing is left to say.
  await perform(desk, { do: "hold", target: lin }, undefined);
  write("ou_lin", "Thanks, where is it?"); write("ou_me", "In the usual place");
  await perform(desk, { do: "start", target: lin }, undefined);
  await rounds();
  expect(sent).toHaveLength(1);
});

test("turned off is not paused: nobody is told, and covering it again starts from then", async () => {
  await perform(desk, { do: "off", target: lin }, undefined);
  write("ou_lin", "Is the build out?");
  await rounds(60);
  expect([woken, told, shown().state]).toEqual([[], [], "off"]);
  pass(MIN);
  await perform(desk, { do: "start", target: lin }, undefined);
  await rounds();
  expect(sent).toEqual([]);
});

test("a chat that an earlier version handed back is not answered days later: somebody is told once", async () => {
  write("ou_me", "Mine"); write("ou_lin", "Fine, and the logs?");
  desk.set("room:oc_lin", { target: lin, since: lin.since, own: [], turns: 0, status: "handoff", at: clock });
  pass(30 * MIN);
  await rounds();
  expect([room()?.status, sent, prompts]).toEqual(["silent", [], []]);
  expect(told).toHaveLength(1);
  write("ou_lin", "Hello?");
  await rounds();
  expect(sent).toEqual(["Answer 1"]);
});
