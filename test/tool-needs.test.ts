// Which feature needs which version of which tool, and how a tool gets there (#824). No real tool is run and nothing is installed.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { toolNews } from "../src/auto-update.ts";
import { checkTool, keepDeps, keepTools, ready, type KeepDeps } from "../src/keep-tools.ts";
import { LOCALES } from "../src/i18n.ts";
import { copySaid, lacks, least, NEEDS, shortSaid } from "../src/tool-needs.ts";
import { noteTools, shortTools, toolsDue, toolState } from "../src/tool-state.ts";
import { chooseAuto } from "../src/update-state.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();

const HOUR = 3_600_000;
const place = () => { const HOME = tempDir("tool-needs-"); mkdirSync(join(HOME, ".local", "bin"), { recursive: true }); return { HOME, SHIKIGAMI_HOME: HOME + "/.shikigami", XDG_CACHE_HOME: HOME + "/.cache", PATH: "/usr/bin:/bin" }; };
/** A computer with one memory-use. newest: what is published. */
function there(have = "0.15.0", newest = "0.16.0", over: Partial<KeepDeps> = {}) {
  const env = place(), x = { have, newest, now: 1e12, calls: [] as string[], code: 0, enabled: false, members: true, reason: "" };
  const bin = join(env.HOME, ".local", "bin", "memory-use");
  writeFileSync(bin, "#!/bin/sh\n"); chmodSync(bin, 0o755);
  const say = (out: object, code = 0) => ({ code, stdout: JSON.stringify(out), stderr: "" });
  const d: KeepDeps = {
    use: () => async (args) => {
      if (args[0] === "auto") return say({ config: { enabled: x.enabled }, members: x.members });
      if (args[0] === "status") return say({ clis: [{ name: "memory-use" }] });
      x.calls.push(args.join(" "));
      if (args.includes("--check")) return say({ items: [{ name: "memory-use", channel: "cli", status: "available", target: x.newest }] });
      if (x.code !== 0) return say({ items: [{ name: "memory-use", channel: "cli", status: "failed", reason: x.reason }] }, x.code);
      const before = x.have; x.have = x.newest;
      return say({ items: [{ name: "memory-use", channel: "cli", status: "updated", before, after: x.have }] });
    },
    bring: async () => false, now: () => x.now, wait: async (ms) => { x.now += ms; }, slop: async () => undefined, busy: () => false, quiet: 60_000,
    have: async (tool) => { if (tool !== "memory-use") return null; const s = (await import("../src/tool-state.ts")).toolAt(tool, env)!; noteTools(env, (n) => { n.have[tool] = { version: x.have, stamp: s.stamp }; }); return x.have; },
    ...over,
  };
  return { env, x, d, why: () => shortTools(env, x.now)[0]?.why, go: () => keepTools(env, d, true) };
}

test("no version of a tool is written down anywhere but in the table", async () => {
  // Pinned for their download with a checksum, or what is new in Shikigami itself.
  const own = new Set(["src/tool-needs.ts", "src/news.ts", "src/platforms/dingtalk/install.ts", "src/platforms/slack/official.ts", "src/platforms/whatsapp/install.ts", "src/mac-app.ts"]);
  const bad: string[] = [];
  for await (const f of new Bun.Glob("src/**/*.ts").scan(".")) {
    if (own.has(f.replaceAll("\\", "/"))) continue;
    readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      const code = line.replace(/(^|\s)\/\/.*$/, "").replace(/\/\*.*?\*\//g, "").replace(/^\s*(\/?\*).*$/, "");
      if (/(?<![\d.])\d+\.\d+\.\d+(?![\d.])/.test(code)) bad.push(f + ":" + (i + 1));
    });
  }
  expect(bad).toEqual([]);
});
test("the table says what stops, and how far a tool has to come, in four languages", () => {
  expect(lacks("memory-use", "0.14.0")).toEqual({ least: least("recordings"), stops: ["notes-import", "recordings"] });
  expect([lacks("memory-use", "9.0.0"), lacks("memory-use", "unknown")]).toEqual([undefined, undefined]);
  for (const l of LOCALES) for (const [f, n] of Object.entries(NEEDS)) for (const why of ["soon", "off", "unreleased", "failed", "busy"] as const) {
    const s = shortSaid({ tool: n.tool, have: "0.0.1", least: n.from, stops: [f as keyof typeof NEEDS], why, said: "disk full" }, l);
    for (const part of [n.tool, "0.0.1", n.from, n.what[l], "disk full"]) expect(s).toContain(part);
  }
});

