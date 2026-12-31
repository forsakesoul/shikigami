// On-call is not Lark's alone: `shikigami oncall` is the command, and `shikigami lark oncall` goes on working.
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const home = () => tempDir("oncall-command-");
const run = (at: string, env: Record<string, string>, ...args: string[]) => {
  const p = Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), ...args], { env: { HOME: at, SHIKIGAMI_HOME: join(at, "s"), PATH: "/usr/bin:/bin", LANG: "en_US.UTF-8", CI: "1", ...env }, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};
test("both commands do the same, with flags too", () => {
  for (const args of [["help"], ["status"], ["board", "--json"], ["ask", "--help"]]) expect([args, run(home(), {}, "oncall", ...args)]).toEqual([args, run(home(), {}, "lark", "oncall", ...args)]);
  expect(run(home(), {}, "help").out).toContain("| oncall …");
});

test("a reply that the user agreed to is taken with --agreed at the end, in every app that has it", () => {
  const at = home(), put = (path: string, text: string, mode = 0o600) => { mkdirSync(dirname(join(at, path)), { recursive: true }); writeFileSync(join(at, path), text, { mode }); return join(at, path); };
  const says = (name: string, out: unknown) => put(name, "#!/bin/sh\necho '" + JSON.stringify(out) + "'\n", 0o755);
  const token = "xoxp-test";
  put("s/oncall/whatsapp/store/shikigami-linked", "");
  put(".config/shikigami/slack-account.json", JSON.stringify({ team: "T0001", user: "U0001", print: createHash("sha256").update(token).digest("hex").slice(0, 16) }));
  const env = {
    OCS_WECHAT_CLI: says("wechat-use", { rows: [] }), OCS_DWS_CLI: says("dws", { profiles: [{ isCurrent: true, corpId: "ding1", userId: "u1" }] }), OCS_WACLI_CLI: says("wacli", { success: true, data: {} }),
    OCS_SLACK_TOKEN_FILE: put(".config/shikigami/slack-token", token), OCS_TELEGRAM_SESSION_FILE: put(".config/shikigami/telegram.json", JSON.stringify({ apiId: 1, apiHash: "x", session: "y", user: "1" })),
  };
  for (const app of ["wechat", "dingtalk", "slack", "telegram", "whatsapp"]) {
    if (app === "wechat" && process.platform !== "darwin") continue; // wechat-use is only looked for there
    const say = (...more: string[]) => run(at, env, app, "oncall", "say", "wxid_lin0001", "好的，周五给你", ...more).err;
    // It got as far as looking for the session of that chat.
    for (const more of [[], ["--agreed"], ["--", "--agreed"]]) expect([app, more, say(...more)]).toEqual([app, more, expect.stringContaining("No on-call session for this chat")]);
    // These two read their own flags as well. What each does not take it answers with its own usage, before anything is read.
    // WeChat and WhatsApp are not connected here and say that first. Refused before it gets there, the flag would be named.
    const own = (usage: string) => (app === "wechat" || app === "whatsapp" ? expect.not.stringContaining("--") : expect.stringContaining(usage)), err = (...args: string[]) => run(at, env, app, "oncall", ...args).err;
    for (const flags of [["--days", "91"], ["--direct", "--limit=0"]]) expect([app, flags, err("style", "stats", ...flags)]).toEqual([app, flags, own(app + " oncall style samples|stats")]);
    expect([app, err("delegate", "suggest", "--all", "--chat", "Birds", "Lin")]).toEqual([app, own("delegate [suggest (--chat")]);
    expect([app, say("--agree")]).toEqual([app, expect.stringMatching(/say <chat> <text> .*\[--agreed\]/)]);
  }
}, 120_000);
