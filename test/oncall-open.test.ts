// `shikigami open <name of a covered chat>`. All names are made up.
import { beforeEach, expect, test } from "bun:test";
import { choose } from "../src/ai.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { openChat } from "../src/platforms/oncall-open.ts";
import { systemDeps, Trouble, type Sessions } from "../src/sessions/index.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let desk: Desk, opened: string[], started: string[][];
const sys = { ...systemDeps(), has: () => false }, chat = (id: string, name: string) => ({ chat: id, scope: "person" as const, peer: "ou_" + id, name, since: 1 });
const sessions = { open: async (id: string) => { if (id === "gone") throw new Trouble("gone"); opened.push(id); return { how: "resumed" as const }; }, start: async (_id: string, title: string, command: string[]) => { started.push([title, ...command]); return "Windows Terminal"; } } as unknown as Sessions;
beforeEach(() => {
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("open-")); opened = []; started = [];
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_owen: chat("oc_owen", "Owen Hart"), oc_a: chat("oc_a", "Twin"), oc_b: chat("oc_b", "Twin") }, excluded: [] });
});

test("a covered chat gets a session, and the one it has is gone back to", async () => {
  expect(await openChat("Owen Hart", sessions, desk, true, sys)).toEqual({ how: "started" });
  expect(started).toHaveLength(1);
  expect(started[0]![0]).toBe("Owen Hart");
  expect(started[0]!.at(-1)).toContain("oc_owen");
  desk.set("session:oc_owen", { block: "", id: "had" });
  expect(await openChat("Owen Hart", sessions, desk, true, sys)).toEqual({ how: "resumed" });
  expect(opened).toEqual(["had"]);
  desk.set("session:oc_owen", { block: "", id: "gone" });
  expect(await openChat("Owen Hart", sessions, desk, true, sys)).toEqual({ how: "started" });
});

test("after the user chose the other AI a chat gets a new session of it", async () => {
  const env = { ...process.env, SHIKIGAMI_HOME: tempDir("open-ai-") };
  choose(env, { id: "codex" });
  desk.set("session:oc_owen", { block: "", id: "had" });
  expect(await openChat("Owen Hart", sessions, desk, true, { ...sys, env })).toEqual({ how: "started" });
  desk.set("session:oc_owen", { block: "", id: "had", agent: "codex" });
  expect(await openChat("Owen Hart", sessions, desk, true, { ...sys, env })).toEqual({ how: "resumed" });
  expect(opened).toEqual(["had"]);
});

test("nothing opens for a session that asks, a name nobody has, or one that two have", async () => {
  expect(await openChat("Owen Hart", sessions, desk, false, sys)).toBeUndefined();
  for (const name of ["Owen", "Twin"]) expect(await openChat(name, sessions, desk, true, sys)).toBeUndefined();
  expect(started).toEqual([]);
});