test("after an update of Shikigami a tool that is too old is brought up at once, once", async () => {
  const t = there();
  expect(toolsDue(t.env, t.x.now)).toBe(true);
  await t.go();
  expect(t.x.have).toBe("0.16.0"); expect(t.why()).toBeUndefined();
  expect(toolState(t.env).renewed["memory-use"]).toEqual({ version: "0.16.0", at: t.x.now });
  expect(toolsDue(t.env, t.x.now)).toBe(false);
  noteTools(t.env, (s) => { s.by = "0.1.0"; });
  expect(toolsDue(t.env, t.x.now)).toBe(true);
});
test("with updates off nothing is installed, and it is said", async () => {
  for (const off of ["here", "by hand"]) {
    const t = there();
    if (off === "here") chooseAuto("off", t.env); else t.x.members = false;
    await t.go();
    expect([t.x.have, t.why(), t.x.calls]).toEqual(["0.15.0", "off", []]);
    expect(await ready("recordings", t.env, { d: t.d })).toMatchObject({ why: "off", have: "0.15.0", least: "0.16.0" });
    expect(t.x.calls).toEqual([]);
    expect(await ready("recordings", t.env, { d: t.d, asked: true })).toBeUndefined(); // pressed
    expect(t.x.have).toBe("0.16.0");
  }
});
test("who wants only what has proved itself gets a tool when it is needed, and not every day", async () => {
  const t = there();
  chooseAuto("steady", t.env);
  await keepTools(t.env, t.d); expect(t.x.have).toBe("0.16.0");
  t.x.newest = "0.17.0"; t.x.calls.length = 0;
  expect(await keepTools(t.env, t.d)).toBe("rests");
  expect(t.x.calls).toEqual([]);
});
test("a version that is not out yet is waited for, and not tried again and again", async () => {
  const t = there("0.15.0", "0.15.1");
  await t.go();
  expect([t.x.have, t.why(), t.x.calls]).toEqual(["0.15.0", "unreleased", ["upgrade memory-use --check --json"]]);
  await t.go(); expect(t.x.calls).toHaveLength(1);
  expect(toolsDue(t.env, t.x.now)).toBe(false);
  t.x.now += 7 * HOUR; t.x.newest = "0.16.0";
  expect(toolsDue(t.env, t.x.now)).toBe(true);
  await t.go(); expect(t.why()).toBeUndefined();
});
test("one that fails says why, and is tried three times a day at most", async () => {
  const t = there(); t.x.code = 2; t.x.reason = "disk full";
  let tries = 0;
  for (let h = 0; h < 24; h++) { t.x.calls.length = 0; await t.go(); tries += t.x.calls.filter((c) => !c.includes("--check")).length; t.x.now += HOUR; }
  expect(tries).toBe(3);
  expect(shortTools(t.env, t.x.now)[0]).toMatchObject({ why: "failed", said: "disk full" });
  t.x.code = 0; t.x.now += HOUR;
  await t.go(); expect(t.why()).toBeUndefined();
});
test("nobody is interrupted: while messages are read or sent it waits, and comes back soon", async () => {
  let busy = true;
  const t = there("0.15.0", "0.16.0", { busy: () => busy });
  await t.go();
  expect([t.x.have, t.why(), t.x.calls]).toEqual(["0.15.0", "busy", []]);
  busy = false; t.x.now += 11 * 60_000;
  expect(toolsDue(t.env, t.x.now)).toBe(true);
  await t.go(); expect(t.x.have).toBe("0.16.0");
});
test("a feature that finds its tool too old has it updated and goes on; a missing one is not said to be old", async () => {
  const t = there();
  expect(await ready("recordings", t.env, { d: t.d })).toBeUndefined();
  expect(t.x.have).toBe("0.16.0");
  expect(await ready("mailbox", t.env, { d: t.d })).toBeUndefined();
});
test("a small script in front of the program does not hide that it was updated", async () => {
  const t = there(), at = join(t.env.HOME, "version");
  writeFileSync(at, "0.15.0");
  writeFileSync(join(t.env.HOME, ".local", "bin", "memory-use"), "#!/bin/sh\necho memory-use $(cat " + at + ")\n");
  const use = t.d.use(1)!, d = { ...t.d, have: keepDeps(t.env).have, use: () => async (args: readonly string[]) => { const r = await use([...args]); writeFileSync(at, t.x.have); return r; } };
  expect(await d.have("memory-use")).toBe("0.15.0");
  expect(await ready("recordings", t.env, { d })).toBeUndefined();
  expect(await d.have("memory-use")).toBe("0.16.0");
});
test("what came of a press is kept", async () => {
  const t = there("0.15.0", "0.15.0");
  await t.d.have("memory-use");
  await checkTool("memory-use", t.env, null, t.d); expect(t.why()).toBe("unreleased");
  t.x.newest = "0.16.0";
  await checkTool("memory-use", t.env, { items: [{ name: "memory-use", channel: "cli", status: "failed", reason: "no space" }] }, t.d);
  expect(shortTools(t.env, t.x.now)[0]).toMatchObject({ why: "failed", said: "no space" });
});

