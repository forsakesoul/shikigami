// A session for a chat must not wait at "do you trust this folder" while nobody is there.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { choose } from "../src/ai.ts";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { deskDir } from "../src/platforms/lark/desk.ts";
import { notices, raise } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Exec } from "../src/platforms/lark/oncall-jump.ts";
import { sessionFor, setProject } from "../src/platforms/lark/oncall-session.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { keptArgs } from "../src/platforms/lark/reopen.ts";
import { lookAtDoors, roomFor, trusted, unconfirmed } from "../src/platforms/lark/room.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const config = join(homedir(), ".claude.json"), claude = join(homedir(), ".local", "bin", "claude"), OURS = deskDir(process.env);
let n = 0;
/** The user said yes in these folders. */
const trust = (...dirs: string[]) => writeFileSync(config, JSON.stringify({ n: "x".repeat(++n), projects: Object.fromEntries(dirs.map((d) => [d, { hasTrustDialogAccepted: true }])) }));
const had = existsSync(claude);
beforeEach(() => { rmSync(join(process.env.SHIKIGAMI_HOME!, "oncall", "ai.json"), { force: true }); trust(); if (!had) { mkdirSync(dirname(claude), { recursive: true }); writeFileSync(claude, ""); chmodSync(claude, 0o755); } });
afterEach(() => { rmSync(join(process.env.SHIKIGAMI_HOME!, "oncall", "ai.json"), { force: true }); rmSync(config, { force: true }); if (!had) rmSync(claude, { force: true }); rmSync(OURS, { recursive: true, force: true }); });
const folder = () => realpathSync(tempDir("room-"));

test("a folder is trusted by itself or through one above it, the home folder never", () => {
  const dir = folder(), inside = join(dir, "a", "b");
  mkdirSync(inside, { recursive: true });
  expect(trusted(dir)).toBe(false);
  trust(dir);
  expect([dir, inside, dirname(dir), dir + "-other"].map((d) => trusted(d))).toEqual([true, true, false, false]);
  trust(homedir(), realpathSync(homedir()), "/");
  expect([homedir(), join(homedir(), "x"), "/", dir].map((d) => trusted(d))).toEqual([false, false, false, false]);
  writeFileSync(config, "{");
  expect(trusted(dir)).toBe(false);
});

