// Going to the pane of herdr that a session runs in, with a herdr that is made up. Its answers are those of 0.9.5.
import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { herdrOf, herdrWindow, showInHerdr } from "../src/sessions/herdr.ts";
import { running, Sessions, type Deps } from "../src/sessions/index.ts";
import { rexBlockOf } from "../src/platforms/lark/tabs.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp.ts";
autoCleanupTempDirs();

const U = (n: number) => n + "0000000-0000-4000-8000-000000000000", B = (n: number) => "block:" + n + "1111111-1111-4111-8111-111111111111";
const BIN = "/opt/homebrew/bin/herdr", SOCK = "/Users/x/.config/herdr/herdr.sock";
const marks = (n: number) => `TERM_PROGRAM=herdr REX_BLOCK=${B(9)} HERDR_SOCKET_PATH=${SOCK} HERDR_BIN_PATH=${BIN} HERDR_TAB_ID=w1:t${n} HERDR_PANE_ID=w1:p${n}`;
// The server is 50, 60 and 70 are its windows, 80 is a window of another server.
const window = (pid: number, end: string) => ["p" + pid, "f4", "d0xc" + pid, "n->" + end];
const server = (pid: number, socket: string, ...ends: string[]) => ["p" + pid, "f3", "d0xa" + pid, "n" + socket, "f4", "d0xb" + pid, "n" + socket.replace(".sock", "-client.sock"), ...ends.flatMap((d) => ["f9", "d" + d, "n" + socket.replace(".sock", "-client.sock")])];
let root: string, ps: Record<number, string>, calls: string[][], lsof: string[] | null, version: string, agents: string[], panes: Record<string, string>, deps: Deps;
const session = (pid: number, env: string, tty = "ttys001") => {
  writeFileSync(join(root, "claude", "sessions", pid + ".json"), JSON.stringify({ pid, sessionId: U(pid), cwd: root, status: "idle", entrypoint: "cli" }));
  writeFileSync(join(root, "claude", "projects", "x", U(pid) + ".jsonl"), JSON.stringify({ type: "user", uuid: "u" + pid, sessionId: U(pid), cwd: root, timestamp: new Date().toISOString(), entrypoint: "cli", origin: { kind: "human" }, message: { role: "user", content: "hello" } }) + "\n");
  ps[pid] = "77 " + tty + " claude " + env;
};
beforeEach(() => {
  root = realpathSync(tempDir("herdr-")); ps = {}; calls = []; version = "0.9.5"; agents = ["w1:p1", "w1:p2"]; panes = { "w1:p1": "w1:t1", "w1:p2": "w1:t2" };
  for (const d of ["sessions", "projects/x"]) mkdirSync(join(root, "claude", d), { recursive: true });
  lsof = [...window(60, "0x60"), ...server(50, SOCK, "0x60"), ...window(80, "0x80"), ...server(51, "/Users/x/.config/herdr/sessions/b/herdr.sock", "0x80")];
  ps[60] = "1 ttys060 herdr TERM_PROGRAM=rex REX_BLOCK=" + B(6); ps[80] = "1 ttys080 herdr TERM_PROGRAM=rex REX_BLOCK=" + B(8);
  deps = {
    env: { OCS_HOME: join(root, "ocs") }, roots: { claude: join(root, "claude"), codex: join(root, "codex"), db: join(root, "home", "sessions.sqlite") }, now: Date.now, mac: true, has: (p) => p === "rex", sleep: async () => {},
    start: async () => null, kill: () => {},
    look: (program, ...args) => {
      if (program.endsWith("lsof")) return args.includes("herdr") ? lsof?.join("\n") ?? null : "";
      const pids = (args.includes("-p") ? args.at(-1)!.split(",").map(Number) : Object.keys(ps).map(Number)).filter((p) => ps[p]);
      return pids.map((p) => (args.includes("tty=,command=") ? ps[p]!.replace(/^\d+ /, "") : p + " " + ps[p]) + "\n").join("");
    },
    run: async (...c) => {
      calls.push(c);
      if (c[0] === "rex") return c[1] === "block" ? JSON.stringify({ session_id: "s", block: { window_id: "w" + c[3] } }) : c[1] === "client" ? null : "";
      if (c[0] !== "/usr/bin/env") return "";
      expect(c.slice(1, 3)).toEqual(["HERDR_SOCKET_PATH=" + SOCK, BIN]);
      const [what, does, on] = c.slice(3) as [string, string, string];
      if (what === "status") return JSON.stringify({ server: { status: "running", version } });
      if (what === "agent") return agents.includes(on) ? "" : null;
      if (what === "pane") return panes[on] ? JSON.stringify({ result: { pane: { pane_id: on, tab_id: panes[on] } } }) : null;
      return what === "tab" && does === "focus" ? "" : null;
    },
  };
});
const inHerdr = () => calls.filter((c) => c[0] === "/usr/bin/env" && c[4] === "focus").map((c) => c.slice(3).join(" "));
const inRex = () => calls.filter((c) => c[0] === "rex" && c[1] === "window").map((c) => c[3]);
const open = (n: number) => { const s = new Sessions(deps); s.readAll(); return s.open(U(n)); };

