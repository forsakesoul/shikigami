// A typed "@name" that mentions nobody is stopped before it goes out. Made-up people; nothing was tried with a real account.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { ChatApp } from "../src/i18n.ts";
import { say } from "../src/platforms/lark/oncall-session.ts";
import { gate } from "../src/platforms/oncall-gate.ts";
import { plainAt } from "../src/platforms/plain-at.ts";
import { CHATS } from "../src/platforms/side-faults.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();
const kept = { SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME, OCS_HOME: process.env.OCS_HOME };
beforeEach(() => { process.env.SHIKIGAMI_HOME = tempDir("at-home-"); process.env.OCS_HOME = tempDir("at-ocs-"); });
afterEach(() => { for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });

test("which @ is only text", () => {
  for (const [text, at] of [["@小周 收到", "@小周"], ["麻烦@小周，看下", "@小周"], ["＠Kim: done", "@Kim"], ["@所有人 开会", "@所有人"]] as const) expect(plainAt("wechat", text)).toBe(at);
  for (const text of ["kim@example.com", "npm i @types/node", "npm i @my-tools/pkg", "npm i @foo.bar/pkg", "https://example.com/@kim", "<@U0FAKEKIM1> done", "at 5 @ the office", "logo@2x.png", "123456@chatroom"]) expect(plainAt("slack", text)).toBeUndefined();
  expect(plainAt("telegram", "＠kim_made_up done")).toBe("@kim_made_up");
  expect([plainAt("telegram", "@kim_made_up done"), plainAt("telegram", "@小周 done")]).toEqual([undefined, "@小周"]);
});

const TO: Record<Exclude<ChatApp, "lark">, { group: string[]; person: string[] }> = {
  wechat: { group: ["--wxid", "123456@chatroom"], person: ["--wxid", "wxid_zhou1"] },
  dingtalk: { group: ["--group", "cidTeam0123456789=="], person: ["--group", "cidZhou0123456789=="] },
  slack: { group: ["--channel", "C0FAKETEAM"], person: ["--user", "U0FAKEZHOU"] },
  telegram: { group: ["--chat", "-1001234567890"], person: ["--chat", "700000001"] },
  whatsapp: { group: ["--chat", "120363000000000001@g.us"], person: ["--chat", "15550100001@s.whatsapp.net"] },
};
for (const app of Object.keys(TO) as (keyof typeof TO)[]) test(app + ": in a group it does not go out, unless the user wants exactly this; a direct chat is left alone", async () => {
  let calls = 0;
  const run: CliRun = async (a) => {
    calls++;
    const all = a.join(" ");
    return { code: 0, stderr: "", stdout: JSON.stringify(app === "wechat" ? { resolved_wxid: a[a.indexOf("--wxid") + 1] } : app === "dingtalk" ? { result: { conversationInfo: { singleChat: all.includes("cidZhou") } } } : { ok: true, channel: { id: "D0FAKEZHOU" }, kind: all.includes("-100") ? "group" : "user" }) };
  };
  const go = (to: string[], text: string, more: object = {}) => gate({ P: CHATS[app], lang: "en", run, kind: "send", args: [...to, "--text", text], owner: "claude-aaaa0001", me: async () => [], ...more });
  expect(await go(TO[app].group, "The build is out, Kim")).toBeUndefined();
  expect(calls).toBe(0);
  const no = await go(TO[app].group, "@小周 the build is out");
  expect(no).toContain("@小周");
  expect(no).toContain("--now");
  expect(await go(TO[app].group, "@小周 the build is out", { now: true })).toBeUndefined();
  expect(await go(TO[app].person, "@小周 the build is out")).toBeUndefined();
  if (app === "wechat") expect(await go([...TO.wechat.group, "--mention", "wxid_zhou1"], "@小周 the build is out")).toBeUndefined();
});

test("on-call's say: the same in a group, not with a real mention, after the user's yes or in a direct chat", async () => {
  const sent: string[] = [], group = "123456@chatroom", person = "wxid_zhou1", store = new Map<string, unknown>([["locale", "en"], ["session:" + group, {}], ["session:" + person, {}]]);
  const desk = { app: "wechat", db: { query: () => ({ all: () => [] }), transaction: (f: () => void) => ({ immediate: f }) }, get: (k: string) => store.get(k), set: (k: string, v: unknown) => { store.set(k, v); }, plan: () => ({ owner: "me", targets: { [person]: { scope: "person" }, [group]: { scope: "group" } } }), rooms: () => [], whyShut: () => undefined, vet: async () => undefined,
    api: { identity: () => "me", say: async (_c: string, t: string) => { sent.push(t); }, mention: async (_c: string, t: string) => { sent.push("real " + t); } } } as never;
  await expect(say(desk, group, "@Kim done")).rejects.toThrow("only text here");
  expect(sent).toEqual([]);
  await say(desk, person, "@Kim done");
  await say(desk, group, "@Kim done", true);
  await say(desk, group, "@Kim done", false, "wxid_zhou1");
  expect(sent).toEqual(["@Kim done", "@Kim done", "real @Kim done"]);
});
