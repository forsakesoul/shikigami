// On-call beside the Mac app: when it starts through the app, and when it starts again. The app and the clock are made up.
import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type AppDeps, heldSince, holdApp, launcher, noteByApp, startByApp, tryAppAgain, usableApp, watchApp, watchHeld } from "../src/platforms/lark/by-app.ts";
import { rexArgs } from "../src/platforms/lark/oncall-jump.ts";
import { BY_APP, rexInstead } from "../src/platforms/lark/rex-later.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";

autoCleanupTempDirs();
const MIN = 60_000;
let notes: Map<string, unknown>, at: number, app: string | null, file: string, busy: boolean, there: boolean, d: AppDeps;
const desk = { get: <T>(k: string) => notes.get(k) as T | undefined, set: (k: string, v: unknown) => { notes.set(k, v); } };
beforeEach(() => { notes = new Map(); at = 10 * 60 * MIN; app = "/x/Shikigami"; file = "1"; busy = false; there = true; d = { now: () => at, launcher: () => app, stamp: () => file, busy: () => busy, there: () => there }; });

test("nobody at the Mac: on-call does not change over until somebody is back, as macOS may ask something", () => {
  notes.set("by", null); there = false;
  const due = watchApp(desk, d), look = (ms = 5000) => { at += ms; return due(); };
  expect([usableApp(desk, d), look(), look(MIN), look(60 * MIN)]).toEqual([null, false, false, false]);
  there = true;
  expect([look(), look(MIN)]).toEqual([false, true]);
});

test("once it has worked with the app, on-call starts with it again whoever is there; after it stood still, somebody has to be there", () => {
  notes.set("by", "app"); notes.set("round", null); there = false;
  noteByApp(desk);
  expect(usableApp(desk, d)).toBeNull(); // its first round has not ended
  notes.set("round", 1);
  expect(usableApp(desk, d)).toBe("/x/Shikigami"); // from before this was noted
  noteByApp(desk);
  notes.set("by", null); notes.set("round", null);
  expect(usableApp(desk, d)).toBe("/x/Shikigami");
  holdApp(desk, at); at += 61 * MIN;
  expect(usableApp(desk, d)).toBeNull();
  tryAppAgain(desk);
  expect(usableApp(desk, d)).toBeNull();
  there = true;
  expect(usableApp(desk, d)).toBe("/x/Shikigami");
});

test("on-call in a tab moves to the app in a quiet moment, and stays in its tab without the app", () => {
  notes.set("by", null);
  const due = watchApp(desk, d), look = (ms = 5000) => { at += ms; return due(); };
  app = null; expect([look(), look(MIN), look(MIN)]).toEqual([false, false, false]);
  app = "/x/Shikigami"; busy = true;
  expect([look(), look(MIN), look(MIN)]).toEqual([false, false, false]); // a reply is being written
  busy = false; expect(look()).toBe(true);
});

test("a new version of the app starts on-call again once nothing is being written, and nothing else does", () => {
  notes.set("by", "app"); notes.set("appStamp", "1");
  const due = watchApp(desk, d), look = (ms = 5000) => { at += ms; return due(); };
  expect([look(), look(10 * MIN)]).toEqual([false, false]);
  file = "2"; expect(look()).toBe(false);
  file = "3"; expect(look(MIN)).toBe(false); // still being copied
  busy = true; expect(look(MIN)).toBe(false);
  busy = false; expect(look()).toBe(true);
  file = "1"; expect(look()).toBe(false);
  busy = true; app = null; look(); // the app was removed while a draft never ends
  expect([look(60 * MIN), look(61 * MIN)]).toEqual([false, true]);
});

test("an app with which on-call does not come up is left alone for an hour", async () => {
  expect(usableApp(desk, d)).toBe("/x/Shikigami");
  notes.set("appFailed", at);
  expect(usableApp(desk, d)).toBeNull();
  at += 61 * MIN;
  expect(usableApp(desk, d)).toBe("/x/Shikigami");
});

