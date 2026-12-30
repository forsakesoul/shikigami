// `shikigami lark recall`: only what a session sent, only after the user said something, and the watch goes with it (#359).
import { expect, test } from "bun:test";
import { recall, recallMessages, type RecallDeps } from "../src/platforms/lark/recall.ts";
import { readSent, recordSent } from "../src/platforms/lark/sent-log.ts";
import { readState, registerWatch, updateState } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ID = "om_sent0001", CHAT = "oc_chat0001", ME = "ou_me", SENT = 1_800_000_000_000, MIN = 60_000, T = recallMessages("en");
const refused = (error: object) => ({ code: 1, stdout: "", stderr: JSON.stringify({ ok: false, error }) });
function setup(over: { message?: object; answer?: { code: number | null; stdout: string; stderr: string }; typed?: number | null; unknown?: true; now?: number } = {}) {
  const env = { OCS_HOME: tempDir("recall-") }, calls: string[][] = [], said: string[] = [];
  recordSent(env, { ids: [ID], text: "wrong one" }, SENT);
  registerWatch({ id: ID, chat: CHAT, as: "user", owner: "claude-aaaa0001", ttlMs: 60 * MIN, chatWide: false, once: false }, env, Date.now());
  const deps: RecallDeps = {
    env, T, self: ME, sentAt: readSent(env).sentAt, typed: over.unknown ? undefined : over.typed === undefined ? SENT + MIN : over.typed, now: over.now ?? SENT + 2 * MIN, say: (l) => said.push(l),
    run: async (args) => {
      calls.push([...args]);
      if (args[1] === "+messages-mget") return { code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: { messages: [{ message_id: ID, chat_id: CHAT, sender: { id: ME, sender_type: "user" }, ...over.message }] } }) };
      return over.answer ?? { code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: {} }) };
    },
  };
  return { env, deps, said, deleted: () => calls.filter((c) => c[2] === "delete"), watched: () => readState(env).watches.some((w) => w.id === ID) };
}

test("recalls it as the user and stops waiting for a reply", async () => {
  const x = setup();
  await recall(ID, x.deps);
  expect(x.deleted()).toEqual([["im", "messages", "delete", "--as", "user", "--message-id", ID, "--yes", "--format", "json"]]);
  expect(x.said).toEqual([T.done(ID, true)]);
  expect(x.watched()).toBe(false);
});

test("what no session sent stays, also when the same words were sent from here", async () => {
  const x = setup();
  await expect(recall("om_typed001", x.deps)).rejects.toThrow("not on record");
  const other = setup({ message: { sender: { id: "ou_other", sender_type: "user" } } });
  await expect(recall(ID, other.deps)).rejects.toThrow("not on record");
  expect([...x.deleted(), ...other.deleted()]).toEqual([]);
});

test("a session needs the user's word, given after the message and not long ago", async () => {
  for (const over of [{ unknown: true as const }, { typed: SENT - 1 }, { typed: SENT + MIN, now: SENT + 32 * MIN }]) {
    const x = setup(over);
    await expect(recall(ID, x.deps)).rejects.toThrow("nothing shows that the user asked");
    expect(x.deleted()).toEqual([]);
    expect(x.watched()).toBe(true);
  }
  const terminal = setup({ typed: null, now: SENT + 90 * MIN });
  await recall(ID, terminal.deps);
  expect(terminal.deleted()).toHaveLength(1);
});

test("says why Lark refused, and goes on waiting for replies", async () => {
  for (const [error, why] of [[{ type: "api_error", code: 230009, message: "expired" }, T.late], [{ type: "api_error", code: 230027, message: "no" }, T.refused], [{ type: "api_error", code: 230026, message: "no" }, T.refused],
    [{ type: "api_error", code: 230054, message: "no" }, T.kind], [{ type: "authorization", subtype: "missing_scope", message: "no" }, T.scope], [{ type: "api_error", code: 1, message: "something else" }, "something else"]] as const) {
    const x = setup({ answer: refused(error) });
    await expect(recall(ID, x.deps)).rejects.toThrow(T.failed(ID, why));
    expect(x.watched()).toBe(true);
  }
});

test("without an answer the result is uncertain", async () => {
  const x = setup({ answer: { code: null, stdout: "", stderr: "" } });
  await expect(recall(ID, x.deps)).rejects.toThrow("not certain");
  expect(x.watched()).toBe(true);
});

test("one that is gone already only ends the waiting", async () => {
  const x = setup({ message: { deleted: true }, unknown: true });
  await recall(ID, x.deps);
  expect(x.deleted()).toEqual([]);
  const y = setup({ answer: refused({ type: "api_error", code: 230110, message: "deleted" }) });
  await recall(ID, y.deps);
  expect([x.said, y.said]).toEqual([[T.before(ID, true)], [T.before(ID, true)]]);
  expect([x.watched(), y.watched()]).toEqual([false, false]);
});

test("a chat that was handed over as a whole stays with its session", async () => {
  const x = setup();
  updateState(x.env, (s) => { s.watches[0]!.sole = { at: SENT } as never; });
  await recall(ID, x.deps);
  expect(x.said).toEqual([T.done(ID, false)]);
  expect(x.watched()).toBe(true);
});
