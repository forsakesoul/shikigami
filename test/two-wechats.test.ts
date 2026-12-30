// Two dedicated WeChats on one Mac (#299), against a stand-in for wechat-use: names and ids are made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { moreWechats, chosen, WechatApi, WechatDesk, wechatTrouble } from "../src/platforms/oncall-wechat.ts";
import { firstOf, joinChat, signedIn, splitChat, told } from "../src/platforms/wechat/accounts.ts";
import { WECHAT_CHAT, WECHAT_CHAT_RE, accountsOf, find, wechatChatSource } from "../src/platforms/wechat/chat.ts";
import { goes, route, send } from "../src/platforms/wechat/cli.ts";
import { widen, withApps, type SideDesk } from "../src/platforms/oncall-apps.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { handoverPrompt } from "../src/platforms/lark/oncall-session.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { registerWatch } from "../src/wake.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { LOCALES } from "../src/i18n.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const A = "wxid_first1", B = "wxid_second", LIN = "wxid_lin001", GROUP = "123456@chatroom", COPY = "com.tencent.xinWeChat419WechatUse";
const both = { default: [COPY, A], accounts: [
  { wxid: "wxid_before", bundle_id: COPY, last_seen: 5 }, { wxid: A, alias: "工作", bundle_id: COPY, last_seen: 9 },
  { wxid: B, alias: "客服", bundle_id: COPY + "2", last_seen: 7 }, { wxid: "wxid_main01", bundle_id: "com.tencent.xinWeChat", last_seen: 10 },
] };
let run: CliRun; // new in each test, as who is signed in is remembered for half a minute
let calls: string[][], listed: unknown, offline: string, desk: Desk, one: WechatDesk;
const saved: Record<string, string | undefined> = {};
const fail = (error_code: string, error: string, target: object) => ({ code: 1, stdout: JSON.stringify({ ok: false, error, error_code, target, exit_code: 1 }), stderr: "wechat-use: no" });
/** What wechat-use does with `--account` in front, as agreed in #299. */
const answer = async (args: readonly string[]) => {
  calls.push([...args]);
  const ok = (v: unknown) => ({ code: 0, stdout: JSON.stringify(v), stderr: "" });
  if (args[0] === "accounts") return ok(listed);
  const account = args[0] === "--account" ? args[1]! : "", rest = account ? args.slice(2) : args, two = signedIn(listed).length > 1;
  if (two && !account) return fail("WXS-TARGET-AMBIGUOUS", "配置了两个专用微信，请用 --account 指定", { instances: [{ account: A, alias: "工作", bundle_id: COPY, pid: 1, logged_in: true }, { account: B, alias: "客服", bundle_id: COPY + "2", ...(offline === B ? {} : { pid: 2 }), logged_in: offline !== B }] });
  if (account && ![A, B].includes(account)) return fail("WXS-TARGET-UNKNOWN", "没有这个账号", { account });
  if (account && account === offline) return fail("WXS-TARGET-OFFLINE", "指定的专用微信不在线", { account });
  const mine = account || A, now = Math.ceil(Date.now() / 1000);
  if (rest[0] === "sessions") return ok({ rows: [{ username: rest.includes("group") ? GROUP : LIN, display_name: rest.includes("group") ? "登录联调" : "小林", last_timestamp: now }] });
  if (rest[0] === "contacts") return ok({ rows: [{ username: LIN, remark: "小林", display_name: "小林", avatar: "https://example.com/" + mine }] });
  if (rest[0] === "history") return ok({ rows: [{ server_id_str: mine === A ? "12" : "23", create_time: now, display_text: "好的", message_kind: "text", sender_is_self: true }, { server_id_str: mine === A ? "11" : "22", create_time: now, display_text: "在吗", message_kind: "text", sender_wxid: LIN, sender_is_self: false }] });
  if (rest[0] === "send") return ok({ ok: true, sent: !rest.includes("--dry-run"), expected_account: mine, resolved_wxid: LIN });
  return ok({});
};
const rehearse = (me: () => string) => (chat: string, pin = "") => { if ((pin || me()) === offline) throw wechatTrouble(fail("WXS-TARGET-OFFLINE", "不在线", {}).stdout, ""); return { expected_account: pin || me(), resolved_wxid: chat }; };
/** No test starts a model. */
const still = <D extends Desk>(d: D): D => { d.agent = () => { throw Error("not in tests"); }; return d; };
const make = (account = "") => still(new WechatDesk(new WechatApi("wechat-use", run, rehearse(() => A), 1, () => false, account)));
/** Tests run on Linux as well, where wechat-use is never looked for. */
class First extends WechatDesk { override sibling(_bin: string, account: string) { return make(account); } }

