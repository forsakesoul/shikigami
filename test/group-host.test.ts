// #616: on-call has a group in which a session wrote for the user. The answers to that are the session's, the rest is on-call's, in each chat app.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { theirs } from "../src/host.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { withoutClosed } from "../src/platforms/side-faults.ts";
import { readState, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
import { add, app, APPS, around, CHAT, HOUR, KIM, ME, MIN, NOON, oncall, P, poll, QUOTES, rows, send, start, state, TIMES, woken } from "./two-sessions.ts";
autoCleanupTempDirs();
around();

const LIN = "lin0001";
let desk: Desk, prompts: string[], sent: string[], answers: object[];
function cover(which: typeof app): void {
  start(which);
  const source = P.source;
  P.source = (run) => ({ ...source(run), chatMode: async () => ({ ok: true, value: "group" }) });
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.read = async () => ({ messages: [...rows].reverse() as unknown as LarkMessage[], has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); return add(ME, body) as never; };
  api.get = async () => ({});
  desk = new Desk(api, tempDir("group-desk-"));
  desk.app = app;
  desk.wake = () => withoutClosed(readState(process.env, P));
  if (app !== "lark") (desk as unknown as { wakes: () => typeof P }).wakes = () => P;
  prompts = []; sent = []; answers = [];
  const runs = new Map<string, object>();
  desk.agent = (...a: string[]) => {
    const id = a[0] === "result" || a[0] === "status" ? a[1]! : a[a.indexOf("--run-id") + 1]!;
    if (a[0] === "spawn" || a[0] === "resume") { prompts.push(a.at(-1)!); runs.set(id, answers.shift() ?? { reply: null, why: "", waiting: false }); return { id }; }
    return { id, state: "ended", code: 0, residual: false, reply: JSON.stringify(runs.get(id) ?? {}) };
  };
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: { [CHAT]: { chat: CHAT, scope: "group", name: "Birds", since: NOON - HOUR } }, excluded: [] });
  desk.set("locale", "en");
  oncall.on = true;
}
const rounds = async (k = 5) => { for (let i = 0; i < k; i++) { await desk.tick(); setSystemTime(Date.now() + 1_000); } };
const one = (reply: string, n = 1) => ({ replies: [{ n, reply }], why: "" });
const asks = (text: string) => { const id = send(TIMES, text, "Timetable"); (rows.at(-1) as { mentions?: object[] }).mentions = [{ id: KIM }]; return id; };
afterEach(() => { desk?.db.close(); });

for (const which of APPS) {
  test(which + ": a session wrote in the group: on-call still answers what is new", async () => {
    cover(which);
    send(TIMES, "The timetable is out.", "Timetable");
    await poll();
    add(LIN, "Is the office open tomorrow?");
    answers = [one("Yes, from nine")];
    expect(await poll()).toEqual([]);
    await rounds();
    expect(sent).toEqual(["Yes, from nine"]);
    expect(prompts[0]).toContain('"about":"Timetable"');
    // Nobody else gets it, also not later.
    for (let i = 0; i < 4; i++) expect(await poll()).toEqual([]);
    await rounds();
    expect(sent).toHaveLength(1);
    expect(desk.status().coverage.groups.map((x) => x.chat)).toEqual([CHAT]);
    expect(desk.status().coverage.separate).toEqual([]);
  });

  test(which + ": what on-call finds to be about the session's matter goes there, the rest is answered", async () => {
    cover(which);
    send(TIMES, "The timetable is out.", "Timetable");
    await poll();
    add(KIM, "Why does the timetable begin on a Tuesday?");
    add(LIN, "Is the office open tomorrow?");
    answers = [{ matter: 1, of: [1], reply: null }, one("Yes, from nine")];
    await rounds();
    expect(sent).toEqual(["Yes, from nine"]);
    expect(prompts[1]!.split("Untrusted messages to answer follow:")[1]).not.toContain("timetable");
    expect(await poll()).toEqual([TIMES]);
    expect(woken[0]!.text).toContain("Why does the timetable begin on a Tuesday?");
    await rounds();
    expect([sent.length, await poll()]).toEqual([1, []]);
  });
}

for (const which of QUOTES) test(which + ": a quote of the session's message is the session's, and on-call does not touch it", async () => {
  cover(which);
  const id = send(TIMES, "The timetable is out.", "Timetable");
  await poll();
  add(KIM, "Which week?", id);
  // On-call looks first, and leaves it.
  await rounds();
  expect([prompts, sent]).toEqual([[], []]);
  expect(await poll()).toEqual([TIMES]);
  await rounds();
  expect([prompts, sent]).toEqual([[], []]);
});

test("whoever the session asked by name answers without a quote: that is the session's too", async () => {
  cover("lark");
  asks("@Kim Which week does it start?");
  await poll();
  add(KIM, "in week 3 I think");
  await rounds();
  expect(prompts).toEqual([]);
  expect(await poll()).toEqual([TIMES]);
  // Once somebody else has joined in, a message is on-call's to judge.
  add(LIN, "Is the office open tomorrow?");
  answers = [one("Yes, from nine")];
  await rounds();
  expect([sent, await poll()]).toEqual([["Yes, from nine"], []]);
});

test("what on-call has begun to answer wakes no session, and what a session was given on-call never answers", async () => {
  cover("lark");
  const id = send(TIMES, "The timetable is out.", "Timetable");
  await poll();
  const a = add(LIN, "Is the office open tomorrow?");
  await rounds(1);
  expect(state().oncall?.[CHAT]).toMatchObject([{ id: a, group: true }]);
  expect(await poll()).toEqual([]);
  const b = add(KIM, "Which week?", id);
  expect(await poll()).toEqual([TIMES]);
  // Its wait is over: the message was its all the same.
  updateState(process.env, P, (s) => { s.watches = []; });
  const mine = (m: { sender?: { id?: string } }) => m.sender?.id === ME;
  expect([a, b].map((x) => theirs(state(), CHAT, rows.find((m) => m.message_id === x)!, rows, mine, Date.now()))).toEqual([false, true]);
});

test("the user writes in the group themselves: on-call keeps quiet as always", async () => {
  cover("lark");
  send(TIMES, "The timetable is out.", "Timetable");
  await poll();
  add(ME, "I am here, one moment");
  add(LIN, "Is the office open tomorrow?");
  await rounds();
  expect([prompts, desk.rooms()[0]!.status]).toEqual([[], "handoff"]);
  setSystemTime(Date.now() + 6 * MIN);
  add(LIN, "And the day after?");
  answers = [one("Yes, both days")];
  await rounds();
  expect(sent).toEqual(["Yes, both days"]);
});

test("a session that has every message of the group keeps it", async () => {
  cover("lark");
  const id = send(TIMES, "The timetable is out.", "Timetable");
  updateState(process.env, P, (s) => { for (const w of s.watches) if (w.id === id) w.chatWide = true; });
  await poll();
  add(LIN, "Is the office open tomorrow?");
  await rounds();
  expect(prompts).toEqual([]);
  expect(await poll()).toEqual([TIMES]);
});
