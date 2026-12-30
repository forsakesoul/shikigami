// Nobody needs Lark. The main commands and the App's state, for somebody who has neither Lark nor lark-cli: with no chat app at
// all, and with another one. A new feature that sends them to Lark, or says that nothing is set up, fails here.
// Add a new command to COMMANDS. Do not loosen `wrong` to make it pass.
import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHAT_APPS } from "../src/i18n.ts";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { ask, openAsks } from "../src/platforms/lark/oncall-ask.ts";
import { answer, switchCommand } from "../src/platforms/oncall-any.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { slackDesk } from "../src/platforms/oncall-slack.ts";
import { whatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const COMMANDS = ["oncall help", "oncall status", "oncall 状态", "oncall apps", "oncall board --json", "oncall know", "oncall know heard", "oncall know heard Tomas", "oncall know heard in slack off", "oncall memory", "oncall followup", "oncall followup list", "oncall away", "oncall leave", "oncall trial", "oncall trusted",
  "oncall delegate", "oncall mandate", "oncall asked", "oncall answer", "oncall pause", "oncall resume", "oncall 接管 小林", "oncall 交还 小林", "oncall take back", "sessions", "mail status", "front status", "recall", "recall login", "recall --json", "help"];
const dead = "http://127.0.0.1:9"; // no request leaves this computer
type Only = "slack" | "whatsapp";
function person(app?: Only) {
  const home = tempDir("everyone-"), dir = join(home, "s", "oncall"), conf = join(home, ".config", "shikigami");
  mkdirSync(dir, { recursive: true });
  const api = new OncallApi();
  api.identity = () => { throw Error("Sign in to Lark"); };
  const desk = new Desk(api, dir);
  desk.prepare();
  desk.db.close();
  const wacli = join(home, "wacli");
  if (app === "whatsapp") {
    const store = join(home, "s", "oncall", "whatsapp", "store");
    mkdirSync(store, { recursive: true });
    for (const f of ["session.db", "shikigami-linked"]) writeFileSync(join(store, f), "");
    // Signed in, and nothing else can be read.
    writeFileSync(wacli, '#!/bin/sh\ncase "$*" in *"auth status"*) echo \'{"success":true,"data":{"authenticated":true,"linked_jid":"15550100009@s.whatsapp.net"},"error":null}\';; *) echo \'{"success":false,"data":null,"error":"offline"}\' >&2; exit 1;; esac\n');
    chmodSync(wacli, 0o755);
  }
  if (app === "slack") {
    const token = "xoxp-0000000000-made-up";
    mkdirSync(conf, { recursive: true });
    writeFileSync(join(conf, "slack-token"), token + "\n", { mode: 0o600 });
    writeFileSync(join(conf, "slack-account.json"), JSON.stringify({ team: "T01", user: "U0ME00001", teamName: "Otter", name: "me", print: createHash("sha256").update(token).digest("hex").slice(0, 16) }), { mode: 0o600 });
  }
  const env = { HOME: home, SHIKIGAMI_HOME: join(home, "s"), OCS_HOME: join(home, "ocs"), OCS_LARK_CLI: join(home, "none"), OCS_DWS_CLI: join(home, "none"), OCS_WACLI_CLI: wacli, PATH: "/usr/bin:/bin", SHIKIGAMI_LANG: "en", CI: "1", HTTPS_PROXY: dead, https_proxy: dead };
  return { home, env, dir };
}
const shell = async (env: Record<string, string>, line: string) => {
  const p = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), ...line.split(" ")], { env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return out + err;
};
/** Sent to Lark without another way beside it, or told that nothing is set up. */
const wrong = (text: string): boolean => /not set up|没有开通|未开通/i.test(text) || (/oncall install|lark-cli|install lark|sign in to lark|先装飞书/i.test(text) && !text.includes("shikigami slack connect"));

for (const app of [undefined, "slack", "whatsapp"] as const) test("the commands lead on with " + (app ? app + " alone" : "no chat app"), async () => {
  const { env } = person(app), bad: string[] = [];
  for (const line of COMMANDS) {
    const text = await shell(env, line);
    // The help is about every app. It is read as a whole elsewhere.
    if (!/help$/.test(line) && (wrong(text) || (app && /No chat app is connected/.test(text)))) bad.push(line + ": " + text.slice(0, 300));
  }
  expect(bad).toEqual([]);
}, 120_000);

const own = process.env.OCS_HOME;
afterEach(() => { if (own === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = own; });
for (const app of ["slack", "whatsapp"] as const) test("the App shows every page's state with " + app + " alone, and pauses, goes on and takes an answer", async () => {
  const { env, dir } = person(app);
  process.env.OCS_HOME = env.OCS_HOME;
  const api = new OncallApi();
  api.identity = () => { throw Error("Sign in to Lark"); };
  const main = new Desk(api, dir), side = app === "slack" ? slackDesk(env, (async () => { throw Error("offline"); }) as unknown as typeof fetch) : whatsappDesk(env);
  main.others.push(side);
  side.ready();
  main.set("heartbeat", Date.now()); main.set("lastPoll", Date.now());
  const s = new AppSession(main, { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); }, apps: async () => [{ app: "lark", state: "missing" }, { app, state: "ready" }] });
  await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: PROTOCOL, people: true, apps: CHAT_APPS }));
  await s.lookAtApps();
  const state = s.state() as { fault: string; apps: { app: string; connected: boolean }[] };
  expect(state.fault).toBe("");
  expect(state.apps.find((a) => a.app === app)).toMatchObject({ connected: true });
  expect(wrong(JSON.stringify({ ...state, apps: [] }))).toBeFalse();
  side.set("plan", { ...side.plan()!, allSince: 1 }); // with nobody covered there is nothing to pause
  expect((await switchCommand(main, "pause", "en", {})).ok).toBeTrue();
  expect(side.get<{ all?: boolean } | null>("paused")).toBeTruthy();
  expect((await switchCommand(main, "resume", "en", {})).ok).toBeTrue();
  expect(side.get<{ all?: boolean } | null>("paused")).toBeFalsy();
  const a = await ask(main, "claude-aaaa0001", "Rename the draft page", Date.now());
  answer(main, [a.id], "en", { person: true, running: true, ask: () => "y", say: () => {} });
  expect(openAsks(main)).toEqual([]);
  main.db.close(); side.db.close();
});
