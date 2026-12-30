// Going to the terminal of Orca that a session runs in, with an Orca that is made up.
import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { running, Sessions, type Deps } from "../src/sessions/index.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

const U = (n: number) => n + "0000000-0000-4000-8000-000000000000", CLI = "/Applications/Orca.app/Contents/Resources/bin/orca";
const term = (n: number, more: object = {}) => ({ handle: "term_" + n, tabId: "tab-" + n, leafId: "leaf-" + n, connected: true, ...more });
const marks = (n: number) => "TERM_PROGRAM=Orca ORCA_PANE_KEY=tab-" + n + ":leaf-" + n;
let root: string, ps: Record<number, string>, calls: string[][], terminals: object[] | null, navigated: unknown, deps: Deps;
const session = (pid: number, env: string, tty = "ttys001") => {
  writeFileSync(join(root, "claude", "sessions", pid + ".json"), JSON.stringify({ pid, sessionId: U(pid), cwd: root, status: "idle", entrypoint: "cli" }));
  writeFileSync(join(root, "claude", "projects", "x", U(pid) + ".jsonl"), JSON.stringify({ type: "user", uuid: "u" + pid, sessionId: U(pid), cwd: root, timestamp: new Date().toISOString(), entrypoint: "cli", origin: { kind: "human" }, message: { role: "user", content: "hello" } }) + "\n");
  ps[pid] = "77 " + tty + " claude " + env;
};
beforeEach(() => {
  root = realpathSync(tempDir("orca-")); ps = {}; calls = []; terminals = [term(1), term(2)]; navigated = true;
  for (const d of ["sessions", "projects/x"]) mkdirSync(join(root, "claude", d), { recursive: true });
  deps = {
    env: { OCS_HOME: join(root, "ocs") }, roots: { claude: join(root, "claude"), codex: join(root, "codex"), db: join(root, "home", "sessions.sqlite") }, now: Date.now, mac: true, has: (p) => p === "rex", sleep: async () => {},
    start: async () => null, kill: () => {}, orca: () => CLI,
    look: (_, ...args) => (args.includes("-p") ? args.at(-1)!.split(",").map(Number) : Object.keys(ps).map(Number)).filter((p) => ps[p]).map((p) => p + " " + ps[p]).join("\n"),
    run: async (...c) => {
      calls.push(c);
      if (c[0] !== CLI) return "";
      if (c[2] === "list") return terminals === null ? null : JSON.stringify({ ok: true, result: { terminals } });
      return JSON.stringify({ ok: true, result: { focus: { handle: c[4], navigated } } });
    },
  };
});
const switched = () => calls.filter((c) => c[2] === "switch").map((c) => c[4]);

test("two sessions in one directory: each goes to its own terminal, and none is started", async () => {
  session(1, marks(1)); session(2, marks(2), "ttys002");
  const s = new Sessions(deps);
  s.readAll();
  terminals = [term(1), term(2, { tabId: "tab-9" })]; // moved to another tab
  expect(await s.open(U(2))).toEqual({ how: "shown" });
  expect(await s.open(U(1))).toEqual({ how: "shown" });
  expect(switched()).toEqual(["term_2", "term_1"]);
  expect(calls.at(-1)).toEqual(["/usr/bin/open", "-a", "Orca"]);
  expect(calls.every((c) => c[0] === "/usr/bin/open" || (c[1] === "terminal" && ["list", "switch"].includes(c[2]!)))).toBeTrue();
});

test("closed there, not running, or not confirmed: it says where it is and opens nothing", async () => {
  session(1, marks(1));
  const s = new Sessions(deps), at = { how: "elsewhere" as const, app: "Orca", tty: "ttys001" };
  s.readAll();
  for (const t of [null, [], [term(2)], [term(1, { connected: false })], [term(1, { orphaned: true })], [term(1), term(1, { handle: "term_9" })]]) {
    terminals = t; calls = [];
    expect(await s.open(U(1))).toEqual(at);
    expect(calls.at(-1)).toEqual(["/usr/bin/open", "-a", "Orca"]);
    expect(switched()).toEqual([]);
  }
  terminals = [term(1)];
  for (const n of [false, undefined]) { navigated = n; expect(await s.open(U(1))).toEqual(at); }
  deps.orca = () => undefined; calls = [];
  expect(await s.open(U(1))).toEqual(at);
  expect(calls).toHaveLength(1);
});

test("Rex, tmux and other terminals stay as they were, also when they were opened from Orca", () => {
  session(1, marks(1)); session(2, marks(2) + " REX_BLOCK=block:11111111-1111-4111-8111-111111111111"); session(3, marks(3) + " TMUX=/tmp/t,1,0 TMUX_PANE=%3"); session(4, marks(4) + " TERM_PROGRAM=iTerm.app"); session(5, "TERM_PROGRAM=Orca");
  expect(running(deps).sort((a, b) => a.pid - b.pid).map((r) => [r.pid, r.orca, r.host])).toEqual([[1, "leaf-1", "Orca"], [2, undefined, "Orca"], [3, undefined, "tmux"], [4, undefined, "iTerm"], [5, undefined, "Orca"]]);
});
