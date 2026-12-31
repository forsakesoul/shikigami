import { beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Exec } from "../src/platforms/lark/oncall-jump.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { learnSessions, openHandovers, project, rememberSessions, say, sessionFor, setProject, wakeSession } from "../src/platforms/lark/oncall-session.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { choose } from "../src/ai.ts";
import { codexAddress } from "../src/sessions/address.ts";
import { homedir } from "node:os";
import { join } from "node:path";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "小林", since: 1 };
const plan: Plan = { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] };
function setup() {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  const desk = new Desk(api, tempDir("oncall-session-"));
  desk.set("plan", plan); desk.set("locale", "zh");
  const at = { closed: false, runs: [] as string[][], renames: [] as string[] };
  const rex: Exec = async (...c) => {
    if (c[1] === "block") return at.closed ? null : "{}";
    if (c[1] === "window") { at.renames.push(c.at(-1)!); return ""; }
    at.runs.push(c); at.closed = false;
    return JSON.stringify({ window_id: "window:1", block_ids: ["block:" + at.runs.length] });
  };
  return { api, desk, at, rex };
}

// Another test may have left the choice of an AI.
beforeEach(() => rmSync(join(process.env.SHIKIGAMI_HOME!, "oncall", "ai.json"), { force: true }));

test("handing over one chat opens its session once; everything, taking back and a drill open none", async () => {
  const { desk, at, rex } = setup();
  desk.applySelection(desk.plan(), "start", lin);
  await openHandovers(desk, rex);
  await openHandovers(desk, rex);
  expect(at.runs).toHaveLength(1);
  expect(at.runs[0]!.join(" ")).toContain("--focus=false");
  expect(at.runs[0]!.at(-1)).toContain("lark oncall say oc_lin");
  expect(at.renames).toEqual(["小林"]);
  // Still open: a second hand-over goes back to the same session. Closed: a new one.
  desk.applySelection(desk.plan(), "start", lin);
  await openHandovers(desk, rex);
  expect(at.runs).toHaveLength(1);
  at.closed = true;
  expect(await Promise.all([sessionFor(desk, "oc_lin", "小林", rex), sessionFor(desk, "oc_lin", "小林", rex)])).toEqual(["block:2", "block:2"]);
  at.closed = true;
  desk.applySelection(desk.plan(), "start", undefined);
  desk.applySelection(desk.plan(), "start", lin);
  desk.applySelection(desk.plan(), "stop", lin);
  await openHandovers(desk, rex);
  desk.set("drill", { peer: "ou_lin", direct: "oc_lin", group: "oc_g" });
  desk.applySelection(desk.plan(), "start", lin);
  await openHandovers(desk, rex);
  desk.set("drill", null);
  desk.applySelection(desk.plan(), "start", lin);
  await openHandovers(desk, rex, Date.now() + 11 * 60_000);
  expect(at.runs).toHaveLength(2);
  desk.db.close();
});

test("a reply from the session keeps the coverage, one from the owner ends it", async () => {
  const { api, desk, rex } = setup();
  desk.applySelection(desk.plan(), "start", lin);
  await expect(say(desk, "oc_lin", "查到了")).rejects.toThrow("No on-call session");
  await openHandovers(desk, rex);
  const sent: string[][] = [];
  api.get = async (...args) => { sent.push(args); return {}; };
  await say(desk, "oc_lin", "查到了");
  expect(sent[0]!.slice(0, 6)).toEqual(["im", "+messages-send", "--chat-id", "oc_lin", "--text", "查到了"]);
  const mine = (id: string, content: string) => ({ chat_id: "oc_lin", message_id: id, content, msg_type: "text", sender: { id: "ou_me", sender_type: "user" } });
  let messages = [mine("om_1", "查到了")];
  api.read = async () => ({ messages, has_more: false });
  await desk.scan(desk.plan(), lin);
  expect(desk.rooms()[0]).toMatchObject({ status: "skip", cursor: "om_1" });
  messages = [mine("om_2", "我自己来"), ...messages];
  await desk.scan(desk.plan(), lin);
  expect(desk.rooms()[0]?.status).toBe("handoff");
  desk.db.close();
});

test("the session opens in the Rex window the user looks at, else where Rex puts it", async () => {
  const { desk, at, rex } = setup();
  desk.beside = () => "block:mine";
  await sessionFor(desk, "oc_lin", "小林", rex);
  expect(at.runs[0]!.slice(0, 4)).toEqual(["rex", "run", "-s", "block:mine"]);
  // That tab has just been closed.
  const { desk: other, at: seen, rex: run } = setup();
  other.beside = () => "block:gone";
  await sessionFor(other, "oc_lin", "小林", async (...c) => (c.includes("block:gone") ? null : run(...c)));
  expect(seen.runs[0]).not.toContain("-s");
  desk.db.close(); other.db.close();
});

test("sessions start in the project the user set", () => {
  const { desk } = setup(), dir = tempDir("oncall-project-");
  expect(project(desk)).toBe(process.cwd());
  expect(setProject(desk, dir)).toBe(dir);
  expect(project(desk)).toBe(dir);
  expect(() => setProject(desk, dir + "/missing")).toThrow("No such directory");
  desk.db.close();
});