test("the app goes before Rex, and Rex is not blamed for it", async () => {
  const r = { now: () => at, mine: () => true, rex: () => "/x/rex", answers: async () => true, busy: () => false, app: () => app };
  expect(await rexInstead(desk, r)).toBe(BY_APP);
  expect([notes.get("supervisor"), notes.get("rexFailed")]).toEqual([process.pid, undefined]);
  app = null;
  expect(await rexInstead(desk, r)).toBe("/x/rex");
});

test.if(process.platform === "darwin")("the app's program gets its word, on-call's settings and a log, and goes on by itself", async () => {
  const dir = tempDir("by-app-start-"), bin = join(dir, "app"), log = join(dir, "error.log");
  writeFileSync(bin, '#!/bin/sh\necho "$1 $SHIKIGAMI_STARTED_BY $SHIKIGAMI_HOME [$XPC_SERVICE_NAME] $(ps -o pgid= -p $$ | tr -d " ") $$" >&2\nexit 4\n', { mode: 0o755 });
  const p = await startByApp(desk, bin, log, { PATH: "/usr/bin:/bin", SHIKIGAMI_HOME: "/h", XPC_SERVICE_NAME: "x" });
  let code: number | undefined;
  for (let i = 0; i < 200 && code === undefined; i++) { await Bun.sleep(25); code = p!.ended(); }
  expect(code).toBe(4);
  const [word, by, home, item, group, pid] = readFileSync(log, "utf8").trim().split(" ");
  expect([word, by, home, item, group]).toEqual(["-oncall", "app", "/h", "[]", pid!]);
  expect(notes.get("appStamp")).not.toBe("");
  expect(await startByApp(desk, join(dir, "gone"), log, {})).toBeNull();
});

test.if(process.platform === "darwin")("only an app that says so is asked to start on-call", () => {
  const dir = join(tempDir("by-app-"), "Shikigami.app"), plist = join(dir, "Contents", "Info.plist");
  mkdirSync(join(dir, "Contents"), { recursive: true });
  const say = (inside: string) => writeFileSync(plist, '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>' + inside + "</dict></plist>");
  say("<key>CFBundleName</key><string>Shikigami</string>");
  expect(launcher(dir)).toBeNull();
  say("<key>ShikigamiStartsOnCall</key><true/><key>CFBundleName</key><string>Shikigami</string>");
  expect(launcher(dir)).toBe(join(dir, "Contents", "MacOS", "Shikigami"));
});

test("looking for a tab does not start Rex, opening one may", () => {
  expect(rexArgs(["block", "inspect", "b", "--json"])).toEqual(["block", "inspect", "b", "--json", "--autostart=false"]);
  expect(rexArgs(["window", "rename", "w", "--", "a name"])).toEqual(["window", "rename", "w", "--autostart=false", "--", "a name"]);
  expect(rexArgs(["run", "--json", "--", "claude"])).toEqual(["run", "--json", "--", "claude"]);
});

test("on-call that stands still with the app goes on without it, and the app is tried again later and later", () => {
  notes.set("by", "app"); notes.set("round", null);
  const held = watchHeld(desk, 3);
  expect([held(true), held(true), held(true), held(true)]).toEqual([false, false, false, true]); // no first round
  notes.set("round", 1);
  for (let beat = 0; beat < 9; beat++) { notes.set("heartbeat", beat); expect(held(true)).toBe(false); }
  expect([held(true), held(true), held(true)]).toEqual([false, false, true]); // its heart stopped
  expect([held(false), held(true), held(true)]).toEqual([false, false, false]); // it ended by itself
  for (const hours of [1, 6, 24, 24]) {
    holdApp(desk, at);
    expect([usableApp(desk, d), notes.get("by"), heldSince(desk)]).toEqual([null, null, at]);
    at += (hours * 60 - 1) * MIN; expect(usableApp(desk, d)).toBeNull();
    at += 2 * MIN; expect(usableApp(desk, d)).toBe("/x/Shikigami");
  }
  expect([held(true), held(true), held(true), held(true)]).toEqual([false, false, false, false]); // in its tab this is not looked at
  holdApp(desk, at); tryAppAgain(desk); // the user has allowed it
  expect([usableApp(desk, d), heldSince(desk)]).toEqual(["/x/Shikigami", undefined]);
});
