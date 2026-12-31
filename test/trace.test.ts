// The page of chats says what became of the last message, and opening a row shows how it went.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession, PROTOCOL, type Deps } from "../src/platforms/lark/oncall-app.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { answerView } from "../src/platforms/answer.ts";
import { KEEP_MS, tidyTraces } from "../src/platforms/trace.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), before = process.env.OCS_HOME;
const group: Target = { chat: "oc_g", scope: "group", name: "Export", since: START - 60 * MIN };
let clock: number, chat: LarkMessage[], replies: object[], trouble: string | undefined, desk: Desk, n: number, s: AppSession;
const say = (who: string, content: string, msg_type = "text") => chat.unshift({ chat_id: "oc_g", message_id: "om_" + ++n, content, msg_type, time: clock, sender: { id: who, name: who === "ou_me" ? "Me" : "Zhou", sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); pass(1_000); } };
const send = (x: object) => s.handle(JSON.stringify({ id: 1, ...x })) as Promise<any>;
const steps = async () => (await send({ do: "steps", app: "lark", chat: "oc_g" })).ok.items as { is: string; text?: string; from?: string; why?: string }[];
const ending = () => (s.state() as { chats: { id: string; ending?: object }[] }).chats.find((c) => c.id === "oc_g")?.ending;

beforeEach(async () => {
  process.env.OCS_HOME = tempDir("trace-ocs-");
  clock = START; setSystemTime(clock);
  chat = []; replies = []; trouble = undefined; n = 0;
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: chat, has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); say("ou_me", body); return null as never; };
  api.get = async () => ({});
  desk = new Desk(api, tempDir("trace-"));
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") return { id: a[a.indexOf("--run-id") + 1]! };
    const end = { id: a[1]!, host: "codex", session: "s", state: "ended", residual: false, cancel: 0 };
    return trouble ? { ...end, state: "failed", code: 1, reply: null, trouble } : { ...end, code: 0, reply: JSON.stringify(replies[0]) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_g: group }, excluded: [] } satisfies Plan);
  desk.set("locale", "en"); desk.set("notify", { from: 0, to: 0 });
  s = new AppSession(desk, { now: () => clock, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}) } as unknown as Deps);
  await send({ do: "hello", protocol: PROTOCOL, people: true });
});
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("answered: the question, the draft and what went out, read from the chat", async () => {
  replies = [{ reply: "It is out since ten" }];
  say("ou_zhou", "Is the export out?");
  await rounds();
  expect(ending()).toMatchObject({ is: "sent" });
  expect(await steps()).toMatchObject([{ is: "said", from: "Zhou", text: "Is the export out?" }, { is: "write" }, { is: "sent", text: "It is out since ten" }]);
});

test("not answered: with the reason, over all messages it was about; what people wrote is not kept", async () => {
  replies = [{ reply: null, why: "They solved it themselves", waiting: false }];
  say("ou_zhou", "The export hangs, anybody else?");
  await desk.tick(); pass(1_000);
  say("ou_zhou", "Never mind, it was my network");
  await rounds();
  expect(ending()).toMatchObject({ is: "quiet", text: "They solved it themselves" });
  expect((await steps()).map((x) => x.text ?? x.is)).toEqual(["The export hangs, anybody else?", "Never mind, it was my network", "write", "They solved it themselves"]);
  expect(JSON.stringify(desk.db.query("select * from traces").all())).not.toContain("network");
  // The next message is a matter of its own.
  replies = [{ reply: "Yes, at three" }];
  say("ou_zhou", "Is there a meeting today?");
  await rounds();
  expect((await steps())[0]).toMatchObject({ text: "Is there a meeting today?" });
});

test("could not: the reason is told, and tries again are one line", async () => {
  trouble = "quota";
  say("ou_zhou", "Is the export out?");
  await rounds();
  pass(10 * MIN);
  await rounds();
  expect(ending()).toMatchObject({ is: "trouble", why: "quota" });
  expect((await steps()).map((x) => x.is)).toEqual(["said", "write", "trouble"]);
});

test("a message that is gone, or a chat that cannot be read, is said to be so", async () => {
  replies = [{ reply: null, why: "Only news", waiting: false }];
  say("ou_zhou", "Build 12 is up");
  await rounds();
  desk.api.read = async () => { throw Error("offline"); };
  expect((await steps()).map((x) => x.is)).toEqual(["lost", "write", "quiet"]);
});

test("it should have been answered: a draft is written, and nothing goes out", async () => {
  replies = [{ reply: null, why: "Only news", waiting: false }];
  say("ou_zhou", "Build 12 is up, please have a look");
  await rounds();
  const had = chat.length;
  expect(await send({ do: "act", act: { do: "wt-need", app: "lark", id: "oc_g" } })).toMatchObject({ ok: {} });
  expect(answerView(desk, "oc_g", clock)).toMatchObject({ state: "writing" });
  await rounds();
  expect(chat).toHaveLength(had);
});

test("a phone gets the outcome only, and nothing is kept for longer than a week", async () => {
  replies = [{ reply: null, why: "They solved it themselves", waiting: false }];
  say("ou_zhou", "The export hangs");
  await rounds();
  await send({ do: "hello", protocol: PROTOCOL });
  expect(Object.keys(ending()!)).toEqual(["is", "at"]);
  expect(await send({ do: "steps", app: "lark", chat: "oc_g" })).toMatchObject({ error: "unknown" });
  expect(await send({ do: "act", act: { do: "wt-need", app: "lark", id: "oc_g" } })).toMatchObject({ error: "gone" });
  tidyTraces(desk, clock + KEEP_MS + MIN);
  expect(desk.db.query("select * from traces").all()).toEqual([]);
});
