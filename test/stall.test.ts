// #631: the poller stood still for minutes, and nobody was told.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { exec } from "../src/platforms/lark/oncall-jump.ts";
import { gapLine, gapOf, LateNote, leave, leftBy, Progress, STILL_MS, type At } from "../src/stall.ts";
import { hangs, pollerPath, registerWatch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const before = process.env.OCS_HOME;
beforeEach(() => { process.env.OCS_HOME = tempDir("stall-ocs-"); mkdirSync(dirname(pollerPath(process.env)), { recursive: true }); });
afterEach(() => { if (before === undefined) delete process.env.OCS_HOME; else process.env.OCS_HOME = before; });

test("a step that never comes back is noticed after a minute, one with a longer limit of its own only after that", async () => {
  let now = 1_000_000;
  const record: At = {}, p = new Progress(record, () => {}, () => now);
  p.step("reading the chats");
  now += STILL_MS; expect(p.stuck()).toBeUndefined();
  now += 1; expect(p.stuck()).toContain("reading the chats");
  let end = () => {};
  const long = p.during("handing a message to ocs", 100_000, () => new Promise<void>((r) => { end = r; }));
  now += 99_000; expect(p.stuck()).toBeUndefined();
  now += 2_000; expect(p.stuck()).toBe("reading the chats (handing a message to ocs), nothing for 101 s");
  end(); await long; expect(p.stuck()).toBeUndefined();
  p.rest(40_000); now += 40_000 + STILL_MS; expect(p.stuck()).toBeUndefined();
  now += 3_600_000; p.woke(); expect(p.stuck()).toBeUndefined(); // the computer slept
});

test("from outside: overdue counts, also when calls failed before, and a poller of an older version is judged as before", () => {
  const now = Date.now(), record = (more: object) => writeFileSync(pollerPath(process.env), JSON.stringify({ pid: process.pid, started: now - 3_600_000, lastPoll: now - 60_000, ...more }));
  record({ due: now + 1_000 }); expect(hangs()).toBeFalse();
  record({ due: now - 60_000 }); expect(hangs()).toBeTrue();
  record({ due: now - 60_000, failing: now - 90_000 }); expect(hangs()).toBeTrue();
  record({}); expect(hangs()).toBeFalse();
});

test("a gap is told once to each session, below its first wake", () => {
  const to = new Date(2026, 11, 31, 14, 17).getTime(), from = to - 15 * 60_000, late = new LateNote("en");
  expect([gapOf(to - 60_000, to), gapOf(undefined, to), gapOf(to - 3 * 86_400_000, to)]).toEqual([undefined, undefined, undefined]);
  expect(late.add("claude-a", "x", to)).toBe("x");
  late.after(gapOf(from, to)); late.after(gapOf(from, to + 2_000));
  expect(late.add("claude-a", "x", to + 5_000)).toBe("x\n" + gapLine({ from, to: to + 2_000 }, "en"));
  expect(late.add("claude-A", "y", to + 6_000)).toBe("y");
  expect(late.add("claude-b", "z", to + 6_000)).toContain("from 14:02 to 14:17");
  expect(late.add("claude-c", "z", to + 3_600_000)).toBe("z");
  expect(gapLine({ from, to }, "zh")).toContain("从 14:02 到 14:17 没有读消息");
});

test("what a poller leaves behind is read once by the next", () => {
  const path = pollerPath(process.env), now = Date.now(), record = { pid: 2 ** 30, started: now - 900_000, lastPoll: now - 600_000, at: "reading the chats" };
  writeFileSync(path, JSON.stringify(record));
  leave(path, record.lastPoll, now);
  expect(existsSync(path)).toBeFalse();
  expect(leftBy(path)).toMatchObject({ at: "reading the chats" });
  expect(leftBy(path)).toBeUndefined();
  writeFileSync(path, JSON.stringify(record));
  leave(path, now - 5_000, now); // an ordinary stop
  expect(leftBy(path)).toBeUndefined();
});

test.skipIf(process.platform === "win32")("exec does not wait for what the program left running", async () => {
  const began = Date.now();
  expect(await exec("sh", "-c", "sleep 8 & echo hi")).toBe("hi\n");
  expect(Date.now() - began).toBeLessThan(4_000);
  const long = "x".repeat(300_000);
  writeFileSync(join(process.env.OCS_HOME!, "long"), long);
  expect(await exec("cat", join(process.env.OCS_HOME!, "long"))).toBe(long);
});

test.skipIf(process.platform === "win32")("told to stop in the middle of a round it says what it was at; the next one says how the last ended", async () => {
  const dir = tempDir("stall-cli-"), cli = join(dir, "lark-cli"), path = pollerPath(process.env);
  // Answers who is signed in; then every call takes long.
  writeFileSync(cli, '#!/bin/sh\n[ -e "' + dir + '/slow" ] && exec sleep 25\nexit 1\n', { mode: 0o755 });
  registerWatch({ id: "om_0123456789abcdef0123456789abcdef", chat: "oc_0123456789abcdef0123456789abcdef", as: "user", owner: "claude-aaaa0001", ttlMs: 3_600_000, chatWide: false, once: false }, process.env);
  writeFileSync(path, JSON.stringify({ pid: 2 ** 30, started: Date.now() - 900_000, lastPoll: Date.now() - 600_000, at: "reading the chats", since: Date.now() - 590_000 }));
  writeFileSync(join(dir, "slow"), "");
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "..", "src", "cli.ts"), "lark", "serve", "--interval", "5"], { env: { ...process.env, OCS_LARK_CLI: cli }, stdout: "pipe", stderr: "ignore" });
  let at: At = {};
  for (let i = 0; i < 100 && at.due === undefined; i++) { await Bun.sleep(100); try { const r = JSON.parse(readFileSync(path, "utf8")); if (r.pid === child.pid) at = r; } catch { /* not yet */ } }
  expect(at.due).toBeGreaterThan(Date.now());
  const told = Date.now();
  child.kill("SIGTERM");
  const out = await new Response(child.stdout).text();
  await child.exited;
  expect(Date.now() - told).toBeLessThan(5_000); // launchd kills after five seconds
  expect(out).toContain("did not end by itself: last full round");
  expect(out).toContain("it was at: reading the chats since");
  expect(out).toContain("told to stop, and the round is not over");
  expect(out).toContain("poller stopped");
  expect(existsSync(path + ".lock")).toBeFalse();
});