test("two sessions in one herdr: each goes to its pane, in the tab of Rex that shows herdr now", async () => {
  session(1, marks(1)); session(2, marks(2), "ttys002");
  expect(running(deps).map((r) => [r.host, r.block, r.herdr?.pane]).sort()).toEqual([["herdr", undefined, "w1:p1"], ["herdr", undefined, "w1:p2"]]);
  expect(await open(2)).toEqual({ how: "shown" });
  expect([inHerdr(), inRex()]).toEqual([["agent focus w1:p2"], ["w" + B(6)]]);
  expect(calls.at(-1)).toEqual(["/usr/bin/open", "-a", "Rex"]);
  calls = [];
  expect(await open(1)).toEqual({ how: "shown" });
  expect(inHerdr()).toEqual(["agent focus w1:p1"]);
});
test("an AI that herdr does not recognise: its tab, also after the pane was moved to another one", async () => {
  session(1, marks(1)); agents = []; panes["w1:p1"] = "w2:t7";
  expect(await open(1)).toEqual({ how: "shown" });
  expect(inHerdr()).toEqual(["agent focus w1:p1", "tab focus w2:t7"]);
});
test("older than 0.9.1, a closed pane or changed commands: the window comes to the front, and it says where the session is", async () => {
  session(1, marks(1));
  const at = { how: "elsewhere" as const, app: "herdr", tty: "ttys001" };
  for (const v of ["0.8.2", "0.9.0", ""]) {
    version = v; calls = [];
    expect(await open(1)).toEqual(at);
    expect([inHerdr(), inRex()]).toEqual([[], ["w" + B(6)]]);
  }
  version = "1.0.0"; agents = []; panes = {}; calls = [];
  expect(await open(1)).toEqual(at);
  expect(inRex()).toEqual(["w" + B(6)]);
});
test("no window shows it, or that cannot be told: no other tab comes up instead", async () => {
  session(1, marks(1));
  for (const l of [null, server(50, SOCK), [...window(80, "0x80"), ...server(51, "/tmp/other.sock", "0x80")]]) {
    lsof = l; calls = [];
    expect(await open(1)).toEqual({ how: "elsewhere", app: "herdr", tty: "ttys001" });
    expect(inRex()).toEqual([]);
  }
});
test("herdr in a terminal other than Rex, and two windows of it", async () => {
  session(1, marks(1));
  lsof = [...window(60, "0x60"), ...window(70, "0x70"), ...server(50, SOCK, "0x60", "0x70")];
  ps[70] = "1 ttys070 herdr TERM_PROGRAM=iTerm.app";
  expect(herdrWindow(SOCK, deps.look)).toBe(70);
  const run = deps.run;
  deps.run = async (...c) => { const out = await run(...c); return c[0]!.endsWith("osascript") ? "shown\n" : out; };
  expect(await open(1)).toEqual({ how: "shown" });
  expect(inRex()).toEqual([]);
  expect(calls.some((c) => c[0]!.endsWith("osascript") && c.some((x) => x.includes("ttys070")))).toBeTrue();
});
test("what was only opened from herdr is not in it", async () => {
  session(1, marks(1) + " TERM_PROGRAM=rex REX_BLOCK=" + B(1)); session(2, marks(2) + " TERM_PROGRAM=tmux TMUX=/tmp/t,1,0 TMUX_PANE=%3");
  expect(running(deps).sort((a, b) => a.pid - b.pid).map((r) => [r.host, r.block, r.herdr, r.tmux?.pane])).toEqual([["Rex", B(1), undefined, undefined], ["tmux", undefined, undefined, "%3"]]);
  expect(herdrOf((n) => ({ TERM_PROGRAM: "herdr", HERDR_SOCKET_PATH: SOCK, HERDR_PANE_ID: "--help" })[n])).toBeUndefined();
  expect(await showInHerdr({ bin: BIN, socket: SOCK, pane: "x" }, async () => "not json")).toBeFalse();
});
test("the call desk does not take the tab that herdr was started in for the session's own", async () => {
  // macOS does not show the environment of its own programs.
  const child = (env: Record<string, string>) => Bun.spawn([process.execPath, "-e", "await Bun.sleep(20_000)"], { env });
  const a = child({ TERM_PROGRAM: "rex", REX_BLOCK: B(1) }), b = child({ TERM_PROGRAM: "herdr", REX_BLOCK: B(1) });
  try { await Bun.sleep(300); expect([rexBlockOf(a.pid), rexBlockOf(b.pid)]).toEqual([B(1), null]); } finally { a.kill(); b.kill(); }
});
