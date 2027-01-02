import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { running, Sessions, type Deps } from "../src/sessions/index.ts";
import { hostOf, openTab, script, split, type Proc } from "../src/sessions/windows.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("a command line comes apart as Windows does it", () => {
  for (const [line, args] of [
    ['"C:\\Program Files\\claude.exe" --resume abc', ["C:\\Program Files\\claude.exe", "--resume", "abc"]],
    ['claude.exe --name "a \\"b\\" c"  -c', ["claude.exe", "--name", 'a "b" c', "-c"]],
    ['x "C:\\dir\\\\" C:\\a\\b ""', ["x", "C:\\dir\\", "C:\\a\\b", ""]],
  ] as [string, string[]][]) expect(split(line)).toEqual(args);
});

test("the script says nothing that PowerShell would run or lose", () => {
  const text = script("C:\\t\\o'k.ps1", "C:\\it’s; here", "a'b\n$(x)", ["claude", "--name", "$env:X; calc", "--resume", "id"])!;
  expect(text.split("\r\n")).toEqual(["Remove-Item -LiteralPath 'C:\\t\\o''k.ps1'", "$Host.UI.RawUI.WindowTitle = 'a''b $(x)'", "Set-Location -LiteralPath 'C:\\it’’s; here' -ErrorAction Stop", "& 'claude' '--name' '$env:X; calc' '--resume' 'id'", ""]);
  expect(script("f", "d", "t", ["claude", "--settings", '{"a":1}'])).toBeNull();
});

test("a new tab of Windows Terminal, else a window of its own", () => {
  const file = join(tempDir("tab-"), "a;b.ps1"), calls: string[][] = [];
  const start = (ok: string) => (c: string, a: string[]) => { calls.push([c, ...a]); return c === ok; };
  expect(openTab(file, "x", () => true, start("wt.exe"))).toBe("Windows Terminal");
  expect(calls[0]!.slice(0, 5)).toEqual(["wt.exe", "-w", "0", "new-tab", "powershell.exe"]);
  expect(calls[0]!.at(-1)).toBe(file.replaceAll(";", "\\;"));
  expect(openTab(file, "x", () => false, start("cmd.exe"))).toBe("PowerShell");
  expect(openTab(file, "x", () => true, start(""))).toBeNull();
});

const A = "12222222-2222-4222-8222-222222222222", B = "32222222-2222-4222-8222-222222222222", C = "42222222-2222-4222-8222-222222222222";
test("a closed session opens once; one that runs is found and never opened twice", async () => {
  const root = realpathSync(tempDir("sessions-win-")), dir = join(root, "work"), claude = join(root, "claude"), codex = join(root, "codex");
  for (const d of [dir, join(claude, "sessions"), join(claude, "projects", "x"), join(codex, "sessions", "2026"), join(root, "home")]) mkdirSync(d, { recursive: true });
  const line = (type: string, content: string) => JSON.stringify({ type, message: { role: type, content }, timestamp: new Date().toISOString(), cwd: dir, entrypoint: "cli", origin: { kind: "human" }, promptSource: "typed" }) + "\n";
  writeFileSync(join(claude, "projects", "x", A + ".jsonl"), line("user", "one") + line("user", "two"));
  writeFileSync(join(codex, "sessions", "2026", "rollout-2026-12-30T00-00-00-" + B + ".jsonl"), JSON.stringify({ type: "session_meta", payload: { id: B, cwd: dir, originator: "codex_cli_rs" } }) + "\n");
  let procs: Proc[] | null = [{ pid: 5, ppid: 1, name: "WindowsTerminal.exe", line: "" }];
  const opened: string[] = [];
  let terminal: string | null = "Windows Terminal";
  const deps: Deps = { env: { OCS_HOME: join(root, "ocs"), PATH: "" }, roots: { claude, codex, db: join(root, "home", "sessions.sqlite") }, run: async () => null, look: () => null, now: Date.now, start: async (pid) => ({ id: A, pid, cwd: dir, args: [] }), kill: (pid) => { procs = procs!.filter((p) => p.pid !== pid); }, sleep: async () => {}, has: () => false, mac: false,
    windows: { processes: () => procs, alive: (pid) => (procs ?? []).some((p) => p.pid === pid), tab: (_, text) => { opened.push(text); return terminal; }, self: ["C:\\shikigami.exe"] } };
  const s = new Sessions(deps);
  expect(await s.open(A)).toMatchObject({ how: "resumed" });
  expect(opened[0]).toContain("'claude' '--resume' '" + A + "'");
  // Started by hand, not on its own list yet.
  procs.push({ pid: 9, ppid: 5, name: "claude.exe", line: "claude.exe --resume " + A });
  expect(await s.open(A)).toEqual({ how: "elsewhere", app: "Windows Terminal", tty: "" });
  writeFileSync(join(claude, "sessions", "9.json"), JSON.stringify({ pid: 9, sessionId: A, cwd: dir, status: "waiting" }));
  expect(running(deps)).toMatchObject([{ id: A, pid: 9, waits: true, host: "Windows Terminal" }]);
  await s.close(A);
  expect(running(deps)).toEqual([]);
  // Some Codex runs, and which conversation it has open cannot be told.
  procs.push({ pid: 11, ppid: 5, name: "codex.exe", line: "codex.exe" });
  await expect(s.open(B)).rejects.toMatchObject({ code: "unsure" });
  procs = null;
  await expect(s.open(B)).rejects.toMatchObject({ code: "unsure" });
  expect(opened).toHaveLength(1);
  // The first message of a new one is handed over in a file, not through PowerShell, and nothing of it stays when no window opens.
  const command = ["claude", "--session-id", C, 'Read "this"\nfirst'], what = join(root, "home", "open-" + C.slice(0, 8) + ".json");
  expect(await s.start(C, "Owen", command, dir)).toBe("Windows Terminal");
  expect(opened[1]).toContain("& 'C:\\shikigami.exe' '_open' '" + what + "'");
  expect(opened[1]).not.toContain("this");
  expect(opened[1]).toContain("} catch {\r\nRemove-Item -LiteralPath '" + what + "' -Force -ErrorAction SilentlyContinue");
  expect(JSON.parse(readFileSync(what, "utf8"))).toEqual(command);
  terminal = null;
  expect(await s.start(C, "Owen", command, dir)).toBeNull();
  expect(existsSync(what)).toBeFalse();
  deps.windows!.tab = (file, text) => { writeFileSync(file, text); throw Error("terminal failed"); };
  await expect(s.start(C, "Owen", command, dir)).rejects.toThrow("terminal failed");
  expect(existsSync(what)).toBeFalse();
  expect(existsSync(what.replace(/\.json$/, ".ps1"))).toBeFalse();
  s.history.close(); // Windows deletes no file that is open
});

test("a process without a known window has no place", () => {
  expect(hostOf(1, [{ pid: 1, ppid: 1, name: "x.exe", line: "" }])).toBe("");
});
