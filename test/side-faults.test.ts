// Nothing goes wrong silently in WeChat, DingTalk and Slack, for somebody who has never connected Lark.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ChatApp } from "../src/i18n.ts";
import { Notices } from "../src/platforms/lark/oncall-notices.ts";
import { digest, note as noteStep, setFree } from "../src/platforms/lark/oncall-mandate.ts";
import { notices, tell } from "../src/platforms/lark/notify.ts";
import { tellOrphans } from "../src/platforms/lark/orphans.ts";
import { handoverPrompt } from "../src/platforms/lark/oncall-session.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { CHATS, sayTrouble, stopWaiting, TROUBLE_MS, withoutClosed } from "../src/platforms/side-faults.ts";
import { readState, updateState, type Watch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const SIDES = Object.keys(CHATS) as Exclude<ChatApp, "lark">[], NOW = new Date(2026, 11, 30, 12).getTime(), OWNER = "claude-aaaa0001";
const before = process.env.OCS_HOME;
/** Two chats and a message, as each app writes their ids. */
const IDS: Record<typeof SIDES[number], [string, string, string]> = { wechat: ["wxid_zhou1", "wxid_lin01", "1000000001"], dingtalk: ["cidZhou0123456789==", "cidLin0123456789==", "msg0000001"], slack: ["D0123ABCD", "D0123ABCE", "D0123ABCD/1712345678.123456"], telegram: ["700000001", "700000002", "700000001/42"], whatsapp: ["15550100001@s.whatsapp.net", "15550100002@s.whatsapp.net", "15550100001@s.whatsapp.net/3EB0A1B2"] };
let main: Desk;
beforeEach(() => {
  setSystemTime(NOW);
  process.env.OCS_HOME = tempDir("faults-ocs-");
  main = new Desk(undefined, tempDir("faults-main-"));
  main.api.identity = () => { throw Error("Lark was asked"); };
  main.set("locale", "en");
  main.exec = async () => "";
  main.present = async () => true;
  main.prepare();
});
afterEach(() => { setSystemTime(); main.db.close(); if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });
const sideDesk = (app: typeof SIDES[number]) => { const dir = join(tempDir("faults-side-"), app); mkdirSync(dir, { recursive: true }); const d = new Desk(undefined, dir) as Desk & { app: typeof app }; (d as any).app = app; main.others.push(d); return d; };
const watch = (app: typeof SIDES[number], chat: string, owner = OWNER) => ({ id: IDS[app][2], chat, owner, as: "user", created: NOW, expires: NOW + 3_600_000, p2p: true, replies: [] }) as unknown as Watch;

for (const app of SIDES) {
  const [c1, c2, m2] = IDS[app];
  test(app + ": an answer for a closed session is told, and on-call may see to the chat", async () => {
    updateState(process.env, CHATS[app], (s) => {
      s.watches = [watch(app, c1), watch(app, c2, "claude-bbbb0002")];
      s.orphans = { [c1]: { owner: OWNER, name: "Zhou", from: "p1", p2p: true, since: NOW - 120_000, items: [{ id: m2, at: NOW - 120_000, position: 1 }] } } as any;
    });
    expect(withoutClosed(readState(process.env, CHATS[app])).watches.map((w) => w.chat)).toEqual([c2]);
    const told = () => tellOrphans(process.env, "en", NOW, { at: { app, P: CHATS[app] }, tell: (t, a) => tell(main, t, a, NOW), clear: () => {}, title: async () => null, log: () => {} });
    await told(); await told();
    const all = notices(main);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ tier: "fault", open: { chat: c1, app }, who: app + ":p1" });
    expect(all[0]!.text).toContain("Nobody has seen");
    expect(all[0]!.text).not.toContain("take over what"); // only Lark has that
  });
  test(app + ": stop following takes the watches of that chat away", () => {
    updateState(process.env, CHATS[app], (s) => { s.watches = [watch(app, c1), watch(app, c2)]; });
    expect(stopWaiting(app, c1)).toBeTrue();
    expect(stopWaiting(app, c1)).toBeFalse();
    expect(readState(process.env, CHATS[app]).watches.map((w) => w.chat)).toEqual([c2]);
  });
  test(app + ": an app that cannot be read is said once, whatever the reason", async () => {
    const d = sideDesk(app), key = "alert:" + app + ":login";
    d.set("error", "exit 7");
    sayTrouble(d, main, NOW - TROUBLE_MS + 1_000, "en", NOW);
    expect(main.get(key) ?? null).toBeNull();
    sayTrouble(d, main, NOW - TROUBLE_MS, "en", NOW);
    expect(main.get<{ text: string }>(key)!.text).toContain("could not be read for 10 min");
    await main.alerts();
    expect(notices(main)[0]).toMatchObject({ tier: "fault", open: { page: "home" } });
    sayTrouble(d, main, NOW - TROUBLE_MS, "en", NOW);
    expect(main.get(key) ?? null).toBeNull();
    d.db.close();
  });
  test(app + ": a session is not told to do what cannot be done there", () => {
    for (const lang of ["zh", "en"] as const) {
      const p = handoverPrompt("c1", "Zhou", lang, "shikigami", app), lark = handoverPrompt("oc_1", "Zhou", lang, "shikigami", "lark");
      expect(p).not.toMatch(/图片存到|Keep images/);
      expect(lark).toMatch(/图片存到|Keep images/);
      expect(p).toContain("oncall followup add");
      expect(lark).toContain("oncall followup add");
      expect(p).not.toContain("\n\n-");
    }
  });
}

