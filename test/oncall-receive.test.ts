import { beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { enableAutostart, type AutostartPlan } from "../src/lan-autostart.ts";
import { receivePage, startsAtLogin } from "../src/platforms/oncall-receive.ts";
import { changeX, xSettings } from "../src/platforms/x/settings.ts";
import { platformAutostartPlan } from "../src/wake-cli.ts";
import { ocsHome } from "../src/store.ts";
import { pollerPath } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let dir: string, env: NodeJS.ProcessEnv, now: number, ran: string[][], code: number;
const page = () => receivePage(env, () => now, async (args) => { ran.push([...args]); return { code, stdout: "", stderr: "" }; });
const view = (p: ReturnType<typeof page>, ...apps: string[]) => p.view(apps) as any;
beforeEach(() => {
  dir = tempDir("receive-"); env = { SHIKIGAMI_HOME: dir, OCS_HOME: dir, HOME: dir, OCS_CLAUDE_SETTINGS_PATH: join(dir, "claude", "settings.json"), CODEX_HOME: join(dir, "codex") };
  now = 1_000_000; ran = []; code = 0;
});

test("each app says whether it is read from login on, and how often now", async () => {
  mkdirSync(dirname(pollerPath(env, "telegram")), { recursive: true });
  writeFileSync(pollerPath(env, "telegram"), JSON.stringify({ pid: process.pid, interval: 20, started: 1 }));
  const p = page(), got = view(p, "telegram", "slack").apps;
  expect(got.map((a: any) => [a.app, a.every])).toEqual([["telegram", 20], ["slack", undefined]]);
  let told = 0;
  p.changed = () => { told++; };
  expect(p.act("in-auto", "telegram", true)).toBeTrue();
  expect(view(p, "telegram").busy).toBe("telegram");
  expect(p.act("in-auto", "slack", true)).toBeFalse(); // one after the other
  await Bun.sleep(1);
  expect(ran).toEqual([["telegram", "autostart", "on"]]);
  expect(view(p, "telegram").busy).toBeUndefined();
  code = 1;
  p.act("in-auto", "telegram", false);
  await Bun.sleep(1);
  expect(view(p, "telegram").failed).toBe("telegram");
  expect(told).toBe(4);
  expect(p.act("in-auto", "../x", true)).toBeFalse();
});

test.skipIf(process.platform === "win32")("a login item that names the usual home is the same as one that leaves it out", () => {
  // Never the real folder of login items: the plan's path is only read here.
  const plan = platformAutostartPlan("lark", env, process.platform, dir) as AutostartPlan & { kind: "file" };
  expect(plan.path.startsWith(dir)).toBeTrue();
  enableAutostart({ ...plan, activate: undefined });
  expect(existsSync(plan.path)).toBeTrue();
  const { OCS_HOME: _none, ...bare } = env, home = { ...bare, OCS_HOME: ocsHome(bare) };
  enableAutostart({ ...(platformAutostartPlan("lark", home, process.platform, dir) as typeof plan), activate: undefined });
  expect(startsAtLogin("lark", bare, dir)).toBe("on");
  expect(startsAtLogin("lark", { ...env, OCS_HOME: join(dir, "other") }, dir)).toBe("stale");
  expect(startsAtLogin("slack", env, dir)).toBe("off");
});

test("X is turned on again only where it was on before, and comments are a switch", async () => {
  const p = page();
  expect(p.act("in-x", "x", true)).toBeFalse(); // which Chrome user?
  expect(p.act("in-x", "comments", true)).toBeTrue();
  expect(xSettings(env).comments).toBeTrue();
  changeX(env, (s) => { s.browser = "Work"; });
  expect(p.act("in-x", "x", true)).toBeTrue();
  await Bun.sleep(1);
  p.act("in-x", "x", false);
  await Bun.sleep(1);
  expect(ran).toEqual([["x", "on", "--browser", "Work"], ["x", "off"]]);
});

test("the hooks go in and out, and a file that cannot be read is left alone", () => {
  const claude = env.OCS_CLAUDE_SETTINGS_PATH!;
  mkdirSync(dirname(claude)); mkdirSync(env.CODEX_HOME!);
  writeFileSync(claude, JSON.stringify({ model: "x" }));
  const p = page(), hooks = () => view(p).hooks;
  expect(hooks()).toEqual([{ host: "claude", on: false }, { host: "codex", on: false }]);
  expect(p.act("in-hook", "claude", true)).toBeTrue();
  expect(hooks()[0]).toEqual({ host: "claude", on: true });
  expect(JSON.parse(readFileSync(claude, "utf8")).model).toBe("x");
  expect(p.act("in-hook", "claude", false)).toBeTrue();
  expect(JSON.parse(readFileSync(claude, "utf8"))).toEqual({ model: "x", hooks: {} });
  writeFileSync(claude, "{ broken");
  now += 60_001;
  expect(hooks()).toEqual([{ host: "codex", on: false }]);
  expect(p.act("in-hook", "claude", true)).toBeFalse();
  expect(readFileSync(claude, "utf8")).toBe("{ broken");
});