test("a skill that an update left alone is kept in mind until it is replaced", async () => {
  const env = place(), d = there().d, skill = (status: string, reason?: string) => ({ items: [{ name: "ocs", channel: "skill", status, reason }, { name: "ocs", channel: "cli", status: "current" }] });
  const names = () => Object.keys(toolState(env).copies);
  await checkTool("ocs", env, skill("manual", "local copy differs from known owner baseline; preserved"), d); expect(names()).toEqual(["ocs"]);
  await checkTool("ocs", env, { items: [{ name: "ocs", channel: "cli", status: "updated", before: "0.0.1", after: "0.0.2" }] }, d); expect(names()).toEqual(["ocs"]);
  await checkTool("ocs", env, skill("updated"), d); expect(names()).toEqual([]);
  for (const l of LOCALES) expect(copySaid("ocs", l)).toContain("ocs");
});

test("only a session that used the tool before it was updated is told to read its skill again, once", () => {
  const env = { ...place(), CLAUDE_CODE_SESSION_ID: "made-up" }, dir = join(env.XDG_CACHE_HOME, "shikigami", "sessions");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, createHash("sha256").update("made-up").digest("hex").slice(0, 24)), JSON.stringify({ since: "0.1.0", used: [], told: [] }));
  const run = (command: string, now: number) => toolNews(env, command, "en", now);
  const renew = (tool: string, at: number) => noteTools(env, (s) => { s.renewed[tool] = { version: "9.0.0", at }; });
  renew("mail-use", 5);
  expect(run("cd /tmp && chrome-use open https://example.com", 10)).toBe("");
  expect(run("mail-use email list", 11)).toBe(""); // it read the new one
  renew("chrome-use", 20);
  expect(run("echo chrome-user", 21)).toBe("");
  expect(run("chrome-use snapshot", 22)).toContain("chrome-use 9.0.0");
  expect(run("chrome-use snapshot", 23)).toBe("");
});

test("site sign-in checks an installed Bitwarden alongside Chrome without installing an absent manager", async () => {
  const t = there();
  chooseAuto("off", t.env);
  let vault: string | null = "0.12.9";
  const d: KeepDeps = { ...t.d, have: async tool => tool === "bitwarden-use" ? vault : tool === "chrome-use" ? "1.7.13" : null };
  const check = (manager = "bitwarden") => ready("site-signin", { ...t.env, AGENT_BROWSER_AUTO_LOGIN: manager }, { d });
  expect(await check()).toMatchObject({ tool: "bitwarden-use", least: "0.13.0", why: "off" });
  expect(await check("1password")).toBeUndefined();
  vault = null;
  expect(await check()).toBeUndefined();
  vault = "0.13.0";
  expect(await check()).toBeUndefined();
  expect(t.x.calls).toEqual([]);
});

test("the OCS version with idle notice suppression is required even if inbox delivery works", () => {
  const missing = lacks("ocs", "0.9.63");
  expect(missing?.stops).toContain("idle-after-result");
  expect(missing?.stops).not.toContain("session-inbox");
  expect(lacks("ocs", "0.9.64")?.stops ?? []).not.toContain("idle-after-result");
  for (const lang of LOCALES) expect(shortSaid({ tool: "ocs", have: "0.9.63", why: "off", ...missing! }, lang)).toContain("0.9.64");
});