const show = (lark: boolean) => {
  const said: any[] = [];
  if (lark) main.set("plan", { owner: "ou_me", epoch: "e", allSince: 0, targets: {}, excluded: [] });
  const n = new Notices(main, { now: () => NOW, say: (m) => said.push(m), locked: async () => false, here: async () => true, stopped: () => false, name: (o) => o, person: () => undefined, face: () => undefined, locale: () => "en" });
  n.on = true;
  return { n, said, shown: () => said.filter((m) => m.event === "notify").map((m) => m.notice) };
};
test("a fault that macOS refuses to show comes on the island, where there is no Lark for it", async () => {
  const { n, shown } = show(false);
  await tell(main, "WeChat is signed out", { id: "f1", tier: "fault", title: "WeChat" }, NOW);
  await n.look();
  expect(shown()).toHaveLength(1);
  expect(shown()[0].island).toBeUndefined();
  n.told("f1", "denied");
  await n.look();
  expect(shown()).toHaveLength(2);
  expect(shown()[1]).toMatchObject({ id: "f1", island: true });
  n.told("f1", "island");
  await n.look();
  expect(shown()).toHaveLength(2);
  await tell(main, "Another", { id: "f2", tier: "fault", title: "Another" }, NOW);
  await n.look();
  expect(shown()[2]).toMatchObject({ id: "f2", island: true });
});
test("with Lark a refused notification still goes there, and not on the island", async () => {
  const { n, shown } = show(true);
  await tell(main, "WeChat is signed out", { id: "f1", tier: "fault", title: "WeChat" }, NOW);
  await n.look();
  n.told("f1", "denied");
  await n.look();
  expect(shown()).toHaveLength(1);
  expect(notices(main)[0]).toMatchObject({ failed: "denied" });
});
test("the summary says how much was done; what it was is in the app", async () => {
  setFree(main, true);
  noteStep(main, OWNER, "Restarted the test server", "start the old one again");
  await digest(main, Date.now() + 86_400_000);
  expect(notices(main).find((x) => x.id === "digest")).toMatchObject({ title: "Shikigami", text: expect.stringContaining("did 1 thing by themselves") });
  expect(JSON.stringify(notices(main))).not.toContain("Restarted");
});