test("only a folder that is not trusted makes way for ours, and what the project forbids comes along", () => {
  const dir = folder();
  mkdirSync(join(dir, ".claude"));
  writeFileSync(join(dir, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Bash(rm:*)"], ask: ["Bash(git push:*)"], allow: ["Bash(curl:*)"] } }));
  // Neither is confirmed: it asks in any case, and a yes for the project lasts.
  expect(roomFor(dir, "claude")).toEqual({ cwd: dir, args: [] });
  expect(unconfirmed(dir)).toBe(dir);
  expect(roomFor(homedir(), "claude").cwd).toBe(OURS);
  expect(unconfirmed(homedir())).toBe(OURS);
  trust(OURS);
  const { cwd, args } = roomFor(dir, "claude");
  expect(cwd).toBe(OURS);
  expect(args.slice(0, 3)).toEqual(["--setting-sources", "user", "--settings"]); // no --add-dir: it would ask
  expect(JSON.parse(args.at(-1)!)).toEqual({ autoMemoryEnabled: false, permissions: { deny: ["Bash(rm:*)"], ask: ["Bash(git push:*)"] } });
  expect(keptArgs([...args, "--session-id", "x", "task"])).toEqual(args); // it can be opened again the same way
  expect(roomFor(dir, "codex")).toEqual({ cwd: dir, args: [] }); // Codex does not ask
  trust(dir, OURS);
  expect(roomFor(dir, "claude")).toEqual({ cwd: dir, args: [] });
  expect(unconfirmed(dir)).toBeUndefined();
  // A rule that cannot be carried over, or settings that cannot be read: the session stays where they hold.
  trust(OURS);
  for (const text of ['{"permissions":{"deny":["Read(../secret/**)"]}}', "{"]) {
    writeFileSync(join(dir, ".claude", "settings.json"), text);
    expect(roomFor(dir, "claude")).toEqual({ cwd: dir, args: [] });
  }
});

function setup(screen: { text: string | null }) {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  const desk = new Desk(api, tempDir("room-desk-")), runs: string[][] = [];
  desk.set("locale", "en");
  desk.present = async () => true;
  desk.exec = async () => null;
  const rex: Exec = async (...c) => {
    if (c[2] === "capture") return screen.text;
    if (c[1] === "block") return screen.text === null ? null : "{}";
    if (c[1] === "window") return "";
    runs.push(c);
    return JSON.stringify({ window_id: "window:1", block_ids: ["block:" + runs.length] });
  };
  return { desk, rex, runs };
}

test("a session that stands at the question is told once, with its tab, and no longer after the answer", async () => {
  const screen: { text: string | null } = { text: "" }, { desk, rex } = setup(screen), dir = folder();
  setProject(desk, dir);
  await sessionFor(desk, "oc_lin", "Lin", rex);
  const look = (now?: number) => lookAtDoors(desk, desk, "en", rex, now), told = () => notices(desk).filter((x) => !x.over);
  await look();
  expect(told()).toEqual([]); // still starting
  screen.text = "Quick safety check\n ❯ No, exit\n   Yes, I trust\n   this folder\n";
  await look();
  await look();
  expect(told()).toMatchObject([{ tier: "fault", open: { block: "block:1" } }]);
  expect(told()[0]!.text).toContain("Lin");
  screen.text = "Adding a new directory: /x\n ❯ No, exit\n   Yes, add it\n";
  await look();
  expect(told()).toHaveLength(1);
  screen.text = "> working";
  trust(dir);
  await look();
  expect(told()).toEqual([]);
  expect(desk.db.query("select k from local where k glob 'at-door:*'").all()).toEqual([]);
  desk.db.close();
});

test("in a trusted folder nobody looks, and a closed tab or a long wait ends the look", async () => {
  for (const [yes, text, later] of [[true, "", 0], [false, null, 0], [false, "> working", 3 * 60_000]] as const) {
    const screen: { text: string | null } = { text: "" }, { desk, rex } = setup(screen), dir = folder();
    trust(...(yes ? [dir] : []));
    setProject(desk, dir);
    await sessionFor(desk, "oc_lin", "Lin", rex);
    const left = () => desk.db.query("select k from local where k glob 'at-door:*'").all().length;
    expect(left()).toBe(yes ? 0 : 1);
    screen.text = text;
    await lookAtDoors(desk, desk, "en", rex, Date.now() + later);
    expect([left(), notices(desk).length]).toEqual([0, 0]);
    desk.db.close();
  }
});

test("a session in our folder is told about the project and goes on with the same options", async () => {
  const screen: { text: string | null } = { text: "" }, { desk, rex, runs } = setup(screen), dir = folder(), found = () => "file";
  trust(OURS);
  setProject(desk, dir);
  await sessionFor(desk, "oc_lin", "Lin", rex, true, found);
  const first = runs[0]!, id = first[first.indexOf("--session-id") + 1]!, options = first.slice(first.indexOf("claude") + 1, first.indexOf("--session-id"));
  expect(first[first.indexOf("--cwd") + 1]).toBe(OURS);
  expect(first.at(-1)).toContain("The project is in " + dir);
  // Trusted meanwhile: the conversation is still where it began.
  trust(dir, OURS);
  screen.text = null;
  await sessionFor(desk, "oc_lin", "Lin", rex, false, found);
  expect(runs[1]!.slice(runs[1]!.indexOf("--cwd"))).toEqual(["--cwd", OURS, "--", "claude", ...options, "--resume", id]);
  await sessionFor(desk, "oc_new", "Kim", rex, true, found);
  expect(runs[2]!.slice(runs[2]!.indexOf("--cwd"), -2)).toEqual(["--cwd", dir, "--", "claude", "--session-id"]);
  expect(runs[2]!.at(-1)).not.toContain("The project is in");
  desk.db.close();
});

test("the app says that the folder is to be confirmed, opens the tab for it, and a click on the notification goes to the session", async () => {
  const { desk } = setup({ text: "" }), dir = folder(), ran: string[][] = [];
  let may = true;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  setProject(desk, dir);
  const s = new AppSession(desk, { now: Date.now, mayAct: async () => may, run: async (...c) => { ran.push(c); return c[1] === "block" ? '{"session_id":"session:1","block":{"window_id":"window:1"}}' : ""; }, running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => true, sessions: () => ({}) as never });
  s.notices = s.notes(() => {});
  const send = (m: object) => s.handle(JSON.stringify({ id: 1, ...m })) as Promise<{ ok?: object; error?: string }>, act = (what: string, id = "") => send({ do: "act", act: { do: what, id } });
  const state = () => (s.state() as { folder?: string }).folder;
  await send({ do: "hello", protocol: PROTOCOL, people: true });
  expect(state()).toBe("needed");
  choose(process.env, { id: "codex" }); // the folder setup button is for Claude Code
  expect(state()).toBeUndefined();
  rmSync(join(process.env.SHIKIGAMI_HOME!, "oncall", "ai.json"));
  expect(state()).toBe("needed");
  const tab = (at: string) => ["rex", "run", "--focus=true", "--interactive", "--cwd", at, "--", "claude", "--setting-sources", "user", "/exit"];
  expect((await act("tr-open")).ok).toBeDefined();
  expect(ran[0]).toEqual(tab(dir));
  ran.length = 0;
  trust(dir);
  expect(state()).toBe("open"); // only a session just for a group would ask
  may = false;
  expect(await act("tr-open")).toMatchObject({ error: "readonly" });
  expect(ran).toEqual([]);
  may = true;
  expect((await act("tr-open")).ok).toBeDefined();
  expect(ran[0]).toEqual(tab(OURS));
  expect(existsSync(OURS)).toBe(true);
  trust(dir, OURS);
  expect(state()).toBeUndefined();
  if (process.platform === "darwin") {
    const held = () => (s.state() as { held?: string }).held;
    expect([(s.state() as { screen?: boolean }).screen, held()]).toEqual([true, undefined]);
    desk.set("appStuck", { at: Date.now(), n: 1 });
    expect(held()).toBeDefined();
    expect((await act("bg-again")).ok).toBeDefined();
    expect(held()).toBeUndefined();
    desk.set("block", "block:7"); // the tab that shows on-call
    ran.length = 0;
    expect((await act("bg-show")).ok).toBeDefined();
    expect([ran[0]!.includes("block:7"), ran.at(-1)]).toEqual([true, ["open", "-a", "Rex"]]);
  }
  raise(desk, { id: "door:b", tier: "fault", at: Date.now(), title: "t", text: "t", open: { block: "block:9" } });
  ran.length = 0;
  expect((await act("nt-open", "door:b")).ok).toEqual({});
  expect(ran[0]).toContain("block:9");
  expect(ran.some((c) => c[1] === "window" && c[2] === "focus")).toBe(true);
  desk.db.close();
});

test("Codex folder and hook prompts need the user's decision, even in a project Claude trusts", async () => {
  choose(process.env, { id: "codex" });
  const screen = { text: "Folder access\n/demo\nTrust this folder? Codex can read, edit, and run files here.\n› 1. Trust and continue\n  2. Back to Agent Command Center" };
  const { desk, rex, runs } = setup(screen), dir = folder();
  try {
    trust(dir);
    setProject(desk, dir);
    await sessionFor(desk, "oc_example", "Example", rex);
    expect(runs[0]).toContain("codex");
    const check = () => lookAtDoors(desk, desk, "en", rex);
    const open = () => notices(desk).filter(x => !x.over);
    await check(); await check();
    expect(open()).toMatchObject([{ open: { block: "block:1" } }]);
    expect(open()[0]!.text).toContain("Codex");
    expect(open()[0]!.text).not.toContain("Yes");
    screen.text = "Hooks need review\n› 1. Review hooks\n  2. Trust all and continue\n  3. Continue without trusting";
    await check();
    expect(open()).toHaveLength(1);
    screen.text = "Working";
    await check();
    expect(open()).toEqual([]);
    expect(runs).toHaveLength(1);
  } finally { desk.db.close(); }
});
