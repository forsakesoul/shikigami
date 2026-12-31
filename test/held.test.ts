// A session that keeps a message out until the user approves it was not woken (#645).
import { expect, test } from "bun:test";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fateNow, HOLD_MS } from "../src/held.ts";
import { LARK_CHAT, type LarkMessage, type LarkRun } from "../src/platforms/lark/chat.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import type { Say } from "../src/platforms/lark/notify.ts";
import { orphaned, tellHolds, tellOrphans } from "../src/platforms/lark/orphans.ts";
import { noteWake, pollOnce, readState, registerWatch, type Delivered } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", OWEN = "ou_owen00001", CHAT = "oc_chat00001", OWNER = "claude-aaaa0001", CHANNEL = "dm-held";
const T0 = Math.floor(Date.now() / 60_000) * 60_000;

/** One direct chat, one session, and what ocs keeps on the disk. */
function world(first: "held" | "refused" = "held") {
  const env = { OCS_HOME: tempDir("held-") }, chat: LarkMessage[] = [], woken: string[] = [], logs: string[] = [];
  let clock = T0, codes: Delivered[] = [first], seq = 0;
  mkdirSync(join(env.OCS_HOME, "channels"), { recursive: true });
  const line = (x: object) => appendFileSync(join(env.OCS_HOME, "channels", CHANNEL + ".jsonl"), JSON.stringify(x) + "\n");
  const receipt = (status: string, of = seq) => line({ v: 1, type: "receipt", seq: of, to: "s", status, ts: new Date().toISOString() });
  const run: LarkRun = async (args) => {
    const data = args[1] === "chats" ? { chat_mode: "p2p" } : args[1] === "reactions" ? { items: [] } : { messages: chat };
    return { code: 0, stdout: JSON.stringify({ ok: true, data }), stderr: "" };
  };
  const deliver = async (_: string, text: string): Promise<Delivered> => {
    woken.push(text);
    line({ v: 1, seq: ++seq, ts: new Date(clock).toISOString(), from: "lark", body: text });
    const code = codes.length > 0 ? codes.shift()! : 0;
    receipt(code === 0 ? "accepted" : String(code));
    return code;
  };
  const said = (id: string, content: string, from = OWEN) => chat.push({ message_id: id, chat_id: CHAT, content, message_position: String(chat.length + 1), msg_type: "text", sender: { id: from, name: from === ME ? "leo" : "owen", sender_type: "user" } } as unknown as LarkMessage);
  said("om_sent1", "are you there?", ME);
  registerWatch({ id: "om_sent1", chat: CHAT, as: "user", owner: OWNER, ttlMs: 86_400_000, chatWide: true, position: 1, sent: true }, env, clock);
  return { env, woken, logs, said, receipt, state: () => readState(env),
    round: async (ms = 1_000) => { clock += ms; return pollOnce({ env, run, now: () => clock, log: (l) => { logs.push(l); }, text: larkMessages("en"), selfIds: { user: ME, bot: "cli_app0001" }, deliver, roster: async () => new Map([[OWNER, OWNER]]) }); },
    now: () => clock };
}

test("held is not a wake: it is written down, not sent again, and approving it settles it", async () => {
  const w = world();
  w.said("om_a1", "yes");
  const report = await w.round();
  expect([report.delivered, report.failed]).toEqual([0, 1]);
  expect(w.logs.join("\n")).toContain("until the user approves it: not a wake");
  expect(w.logs.join("\n")).not.toContain("woke ");
  expect(Object.keys(w.state().kept!)).toEqual(["om_a1"]);
  await w.round(60_000);
  expect(w.woken).toHaveLength(1);
  expect(orphaned(w.state())).toEqual([]);
  w.receipt("delivered");
  expect((await w.round()).delivered).toBe(1);
  expect(w.state().kept).toEqual({});
  expect(orphaned(w.state())).toEqual([]);
});

for (const how of ["expired", "no word"] as const) test("not approved (" + how + "): nobody has seen it, and it is said so, also while the session runs", async () => {
  const w = world(), said: string[] = [];
  w.said("om_a1", "yes");
  await w.round();
  if (how === "expired") w.receipt("expired");
  await w.round(how === "expired" ? 1_000 : HOLD_MS + 1_000);
  expect(orphaned(w.state())).toMatchObject([{ chat: CHAT, owner: OWNER, name: "owen", ids: ["om_a1"] }]);
  // The next one gets in; the one before it stays unseen.
  w.said("om_a2", "hello?");
  await w.round(61_000);
  expect(w.woken).toHaveLength(2);
  expect(orphaned(w.state())[0]!.ids).toEqual(["om_a1"]);
  await tellOrphans(w.env, "en", w.now(), { tell: async (t) => { said.push(t); }, clear: () => {}, title: async () => null, log: () => {} });
  expect(said).toHaveLength(1);
  expect(said[0]).toContain("did not let them in");
  expect(said[0]).not.toContain("is closed");
  w.said("om_mine", "I was away", ME);
  await w.round();
  expect(orphaned(w.state())).toEqual([]);
});

test("refused at once is the same as not approved", async () => {
  const w = world("refused");
  w.said("om_a1", "yes");
  await w.round();
  await w.round();
  expect(orphaned(w.state())).toHaveLength(1);
  expect(w.woken).toHaveLength(1);
});

test("the user hears once that a session holds messages, until it takes one in", async () => {
  const env = { OCS_HOME: tempDir("holds-") }, told: Say[] = [], cleared: string[] = [];
  const round = () => tellHolds(env, "zh", T0, { tell: async (_, a) => { told.push(a); }, clear: (id) => { cleared.push(id); }, log: () => {} });
  noteWake(env, OWNER, "held", T0, LARK_CHAT); noteWake(env, OWNER, "held", T0 + 1, LARK_CHAT);
  expect(readState(env).holds).toMatchObject({ [OWNER]: { count: 2, since: T0, last: T0 + 1 } });
  await round(); await round();
  expect(told).toHaveLength(1);
  expect(told[0]).toMatchObject({ id: "holds:" + OWNER, tier: "fault", open: { session: OWNER } });
  noteWake(env, OWNER, "accepted", T0 + 2, LARK_CHAT);
  await round();
  expect(cleared).toEqual(["holds:" + OWNER]);
  noteWake(env, OWNER, "held", T0 + 3, LARK_CHAT);
  await round();
  expect(told).toHaveLength(2);
});

test("what ocs wrote beside the message says what became of it; the last word counts", () => {
  const w = world(), out = (n: number) => "note\n" + JSON.stringify({ v: 1, command: "dm", channel: CHANNEL, seq: n, wake: "failed", exit: 2 });
  expect(fateNow(w.env, out(7))).toBeUndefined();
  w.receipt("held", 7); w.receipt("accepted", 8);
  expect(fateNow(w.env, out(7))).toBe("held");
  w.receipt("denied", 7);
  expect(fateNow(w.env, out(7))).toBe("out");
  expect(fateNow(w.env, out(8))).toBe("in");
  expect(fateNow(w.env, "no json")).toBeUndefined();
});