beforeEach(() => {
  for (const k of ["OCS_HOME", "SHIKIGAMI_HOME"]) { saved[k] = process.env[k]; process.env[k] = tempDir("two-wechats-"); }
  run = (args) => answer(args);
  calls = []; listed = both; offline = "";
  desk = new Desk(undefined, tempDir("two-wechats-main-"));
  desk.set("locale", "zh");
  one = still(new First(new WechatApi("wechat-use", run, rehearse(() => A), 1, () => false)));
  one.main = desk; desk.others.push(one);
});
afterEach(() => { for (const d of [desk, ...desk.others]) d.db.close(); process.exitCode = 0; for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const second = async () => { const [d] = await widen(desk, { wechat: { more: moreWechats } }); return d as WechatDesk; };
const quiet = async <T>(work: () => Promise<T>): Promise<{ got: T; said: string }> => {
  const err = console.error, out = process.stdout.write; let said = "";
  console.error = (x: string) => { said += x + "\n"; }; process.stdout.write = (() => true) as typeof out;
  try { return { got: await work(), said }; } finally { console.error = err; process.stdout.write = out; }
};

test("who is signed in now counts, one for each copy of WeChat; the first is whoever was on call before", () => {
  const list = signedIn(both);
  expect(list).toEqual([{ id: A, alias: "工作", bundle: COPY }, { id: B, alias: "客服", bundle: COPY + "2" }]);
  expect([firstOf(list)?.id, firstOf(list, B)?.id, firstOf(list, "wxid_gone1")?.id]).toEqual([A, B, A]);
  for (const x of [null, {}, { accounts: "x" }, { accounts: [null, { wxid: 1 }] }]) expect(signedIn(x)).toEqual([]);
  // The second copy was deleted, and the first one has another account by now.
  const rows = (now: string[]) => ({ accounts: both.accounts.map((a) => ({ ...a, configured: now.includes(a.wxid) })) });
  expect(signedIn(rows([A, B]))).toEqual(list);
  expect(signedIn(rows([A])).map((a) => a.id)).toEqual([A]);
  expect(signedIn(rows(["wxid_before", B])).map((a) => a.id)).toEqual(["wxid_before", B]);
  expect(signedIn(rows([]))).toEqual([]);
  expect(splitChat(joinChat(B, GROUP))).toEqual({ account: B, chat: GROUP });
  expect(joinChat("", LIN)).toBe(LIN);
  for (const id of [LIN, GROUP, joinChat(B, LIN), joinChat(B, GROUP)]) expect(WECHAT_CHAT_RE.test(id)).toBeTrue();
  for (const id of ["a~" + LIN, B + "~", B + "~x~" + LIN, "~" + LIN]) expect(WECHAT_CHAT_RE.test(id)).toBeFalse();
  expect(told({ stdout: '{"error":"receive_unavailable"}' })).toBeUndefined(); // as wechat-use says it for everything else
  expect(told(fail("WXS-TARGET-AMBIGUOUS", "两个", { instances: [{ account: A, bundle_id: COPY, pid: 1, logged_in: true }, { bundle_id: COPY + "2", logged_in: false }] }))).toEqual({ code: "WXS-TARGET-AMBIGUOUS", message: "两个", instances: [{ account: A, alias: "", online: true }, { account: "", alias: "", online: false }] });
  expect([told(fail("WXS-TARGET-UNKNOWN", "没有", { account: "wxid_zzz" }))?.instances, told({ stdout: '{"error":"x","error_code":"WXS-SEND-FAILED"}' }), told({ stdout: "null" }), told({ stdout: "no" })]).toEqual([[], undefined, undefined, undefined]);
});

test("with one account no command names one, and the ids stay as they are", async () => {
  listed = { accounts: both.accounts.filter((a) => a.bundle_id !== COPY + "2") };
  expect(await second()).toBeUndefined();
  await one.command("cover 小林");
  await one.round(desk);
  expect([Object.keys(one.plan().targets), one.label, one.ref]).toEqual([[LIN], "", "wechat"]);
  expect(await route(run, ["--text", "x", "--recipient", LIN])).toMatchObject({ args: ["--text", "x", "--recipient", LIN], account: "" });
  expect((await goes(run, "send", ["x", LIN])).chat).toBe(LIN);
  expect(WECHAT_CHAT.replyCommand({ message_id: "1", chat_id: LIN } as never, false)).toBe("shikigami wechat send -- --recipient '" + LIN + "' --text '…'");
  expect(calls.some((c) => c.includes("--account"))).toBeFalse();
});

test("a send without an account is refused with the list, and goes to nobody", async () => {
  offline = B;
  const { got, said } = await quiet(() => send(run, "send", ["--text", "好的", "--recipient", LIN], "zh"));
  expect(got).toBeNull();
  expect(process.exitCode).toBe(4);
  expect(said).toContain(A + " (工作)");
  expect(said).toContain(B + " (客服)（没登录）");
  expect(calls.filter((c) => c.includes("send")).every((c) => c.includes("--dry-run"))).toBeTrue();
  for (const l of LOCALES) expect(await route(run, ["x", LIN], l)).toContain("--account");
});

test("an account that is not there, or is not signed in, is never replaced by the other", async () => {
  expect(await route(run, ["--account", "wxid_nobody", "x", LIN], "en")).toContain("no WeChat account wxid_nobody");
  expect(await route(run, ["--account", A, "x", joinChat(B, LIN)], "en")).toContain("another account");
  offline = B;
  calls = [];
  const { got } = await quiet(() => send(run, "send", ["--account", B, "--text", "好的", "--recipient", LIN], "zh"));
  expect([got, process.exitCode]).toEqual([null, 1]);
  expect(calls.filter((c) => c.includes("send"))).toEqual([["--account", B, "send", "--text", "好的", "--recipient", LIN, "--json"]]);
});

test("a send names the account in front, by id, alias or chat, and its watch belongs to that account", async () => {
  for (const args of [["--account", B, "--text", "好的", "--recipient", LIN], ["--account=客服", "--text", "好的", "--recipient", LIN], ["--text", "好的", "--recipient", joinChat(B, LIN)]]) {
    calls = [];
    const { got } = await quiet(() => send(run, "send", args, "zh"));
    expect(got).toMatchObject({ id: "23", chat: joinChat(B, LIN) });
    expect(calls.find((c) => c.includes("send"))).toEqual(["--account", B, "send", "--text", "好的", "--recipient", LIN, "--json"]);
  }
  expect((await quiet(() => send(run, "send", ["--account", "工作", "好的", LIN], "zh"))).got).toMatchObject({ id: "12", chat: LIN }); // the first keeps plain ids
}, 20_000);

test("a watched chat is read in its account, and the reply command names it", async () => {
  await accountsOf(run);
  const source = wechatChatSource(run), read = async (chat: string) => { const r = await source.listChat("user", chat, new Date(0).toISOString()); return r.ok ? r.value.messages.find((m) => m.content === "在吗") : undefined; };
  expect(await read(joinChat(B, LIN))).toMatchObject({ message_id: "22", chat_id: joinChat(B, LIN), sender: { id: joinChat(B, LIN) } });
  expect(await read(LIN)).toMatchObject({ message_id: "11", chat_id: LIN, sender: { id: LIN } });
  const reply = (chat: string) => WECHAT_CHAT.replyCommand({ message_id: "1", chat_id: chat } as never, false);
  expect(reply(joinChat(B, LIN))).toContain("--account '" + B + "' --recipient '" + LIN + "'");
  expect(reply(LIN)).toContain("--account '" + A + "' --recipient '" + LIN + "'");
});

test("a second account gets a desk of its own, and what was set for the first stays", async () => {
  listed = { accounts: both.accounts.slice(0, 2) };
  await one.command("cover 小林");
  const epoch = one.plan().epoch;
  listed = both;
  // Looked at again after half a minute: a new stand-in for the same program.
  const again = still(new First(new WechatApi("wechat-use", (a) => answer(a), rehearse(() => A), 1, () => false)));
  one.db.close(); desk.others = [again]; again.main = desk; one = again;
  const two = await second();
  expect([two.acct, two.label, two.ref, one.label, one.api.pin]).toEqual([B, "客服", "wechat~" + B, "工作", A]);
  expect(await second()).toBeUndefined(); // once
  await two.command("接管群 登录联调");
  expect(Object.keys(one.plan().targets)).toEqual([LIN]);
  expect(one.plan().epoch).toBe(epoch);
  expect(two.plan()).toMatchObject({ owner: B, targets: { [joinChat(B, GROUP)]: { name: "登录联调", scope: "group" } } });
  calls = [];
  await one.round(desk); await two.round(desk);
  expect(calls.filter((c) => c.includes("history")).map((c) => c.slice(0, 4))).toEqual([["--account", A, "history", LIN], ["--account", B, "history", GROUP]]);
  expect(one.rooms().every((r) => one.holds(r.target.chat)) && two.rooms().every((r) => two.holds(r.target.chat))).toBeTrue();
});

test("the second account signs in while on-call runs: the first goes on at once, and nothing is missed", async () => {
  listed = { accounts: both.accounts.slice(0, 2) };
  const refuse = (chat: string, pin = "") => { if (!pin && signedIn(listed).length > 1) throw wechatTrouble(fail("WXS-TARGET-AMBIGUOUS", "两个", { instances: [{ account: A, logged_in: true }, { account: B, logged_in: true }] }).stdout, ""); return { expected_account: pin || A, resolved_wxid: chat }; };
  const start = () => { const d = still(new First(new WechatApi("wechat-use", run, refuse, 1, () => false))); d.main = desk; return d; };
  one.db.close(); one = start(); desk.others = [one];
  await one.command("cover 小林");
  await one.round(desk);
  const source = wechatChatSource(run), read = async () => { const r = await source.listChat("user", LIN, new Date(0).toISOString()); return r.ok ? r.value.messages.length : r.error.message; };
  expect([one.api.pin, await read()]).toEqual(["", 2]);

  listed = both; calls = []; // both still remember the one account for half a minute
  expect((await one.api.past(LIN, 5)).length).toBe(2); // the first thing it reads
  expect(one.api.pin).toBe(A);
  (one as unknown as { account: undefined }).account = undefined; // the minute is over
  await one.round(desk);
  expect([one.get("error"), one.api.pin, Object.keys(one.plan().targets)]).toEqual([null, A, [LIN]]);
  expect(calls.filter((c) => c.includes("history")).at(-1)!.slice(0, 4)).toEqual(["--account", A, "history", LIN]);
  calls = [];
  await one.api.say(LIN, "好的");
  expect(calls.filter((c) => c.includes("send")).map((c) => c.slice(0, 3))).toEqual([["--account", A, "send"]]);
  expect(await read()).toBe(2);

  // The same when it was started again in between.
  one.db.close(); one = start(); desk.others = [one];
  await one.round(desk);
  expect([one.get("error"), one.api.pin, one.plan().owner]).toEqual([null, A, A]);
});

test("a send that meets the second account is sent once, from the first; without the first, not at all", async () => {
  const refuse = (_: string, pin = "") => ({ expected_account: pin || A, resolved_wxid: LIN });
  const api = new WechatApi("wechat-use", run, refuse, 1, () => false);
  api.owner = A;
  await api.say(LIN, "好的");
  expect(calls.filter((c) => c.includes("send")).map((c) => c[0])).toEqual(["send", "--account"]); // the first try was refused
  const other = new WechatApi("wechat-use", run, () => ({ expected_account: "wxid_gone1", resolved_wxid: LIN }), 1, () => false);
  other.owner = "wxid_gone1"; calls = [];
  await expect(other.say(LIN, "好的")).rejects.toThrow("Unconfirmed send");
  expect([other.pin, calls.some((c) => c.includes("--account"))]).toEqual(["", false]);
});

test("an account that is signed out is said by name; the other goes on, and neither loses its settings", async () => {
  const two = await second();
  await one.command("cover 小林"); await two.command("cover 小林");
  offline = B;
  (two as unknown as { account: undefined }).account = undefined; // the minute is over
  await one.round(desk); await two.round(desk);
  expect([one.get("error"), typeof two.get("error")]).toEqual([null, "string"]);
  expect(Object.keys(two.plan().targets)).toEqual([joinChat(B, LIN)]);
  two.set("failing", Date.now() - 11 * 60_000);
  await two.round(desk);
  expect(desk.get<{ name: string }>("alert:wechat:" + B + "~login")?.name).toBe("微信 (客服)");
  expect(desk.get("alert:wechat:login") ?? null).toBeNull();
  await expect(two.api.say(LIN, "x")).rejects.toThrow("another WeChat account");
  await expect(one.api.say(joinChat(B, LIN), "x")).rejects.toThrow("another WeChat account");
  expect(calls.some((c) => c.includes("send") && !c.includes("--dry-run"))).toBeFalse();
});

test("pictures, search and watches keep to their account", async () => {
  const two = await second();
  expect(await two.api.pictures(new Set([joinChat(B, LIN), LIN]))).toEqual(new Map([[joinChat(B, LIN), "https://example.com/" + B]]));
  expect((await two.search("person", "小林"))[0]).toMatchObject({ chat: joinChat(B, LIN), peer: joinChat(B, LIN) });
  for (const [id, chat] of [["31", LIN], ["32", joinChat(B, LIN)]] as const) registerWatch({ id, chat, as: "user", owner: "claude-1", ttlMs: 60_000, chatWide: false } as never, process.env, Date.now(), WECHAT_CHAT);
  expect([one.wake().watches.map((w) => w.id), two.wake().watches.map((w) => w.id)]).toEqual([["31"], ["32"]]);
});

test("a pause in one account holds for that one only", async () => {
  const two = await second();
  await one.command("cover 小林"); await two.command("cover 小林");
  two.set("paused", { targets: {} });
  const ask = (account: string, args: string[]) => gate({ P: WECHAT_CHAT, lang: "en", run, kind: "send", args, owner: "claude-1", me: async () => [], account }, process.env, () => desk, () => true);
  expect(await ask(B, ["--account", B, "x", LIN])).toContain("paused");
  expect(await ask("", ["--account", A, "x", LIN])).toBeUndefined();
});

test("sessions are told how to read and answer in the right account", async () => {
  const two = await second(), chat = joinChat(B, LIN);
  const text = handoverPrompt(chat, "小林", "zh", "shikigami", "wechat", true, undefined, two.readsAs);
  expect(text).toContain("wechat-use --account " + B + " history " + LIN + " ");
  expect(text).toContain("wechat oncall say " + chat);
  expect(text).toContain("oncall trusted --account " + B);
  expect(handoverPrompt(LIN, "小林", "zh", "shikigami", "wechat")).toContain("wechat-use history " + LIN + " ");
  const all = [one, two];
  expect(chosen(all, ["say", chat, "x"]).desk).toBe(two);
  expect(chosen(all, ["say", LIN, "x"]).desk).toBe(one);
  expect(chosen(all, ["--account", "客服", "trial"])).toEqual({ desk: two, args: ["trial"] });
  expect(chosen(all, ["status"]).desk).toBe(one);
  expect(() => chosen(all, ["cover", "小林"])).toThrow("--account");
  expect(() => chosen(all, ["--account", "nobody", "status"])).toThrow("nobody");
  expect(() => chosen([one], ["say", chat, "x"])).toThrow(B);
  expect(chosen([one], ["cover", "小林"]).desk).toBe(one);
});

test("a message to watch is found in the account that has it", async () => {
  const in2: CliRun = async (a) => (a[0] === "accounts" ? answer(a) : a[1] === B ? { code: 0, stdout: JSON.stringify({ chat_id: GROUP, server_id_str: "77", create_time: 1797829600 }), stderr: "" } : { code: 1, stdout: "", stderr: "message_not_found" });
  expect(await find(in2, "77")).toMatchObject({ ok: true, value: [{ message_id: "77", chat_id: joinChat(B, GROUP) }] });
});

test("the tab names both, and a button works on its own account", async () => {
  const two = await second();
  await one.command("cover 小林"); await two.command("cover 小林");
  const part = (d: WechatDesk) => ({ s: d.status(), app: "wechat" as const, links: { icon: () => undefined, pane: () => undefined, names: new Map(), target: (c: string) => d.plan().targets[c], account: d.acct, called: d.called("zh") } });
  const v = screen(desk.status(), "zh", { icon: () => undefined, pane: () => undefined, names: new Map() }, [part(one), part(two)]);
  expect(v.text).toContain("微信 (工作)"); expect(v.text).toContain("微信 (客服)");
  expect(new Set(v.buttons.filter((b) => b.target.app === "wechat").map((b) => b.target.account ?? ""))).toEqual(new Set(["", B]));
});

test("several desks of one app stand beside the main one", () => {
  const main = new Desk(undefined, tempDir("two-wechats-with-")), x = make(), y = make(B);
  withApps(main, { wechat: { make: () => [x, y] as SideDesk[] } });
  expect(main.others).toEqual([x, y]);
  expect(x.main).toBe(main);
  for (const d of [main, x, y]) d.db.close();
});
