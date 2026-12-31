import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { Silent } from "../src/platforms/look.ts";
import { standings, type Standing } from "../src/platforms/oncall-apps.ts";
import { dingtalkDesk } from "../src/platforms/oncall-dingtalk.ts";
import { WechatApi } from "../src/platforms/oncall-wechat.ts";
import { whatsappDesk } from "../src/platforms/oncall-whatsapp.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let dir: string, main: Desk;
beforeEach(() => { dir = tempDir("look-"); main = new Desk(new OncallApi(), join(dir, "oncall")); });
afterEach(() => { main.db.close(); });
/** A program that prints this. */
const program = (name: string, prints: string, code = 0): string => { const at = join(dir, name); writeFileSync(at, "#!/bin/sh\ncat <<'END'\n" + prints + "\nEND\nexit " + code + "\n", { mode: 0o755 }); return at; };

test("an app whose program hangs says so in its own row, and the others are known at once", async () => {
  const told: string[] = [], hang = () => new Promise<Standing>(() => {}), ready = async (): Promise<Standing> => ({ state: "ready" });
  const all = standings(main, { wechat: hang, slack: ready, lark: ready }, (s) => told.push(s.app), 200);
  await Bun.sleep(50);
  expect(told.sort()).toEqual(["lark", "slack"]);
  const [wechat, slack] = await all;
  expect(wechat).toMatchObject({ app: "wechat", state: "unclear", how: expect.stringContaining("does not answer") });
  expect(slack).toEqual({ app: "slack", connected: false, state: "ready" });
  // One that answered before keeps its state, and still says it.
  expect((await standings(main, { slack: hang }, undefined, 20))[0]).toMatchObject({ state: "ready", unclear: true, how: expect.stringContaining("Slack") });
  expect((await standings(main, { slack: ready }))[0]).toEqual({ app: "slack", connected: false, state: "ready" });
});

test("a program that was given up on is told from one that is signed out", async () => {
  const api = new WechatApi("wechat-use", async () => ({ code: null, stdout: "", stderr: "" }));
  expect(await api.signedInAs().catch((e) => e)).toBeInstanceOf(Silent);
  const out = new WechatApi(program("wechat-use", '{"error":"offline","error_code":"WXS-TARGET-OFFLINE"}', 1));
  expect(await out.signedInAs().catch((e) => e)).toMatchObject({ closed: true });
});

test("asked beside everything else, each program names the same account", async () => {
  const wechat = new WechatApi(program("wechat-use", '{"expected_account":"wxid_example1"}'));
  expect([await wechat.signedInAs(), wechat.identity()]).toEqual(["wxid_example1", "wxid_example1"]);

  const lark = new OncallApi();
  lark.bin = program("lark-cli", '{"identities":{"user":{"openId":"ou_example","status":"ready"}}}');
  expect([await lark.signedInAs(), lark.identity()]).toEqual(["ou_example", "ou_example"]);

  const env = { ...process.env, SHIKIGAMI_HOME: dir, OCS_DWS_CLI: program("dws", '{"profiles":[{"isCurrent":true,"corpId":"corp","userId":"me"}]}'), OCS_WACLI_CLI: program("wacli", '{"success":true,"data":{"authenticated":true,"linked_jid":"15550100:3@s.whatsapp.net"},"error":null}') };
  const ding = dingtalkDesk(env)!;
  expect([await ding.api.signedInAs(), ding.api.identity()]).toEqual(["corp:me", "corp:me"]);
  mkdirSync(join(dir, "oncall", "whatsapp", "store"), { recursive: true });
  writeFileSync(join(dir, "oncall", "whatsapp", "store", "shikigami-linked"), "");
  const whats = whatsappDesk(env);
  expect(await whats.api.signedInAs()).toBe(whats.api.identity());
  ding.db.close(); whats.db.close();
});
