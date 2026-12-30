// One message, one answer: on-call notes under the lock of the app's state that a message is its to answer, right before it
// sends. Made-up people and apps; nothing was tried with a real account.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import { answers, askAnswer, goAnswer, pressAnswer } from "../src/platforms/answer.ts";
import { hear } from "../src/platforms/waiting.ts";
import type { ChatApp } from "../src/i18n.ts";
import { Kept, NotSent } from "../src/platforms/lark/oncall-api.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import type { Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import type { SideDesk } from "../src/platforms/oncall-apps.ts";
import { DingtalkApi, DingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { SlackApi, SlackDesk } from "../src/platforms/oncall-slack.ts";
import { TelegramApi, TelegramDesk } from "../src/platforms/oncall-telegram.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { WhatsappApi, WhatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import { CHATS } from "../src/platforms/side-faults.ts";
import { readState, updateState, type WakeState, type Watch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const NOON = new Date(2026, 11, 30, 12).getTime(), ME = "me0001", SESSION = "claude-aaaa0001", before = process.env.OCS_HOME;
const no = async (): Promise<never> => { throw Error("The app was called"); };
const MAKE: Record<Exclude<ChatApp, "lark">, () => SideDesk> = {
  wechat: () => new WechatDesk(new WechatApi("wechat-use", no, no as never, 1), join(tempDir("claim-"), "wechat")),
  dingtalk: () => new DingtalkDesk(new DingtalkApi(no, no as never), join(tempDir("claim-"), "dingtalk")),
  slack: () => new SlackDesk(new SlackApi(no, no as never), join(tempDir("claim-"), "slack")),
  telegram: () => new TelegramDesk(new TelegramApi(no, no as never), join(tempDir("claim-"), "telegram")),
  whatsapp: () => new WhatsappDesk(new WhatsappApi(no, no as never), join(tempDir("claim-"), "whatsapp")),
};
const APPS = Object.keys(MAKE) as (keyof typeof MAKE)[];
/** A chat and a message, as each app writes their ids. */
const IDS: Record<keyof typeof MAKE, [string, string, string]> = { wechat: ["wxid_zhou1", "wxid_lin01", "1000000001"], dingtalk: ["cidZhou0123456789==", "cidLin0123456789==", "msg0000001"], slack: ["D0123ABCD", "D0123ABCE", "D0123ABCD/1712345678.123456"], telegram: ["700000001", "700000002", "700000001/42"], whatsapp: ["15550100001@s.whatsapp.net", "15550100002@s.whatsapp.net", "15550100001@s.whatsapp.net/3EB0A1B2"] };
type Room = { status: string; why?: string; cursor?: string };
let CHAT = "", KIM = "";
let desk: SideDesk, app: keyof typeof MAKE, chat: LarkMessage[], sent: string[], drafts: number, n: number, fail: Error | undefined, lost: boolean;
/** What happens between the last look at the chat and the sending. */
let between: () => void;
const add = (by: string, content: string) => { const id = "m" + ++n; chat.unshift({ chat_id: CHAT, message_id: id, msg_type: "text", content, create_time: String(Date.now()), time: Date.now(), message_position: n, sender: { id: by, name: by, sender_type: "user" } } as unknown as LarkMessage); return id; };
const state = () => readState(process.env, CHATS[app]);
const change = (f: (s: WakeState) => void) => updateState(process.env, CHATS[app], f);
const watch = (more: Partial<Watch> = {}) => ({ id: IDS[app][2], chat: CHAT, owner: SESSION, as: "user", created: Date.now(), expires: Date.now() + 3_600_000, p2p: true, chatWide: false, position: null, thread: null, replies: [], ...more }) as Watch;
const room = () => desk.get<Room>("room:" + CHAT)!;
const rounds = async (k = 4, ms = 1_000) => { for (let i = 0; i < k; i++) { await desk.tick().catch(() => {}); setSystemTime(Date.now() + ms); } };
function start(which: keyof typeof MAKE): void {
  app = which; desk = MAKE[which]();
  CHAT = IDS[which][0];
  KIM = which === "whatsapp" ? CHAT : "kim0001";
  const api = desk.api as unknown as Record<string, unknown>;
  api.identity = () => ME;
  api.membership = async () => {};
  api.check = () => {};
  api.talked = async () => true;
  api.discover = async () => [];
  api.read = async (t: Target) => ({ messages: chat.filter((m) => Number(m.create_time) >= t.since), has_more: false });
  // Everything of send() but the way out.
  api.deliver = async (_chat: string, ...rest: unknown[]) => { if (fail) throw fail; const text = String(rest.find((x) => typeof x === "string" && x.startsWith("Answer"))); sent.push(text); if (!lost) add(ME, text); return null; };
  if (which === "whatsapp") { api.turn = async () => ({ ok: true, wait: 0, undo: () => {} }); api.out = api.deliver; }
  const send = (api.send as (...a: unknown[]) => Promise<unknown>).bind(api);
  api.send = (t: Target, m: LarkMessage, body: string, id: string, guard: () => Promise<void>, mark: () => void) => send(t, m, body, id, async () => { await guard(); between(); }, mark);
  desk.ready();
  desk.setTrial(false);
  desk.agent = ((...a: string[]) => {
    if (a[0] === "cancel") return {};
    const id = a[0] === "result" || a[0] === "status" ? a[1]! : a[a.indexOf("--run-id") + 1]!;
    if (a[0] === "spawn" || a[0] === "resume") { drafts++; return { id }; }
    return { id, host: "codex", session: "s", state: "ended", code: 0, residual: false, cancel: 0, reply: JSON.stringify({ reply: "Answer " + drafts }) };
  }) as never;
  desk.exec = async () => null;
  desk.set("locale", "en");
  desk.set("plan", { ...desk.plan(), targets: { [CHAT]: { chat: CHAT, scope: "person", peer: KIM, name: "Kim", since: NOON - 60_000 } } });
}
beforeEach(() => { setSystemTime(NOON); process.env.OCS_HOME = tempDir("claim-ocs-"); chat = []; sent = []; drafts = 0; n = 0; fail = undefined; lost = false; between = () => {}; });
afterEach(() => { desk.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

for (const which of APPS) {
  test(which + ": what the user sends from the app goes out in a chat that is not covered, during a trial, once", async () => {
    start(which);
    desk.setTrial(true);
    desk.set("plan", { ...desk.plan(), targets: {} });
    const id = add(KIM, "Is the build out?");
    hear(desk, [{ chat: CHAT, scope: "person", name: "Kim", mine: false, who: "", peer: KIM, text: "Is the build out?", type: "text", at: NOON }]);
    askAnswer(desk, CHAT, Date.now());
    await answers(desk); await answers(desk);
    const press = pressAnswer(desk, CHAT, "Answer mine", Date.now())!;
    goAnswer(desk, CHAT, press, Date.now());
    await answers(desk); await answers(desk);
    expect(sent).toEqual(["Answer mine"]);
    expect(state().handled).toContain(id);
  });

  test(which + ": on-call was first: the message is noted, and no session is woken for it", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    await rounds(6);
    expect(sent).toEqual(["Answer 1"]);
    expect(state().handled).toContain(id);
    expect(room().status).toBe("delivered");
  });

  test(which + ": a session took the chat after the last look: on-call sends nothing", async () => {
    start(which);
    add(KIM, "Is the build out?");
    between = () => change((s) => { if (s.watches.length === 0) s.watches.push(watch()); });
    await rounds(6);
    expect(sent).toEqual([]);
  });

  test(which + ": it is on its way to a session: on-call waits; what a session was given is not answered again", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    change((s) => { s.inflight.push(id); });
    await rounds(4);
    expect(sent).toEqual([]);
    // The session waited for one answer only, and its watch is over with it.
    change((s) => { s.inflight = []; s.handled.push(id); });
    await rounds(6);
    const spent = drafts;
    await rounds(6);
    expect(sent).toEqual([]);
    expect(room().status).toBe("silent");
    expect(drafts).toBe(spent); // it does not write the same draft over and over
    add(KIM, "And on the phone?");
    await rounds(6);
    expect(sent).toHaveLength(1);
  });

  test(which + ": the session it was given to is closed: on-call answers", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    change((s) => { s.watches = [watch()]; s.handled.push(id); s.orphans = { [CHAT]: { owner: SESSION, name: "Kim", from: KIM, p2p: true, since: NOON, items: [{ id, at: NOON, position: 1 }] } }; });
    await rounds(6);
    expect(sent).toEqual(["Answer 1"]);
  });

  test(which + ": what piled up for a closed session long ago is not answered out of the blue: the user is told", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    change((s) => { s.watches = [watch()]; s.handled.push(id); s.orphans = { [CHAT]: { owner: SESSION, name: "Kim", from: KIM, p2p: true, since: NOON, items: [{ id, at: NOON, position: 1 }] } }; });
    setSystemTime(NOON + 3 * 3_600_000);
    await rounds(6);
    expect(sent).toEqual([]);
    expect(drafts).toBe(0);
    expect(room()).toMatchObject({ status: "silent", why: "open" });
    add(KIM, "Still there?");
    await rounds(6);
    expect(sent).toEqual(["Answer 1"]);
  });

  test(which + ": surely not sent: the note is taken back, and the same reply goes out later", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    fail = new NotSent("Not sent");
    await rounds(3);
    expect(sent).toEqual([]);
    expect(state().handled).not.toContain(id);
    fail = undefined;
    await rounds(8, 30_000);
    expect(sent).toEqual(["Answer 1"]);
  });

  test(which + ": kept back on purpose: not noted as answered, and the user gets the text", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    fail = new Kept("Too many today");
    await rounds(6);
    expect(state().handled).not.toContain(id);
    expect(room()).toMatchObject({ status: "review", why: "pace" });
  });

  test(which + ": it may be out, or the service died on the way: never sent again, the user is told", async () => {
    start(which);
    const id = add(KIM, "Is the build out?");
    fail = Error("Timed out");
    await rounds(4);
    fail = undefined;
    expect(room().status).toBe("sending");
    await rounds(8, 30_000);
    expect(sent).toEqual([]);
    expect(room()).toMatchObject({ status: "review", why: "sent" });
    expect(desk.get("alert:" + CHAT)).toMatchObject({ why: "sent" });
    expect(state().handled).toContain(id);
  });
}
