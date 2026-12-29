// On-call for somebody who has never connected Lark: it runs, tells and asks on this Mac, and Lark is never called.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { ask, decide, openAsks, pollAsks } from "../src/platforms/lark/oncall-ask.ts";
import { loginItem, preparedIn } from "../src/platforms/lark/oncall-cli.ts";
import { perform } from "../src/platforms/lark/oncall-controls.ts";
import { active, digest, isFree, note, setFree } from "../src/platforms/lark/oncall-mandate.ts";
import { alive, choice, notices, tell } from "../src/platforms/lark/notify.ts";
import { screen } from "../src/platforms/lark/oncall-screen.ts";
import { answers } from "../src/platforms/lark/oncall-unsure.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { WechatApi, WechatDesk } from "../src/platforms/oncall-wechat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const WX = "wxid_me0001", ZHOU = "wxid_zhou1", NOON = new Date(2026, 11, 24, 12).getTime(), before = process.env.OCS_HOME;
let desk: Desk, wechat: WechatDesk, lark: string[], ran: string[], wrote: object[], dir: string, signedIn: boolean;
beforeEach(() => {
  process.env.OCS_HOME = tempDir("no-lark-ocs-");
  setSystemTime(NOON);
  dir = join(tempDir("no-lark-"), "oncall");
  mkdirSync(dir, { recursive: true });
  lark = []; ran = []; wrote = []; signedIn = false;
  const api = new OncallApi();
  api.identity = () => { lark.push("auth status"); if (!signedIn) throw Error("Sign in to Lark"); return "ou_me"; };
  api.run = (async (args: readonly string[]) => {
    lark.push(args.join(" "));
    return { code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: { messages: [{ chat_id: "oc_self", message_id: "om_note", sender: { id: "ou_me" }, create_time: "2026-12-23 09:00" }] } }) };
  }) as typeof api.run;
  desk = new Desk(api, dir);
  desk.exec = async (...c) => { ran.push(c.join(" ")); return ""; };
  desk.present = async () => false;
  desk.set("locale", "zh");
  wechat = new WechatDesk(new WechatApi("wechat-use", async (args) => ({ code: 0, stderr: "", stdout: JSON.stringify({ meta: {}, rows: args[0] === "history" ? wrote : [] }) }), (chat) => ({ expected_account: WX, resolved_wxid: chat }), 1), join(dir, "wechat"));
  wechat.main = desk;
  wechat.exec = desk.exec;
  desk.others.push(wechat);
});
afterEach(() => { desk.db.close(); wechat.db.close(); setSystemTime(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const round = async () => { await wechat.round(desk); await desk.attend(); await desk.tick(); desk.set("heartbeat", Date.now()); };
const cover = () => wechat.set("plan", { owner: WX, epoch: "e", allSince: 0, targets: { [ZHOU]: { scope: "person", name: "小周", chat: ZHOU, peer: ZHOU, since: NOON - 60_000 } }, excluded: [] });

test("not set up is still an error, and set up without Lark is healthy without a call to Lark", async () => {
  await expect(desk.attend()).rejects.toThrow();
  await expect(desk.tick()).rejects.toThrow();
  await expect(ask(desk, "claude-aaaa0001", "Go?")).rejects.toThrow("not set up");
  lark = [];
  desk.prepare();
  const generation = desk.get("generation");
  desk.prepare();
  expect(desk.get("generation")).toBe(generation);
  await round();
  expect(desk.status()).toMatchObject({ online: true, deaf: false });
  expect(desk.status().error).toBeFalsy();
  expect(wechat.plan().owner).toBe(WX);
  expect(lark).toEqual([]);
});

test("a WeChat chat that needs the user is told on the Mac, whose app is started for it", async () => {
  desk.prepare();
  cover();
  wrote = [{ server_id: 31, server_id_str: "31", create_time: NOON / 1000, display_text: "[图片]", message_kind: "image", sender_wxid: ZHOU, sender_is_self: false }];
  await round();
  expect(notices(desk)).toMatchObject([{ id: "chat:wechat:" + ZHOU, tier: "fault", to: "mac", title: "微信 小周" }]);
  expect(ran.some((c) => c.startsWith("open -g -j -b com.leeguooooo.shikigami.app"))).toBeTrue();
  expect(lark).toEqual([]);
});

test("a request waits on the Mac, its answer wakes the session, and one of the night comes in the morning", async () => {
  desk.prepare();
  expect(choice(desk).lark).toBeFalse();
  const a = await ask(desk, "claude-aaaa0001", "Restart the test server");
  expect(notices(desk)).toMatchObject([{ id: "ask:" + a.id, tier: "decide", to: "mac" }]);
  expect(openAsks(desk)[0]!.lark).toBeUndefined();
  decide(desk, a.id, "yes", "tab");
  await round();
  expect(ran.some((c) => c.startsWith("ocs dm") && c.includes("claude-aaaa0001") && c.includes(a.id))).toBeTrue();

  setSystemTime(NOON + 14 * 3_600_000); // two at night
  const b = await ask(desk, "shikigami", "小周 waits", Date.now(), undefined, { reply: { app: "wechat", chat: ZHOU, name: "小周" } });
  await pollAsks(desk);
  expect(notices(desk).some((n) => n.id === "ask:" + b.id)).toBeFalse();
  setSystemTime(NOON + 21 * 3_600_000);
  await pollAsks(desk);
  expect(notices(desk).some((n) => n.id === "ask:" + b.id)).toBeTrue();
  expect(lark).toEqual([]);
});

test("a reply that did not go out is said on the Mac", async () => {
  desk.prepare();
  cover();
  wechat.set("told:" + ZHOU, { words: "tomorrow", at: NOON, end: "failed" });
  await answers(desk);
  expect(notices(desk)).toMatchObject([{ tier: "fault", to: "mac", title: ZHOU }]);
  expect(lark).toEqual([]);
});

test("a free hand works, its summary stays on the Mac, and it lasts when Lark is connected later", async () => {
  desk.prepare();
  setFree(desk, true);
  note(desk, "claude-aaaa0001", "Changed a test setting", "Set it back");
  expect(isFree(desk)).toBeTrue();
  const later = NOON + 12 * 3_600_000;
  setSystemTime(later);
  await digest(desk, later);
  expect(notices(desk)).toMatchObject([{ id: "digest", tier: "fyi" }]);
  expect(active(desk)[0]!.did.every((d) => d.told)).toBeTrue();
  expect(lark).toEqual([]);

  cover();
  const a = await ask(desk, "claude-aaaa0001", "Delete the old table", Date.now(), undefined, { blocked: true });
  desk.set("alert:wechat:" + ZHOU, { name: "微信 小周", why: "review", id: "x", owner: desk.me() });
  signedIn = true;
  await desk.configure();
  expect(desk.plan().owner).toBe("ou_me");
  expect([isFree(desk), openAsks(desk).map((x) => x.id), Object.keys(wechat.plan().targets)]).toEqual([true, [a.id], [ZHOU]]);
  expect(desk.get<{ owner: string }>("alert:wechat:" + ZHOU)!.owner).toBe("ou_me");
});

test("once Lark was connected, a sign-in that ran out is a fault again", async () => {
  desk.prepare();
  signedIn = true;
  await desk.configure();
  signedIn = false;
  await expect(desk.attend()).rejects.toThrow();
  await expect(desk.tick()).rejects.toThrow();
});

test("removing it ends the coverage of the other apps", async () => {
  desk.prepare();
  await wechat.round(desk);
  cover();
  await desk.standDown();
  expect(wechat.plan().targets).toEqual({});
  expect(desk.isSetUp()).toBeFalse();
});

test("the tab shows what waits and the other apps, and nothing of Lark", async () => {
  desk.prepare();
  await wechat.round(desk);
  await ask(desk, "claude-aaaa0001", "Restart the test server");
  const links = { icon: () => undefined, pane: () => undefined, names: new Map<string, string>() };
  const text = screen(desk.status(), "zh", { ...links, bare: true }, [{ s: wechat.status(), links, app: "wechat" }]).text;
  expect(text).toContain("Restart the test server");
  expect(text).toContain("━━ 微信 ━━");
  expect(text).not.toContain("飞书");
  const then = { do: "free", on: true } as const, sure = await perform(desk, { do: "ask", name: "", then }, undefined);
  await perform(desk, then, sure);
  expect(isFree(desk)).toBeTrue();
  expect(lark).toEqual([]);
});

test("something to know does not start the app twice", async () => {
  desk.prepare();
  await tell(desk, "a", { tier: "fault", title: "a" });
  await tell(desk, "b", { tier: "fault", title: "b" });
  expect(alive(desk)).toBeFalse();
  expect(ran.filter((c) => c.startsWith("open "))).toHaveLength(1);
});

test("without a project the service works in the home folder", () => {
  expect(preparedIn("/", "/Users/me")).toBe("/Users/me");
  expect(loginItem(["x"], { cwd: preparedIn("/", "/Users/me"), path: "/bin", dir: dir })).toContain("<string>/Users/me</string>");
});
