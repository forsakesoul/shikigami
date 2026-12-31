import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aiFound, appFound, checkup } from "../src/platforms/oncall-checkup.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const cli = join(import.meta.dir, "../src/cli.ts");
/** The command on a home of its own, where every program hangs. */
function run(...args: string[]) {
  const root = tempDir("checkup-"), bin = join(root, "bin");
  mkdirSync(bin);
  for (const name of ["wechat-use", "dws", "lark-cli", "claude", "codex"]) writeFileSync(join(bin, name), "#!/bin/sh\nexec /bin/sleep 60\n", { mode: 0o755 });
  return Bun.spawn([process.execPath, cli, ...args], { stdin: "pipe", stdout: "pipe", stderr: "ignore", env: { PATH: bin + ":/usr/bin:/bin", OCS_WECHAT_CLI: join(bin, "wechat-use"), HOME: root, SHIKIGAMI_HOME: join(root, "s"), OCS_HOME: join(root, "o") } });
}
const parsed = (text: string) => text.trim().split("\n").map((x) => JSON.parse(x));

test("what is used or hangs gets a line, and nothing that another program said", () => {
  expect(appFound({ app: "wechat", connected: false, state: "unclear", how: "private", silent: true })).toEqual({ what: "app", name: "wechat", state: "mute" });
  expect(appFound({ app: "slack", connected: false, state: "missing" })).toBeUndefined();
  expect(appFound({ app: "dingtalk", connected: true, state: "ready", unclear: true, how: "private" })).toEqual({ what: "app", name: "dingtalk", state: "unclear" });
  expect(aiFound([], {})).toEqual({ what: "ai", state: "none" });
});

test("an AI that hangs hides none of the others", async () => {
  const said: object[] = [];
  await checkup((f) => said.push(f), { updates: () => true, ask: async () => { throw Error("no"); }, apps: async (told) => told({ app: "lark", connected: true, state: "ready" }) });
  expect(said).toHaveLength(3);
  expect(said).toContainEqual({ what: "update", state: "running" });
  expect(said).toContainEqual({ what: "app", name: "lark", state: "ready" });
  expect(said).toContainEqual({ what: "ai", state: "mute" });
});

test("the command ends in time though every program hangs", async () => {
  const p = run("_checkup"), at = Date.now(), all = parsed(await new Response(p.stdout).text());
  expect(await p.exited).toBe(0);
  expect(Date.now() - at).toBeLessThan(25_000);
  expect(all).toContainEqual({ what: "data", state: "ok" });
  if (process.platform === "darwin") expect(all).toContainEqual({ what: "app", name: "wechat", state: "mute" });
}, 40_000);

test("the App is told each step before the first answer, and a skipped app is left out", async () => {
  const steps = async (...args: string[]) => {
    const p = run("lark", "oncall", "app", ...args), out: string[] = [];
    let rest = "";
    for await (const x of p.stdout) { rest += new TextDecoder().decode(x); if (rest.includes('"ready"')) break; }
    p.kill();
    for (const m of parsed(rest.slice(0, rest.lastIndexOf("}") + 1))) if (m.event === "step") out.push(m.step);
    return out;
  };
  expect(await steps()).toEqual(["data", "wechat", "dingtalk", "slack", "whatsapp", "telegram", "ready"]);
  expect(await steps("skip", "wechat,slack")).toEqual(["data", "dingtalk", "whatsapp", "telegram", "ready"]);
}, 40_000);

test("agy is ready without a manual choice", () => {
  expect(aiFound([{ id: "agy", name: "Antigravity CLI", ready: true }], { HOME: tempDir("no-choice-") }).state).toBe("ready");
});
