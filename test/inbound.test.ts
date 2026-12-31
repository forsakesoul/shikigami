// Whether messages may go straight into Claude sessions is the user's to say, once (#645).
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { letIn, letsIn, offerInbound } from "../src/platforms/lark/inbound.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { all, decide, letGo, noticeText, openAsks, pollAsks, yesAtOnce } from "../src/platforms/lark/oncall-ask.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { answerable } from "../src/platforms/own-chat.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me";
let desk: Desk, ran: string[][], before: string | undefined;
beforeEach(() => {
  before = process.env.OCS_HOME;
  process.env.OCS_HOME = tempDir("inbound-ocs-");
  const api = new OncallApi(ME);
  api.identity = () => ME; api.self = async () => []; api.get = async () => ({ items: [], message_id: "om_x" }) as never;
  desk = new Desk(api, tempDir("inbound-"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "zh");
  desk.present = async () => true;
  ran = [];
  desk.exec = async (...c) => { ran.push(c); return ""; };
});
afterEach(() => { desk.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const doctor = () => ran.filter((c) => c[0] === "ocs" && c[1] === "doctor");
const offer = () => offerInbound(desk, Date.now(), () => false);

test("asked once; nothing is changed before a yes, and after a no never", async () => {
  expect(await offer()).toBeTrue();
  expect(await offer()).toBeTrue();
  const [a, ...more] = openAsks(desk);
  expect(more).toEqual([]);
  await pollAsks(desk);
  expect(doctor()).toEqual([]);
  expect(decide(desk, a!.id, "no", "tab")).toBeTrue();
  await pollAsks(desk); await pollAsks(desk);
  expect(doctor()).toEqual([]);
  expect(await offer()).toBeFalse();
  expect(openAsks(desk)).toEqual([]);
});

test("a yes runs it once, no session is told, and the user hears what came of it", async () => {
  await offer();
  decide(desk, openAsks(desk)[0]!.id, "yes", "tab");
  await letIn(desk, Date.now(), () => true);
  await pollAsks(desk); await pollAsks(desk);
  expect(doctor()).toEqual([["ocs", "doctor", "--accept-messages"]]);
  expect(ran.some((c) => c[1] === "dm")).toBeFalse();
  expect(notices(desk).find((n) => n.title.startsWith("已改好"))!.text).toContain("重启后才生效");
});

test("a yes after which the setting is not there is not called done", async () => {
  await offer();
  decide(desk, openAsks(desk)[0]!.id, "yes", "tab");
  await letIn(desk, Date.now(), () => false);
  expect(notices(desk).some((n) => n.title.includes("没有改成"))).toBeTrue();
  expect(notices(desk).some((n) => n.title.startsWith("已改好"))).toBeFalse();
});

test("only the user's own yes on the card: not somebody else's, not a button of the notification, not a word in a chat, not a free hand", async () => {
  await offer();
  const a = openAsks(desk)[0]!;
  expect(yesAtOnce(a)).toBeFalse();
  expect(answerable(a)).toBeFalse();
  expect(decide(desk, a.id, "yes", "lark", undefined, Date.now(), false, { who: "delegate", id: "ou_other" })).toBeFalse();
  letGo(desk, true);
  expect(all(desk).find((x) => x.id === a.id)!.state).toBe("open");
  expect(noticeText(a, "x", "zh").title).toBe("让 Claude 会话直接收消息吗？");
  expect(a.text.split("\n")[0]).toBe("让 Claude 会话直接收消息吗？"); // the app shows only the text
  decide(desk, a.id, "words", "lark", "先别动");
  await pollAsks(desk);
  expect(doctor()).toEqual([]);
});

test("not asked where the setting is there already, or on-call is not set up", async () => {
  expect(await offerInbound(desk, Date.now(), () => true)).toBeFalse();
  const home = tempDir("inbound-home-");
  expect(letsIn(home)).toBeFalse();
  mkdirSync(join(home, ".claude"));
  writeFileSync(join(home, ".claude", "settings.json"), '{"crossSessionInbound":"accept"}');
  expect(letsIn(home)).toBeTrue();
  expect(homedir()).not.toBe(home);
});