test("a closed session opens with its earlier conversation, and looks at the chat again only after a hand-over", async () => {
  const { desk, at, rex } = setup(), dir = tempDir("oncall-again-"), found = () => "file";
  setProject(desk, dir);
  // The user trusts it. What happens in a folder that is not: room.test.ts.
  const config = join(homedir(), ".claude.json");
  writeFileSync(config, JSON.stringify({ projects: { [dir]: { hasTrustDialogAccepted: true } } }));
  await sessionFor(desk, "oc_lin", "小林", rex, true, found);
  rmSync(config);
  const first = at.runs[0]!;
  if (!first.includes("claude")) return desk.db.close(); // no Claude Code on this machine: Codex opens a new one
  const id = first[first.indexOf("--session-id") + 1]!;
  expect(desk.get("session:oc_lin")).toEqual({ block: "block:1", id, cwd: dir });
  setProject(desk, tempDir("oncall-other-"));
  at.closed = true;
  await sessionFor(desk, "oc_lin", "小林", rex, false, found);
  expect(at.runs[1]!.slice(-6)).toEqual(["--cwd", dir, "--", "claude", "--resume", id]);
  at.closed = true;
  await sessionFor(desk, "oc_lin", "小林", rex, true, found);
  expect(at.runs[2]!.at(-2)).toBe(id);
  expect(at.runs[2]!.at(-1)).toContain("lark oncall say oc_lin");
  at.closed = true;
  await sessionFor(desk, "oc_lin", "小林", rex, false, () => null); // the conversation is gone
  expect(at.runs[3]).toContain("--session-id");
  expect(at.runs[3]).not.toContain(id);
  desk.db.close();
});

test("a session noted by an earlier version gets its conversation while it runs", () => {
  const { desk } = setup(), home = tempDir("oncall-home-"), id = "11111111-1111-4111-8111-111111111111";
  mkdirSync(join(home, ".claude", "sessions"), { recursive: true });
  writeFileSync(join(home, ".claude", "sessions", "42.json"), JSON.stringify({ pid: 42, sessionId: id, cwd: "/app" }));
  desk.set("session:oc_lin", { block: "block:1" });
  desk.set("session:oc_other", { block: "block:2" });
  rememberSessions(desk, home, () => "block:1");
  expect(desk.get("session:oc_lin")).toEqual({ block: "block:1", id, cwd: "/app" });
  expect(desk.get("session:oc_other")).toEqual({ block: "block:2" });
  desk.db.close();
});

/** A conversation as Codex writes it down: what it adds itself comes before what the user said. */
function codexWrites(said: string, at = Date.now(), end = "111111111111"): string {
  const hex = at.toString(16).padStart(12, "0"), id = hex.slice(0, 8) + "-" + hex.slice(8) + "-7111-8111-" + end, d = new Date(at), pad = (n: number) => String(n).padStart(2, "0");
  const dir = join(process.env.CODEX_HOME!, "sessions", String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
  const user = (text: string) => ({ timestamp: d.toISOString(), type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rollout-" + d.toISOString().slice(0, 19).replaceAll(":", "-") + "-" + id + ".jsonl"), [{ type: "session_meta", payload: { id } }, user("# AGENTS.md instructions\nBe brief"), user(said)].map((x) => JSON.stringify(x)).join("\n") + "\n");
  return id;
}

test("with Codex chosen the session is one of Codex: found by its prompt, woken, and opened again as the same conversation", async () => {
  const { desk, at, rex } = setup(), dir = tempDir("oncall-codex-"), woken: string[] = [];
  desk.exec = async (...c) => { if (c[1] === "dm") woken.push(c[c.indexOf("--") + 1]!); return '{"wake":"accepted"}'; };
  setProject(desk, dir);
  choose(process.env, { id: "codex" });
  try {
    await sessionFor(desk, "oc_lin", "小林", rex, true);
    const first = at.runs[0]!, prompt = first.at(-1)!;
    expect(first.slice(first.indexOf("--cwd"), -1)).toEqual(["--cwd", dir, "--", "codex"]);
    expect(desk.db.query("select k from local where k glob 'at-door:*'").all()).toEqual([]);
    codexWrites("something else");
    codexWrites(prompt, Date.now() - 60_000, "222222222222"); // of an earlier time
    expect(await wakeSession(desk, "oc_lin", "小林")).toBe(false); // not written down yet
    const id = codexWrites(prompt, Date.now() + 5);
    codexWrites(prompt, Date.now() + 50, "333333333333"); // a copy of it
    learnSessions(desk);
    expect(desk.get("session:oc_lin")).toEqual({ block: "block:1", agent: "codex", cwd: dir, id });
    expect(await wakeSession(desk, "oc_lin", "小林")).toBe(true);
    expect(woken).toEqual([codexAddress(id)]);
    at.closed = true;
    await sessionFor(desk, "oc_lin", "小林", rex);
    expect(at.runs[1]!.slice(at.runs[1]!.indexOf("--"))).toEqual(["--", "codex", "resume", id]);
    expect(desk.get("session:oc_lin")).toEqual({ block: "block:2", agent: "codex", cwd: dir, id });
    at.closed = true;
    await sessionFor(desk, "oc_lin", "小林", rex, true);
    expect(at.runs[2]!.slice(-4, -1)).toEqual(["codex", "resume", id]);
    expect(at.runs[2]!.at(-1)).toContain("lark oncall say oc_lin");
    // The other AI is chosen, or the conversation is gone: a new one.
    choose(process.env, { id: "claude" });
    at.closed = true;
    await sessionFor(desk, "oc_lin", "小林", rex);
    expect(at.runs[3]).toContain("claude");
    expect(at.runs[3]).not.toContain(id);
    choose(process.env, { id: "codex" });
    desk.set("session:oc_lin", { block: "block:4", agent: "codex", cwd: dir, id });
    rmSync(join(process.env.CODEX_HOME!, "sessions"), { recursive: true });
    at.closed = true;
    await sessionFor(desk, "oc_lin", "小林", rex);
    expect(at.runs[4]).not.toContain("resume");
  } finally { rmSync(join(process.env.SHIKIGAMI_HOME!, "oncall", "ai.json"), { force: true }); rmSync(process.env.CODEX_HOME!, { recursive: true, force: true }); }
  desk.db.close();
});
