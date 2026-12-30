// What is open, across sessions and chats. All invented.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { summary } from "../src/platforms/lark/board-progress.ts";
import { board, finish, items, lines, put, type Seen } from "../src/platforms/lark/board.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import type { Watch } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = 1_800_000_000_000, MIN = 60_000;
let desk: Desk;
const watch = (o: object) => ({ id: "om_1", chat: "oc_lin", owner: "claude-aaaaaaaa", created: T - 60 * MIN, expires: T + 60 * MIN, ...o }) as unknown as Watch;
const seen = (watches: Watch[], blocked: Seen["blocked"] = []): Seen => ({ state: { watches }, chat: (c) => (c === "oc_lin" ? "林知夏" : ""), blocked });
beforeEach(() => { const api = new OncallApi("ou_me"); api.identity = () => "ou_me"; desk = new Desk(api, tempDir("board-")); });
afterEach(() => desk.db.close());

test("an item is kept, changed and finished; the wait counts from when it began to wait for this one", () => {
  const a = put(desk, undefined, { what: "对字段", owner: "claude-aaaaaaaa", waits: "林知夏" }, T);
  expect(put(desk, a.id, { next: "改脚本" }, T + MIN)).toMatchObject({ since: T, next: "改脚本", waits: "林知夏", owner: "claude-aaaaaaaa" });
  expect(put(desk, a.id, { waits: "me" }, T + 2 * MIN).since).toBe(T + 2 * MIN);
  expect(put(desk, a.id, { waits: null, next: null }, T + 3 * MIN)).toEqual({ id: a.id, what: "对字段", owner: "claude-aaaaaaaa", since: T + 3 * MIN, at: T + 3 * MIN });
  expect(finish(desk, a.id)).toBe(true);
  expect(finish(desk, a.id)).toBe(false);
  expect(finish(desk, "%")).toBe(false);
  expect(items(desk)).toEqual([]);
  expect(() => put(desk, "ffff", { what: "x" })).toThrow();
  expect(() => put(desk, undefined, { what: "  " })).toThrow();
});
test("a message without an answer is on it by itself, once for a chat, and goes when it is answered", () => {
  expect(lines(desk, seen([watch({}), watch({ id: "om_2", created: T - 90 * MIN })]), T)).toMatchObject([{ own: false, waits: "林知夏", since: T - 90 * MIN, owner: "claude-aaaaaaaa" }]);
  expect(lines(desk, seen([watch({ answered: T - MIN })]), T)).toEqual([]);
  expect(lines(desk, seen([watch({ created: T - MIN })]), T)).toEqual([]);
  expect(lines(desk, seen([watch({ expires: T - 1 })]), T)).toEqual([]);
  expect(lines(desk, seen([watch({ sole: { since: 1 } })]), T)).toEqual([]);
});
test("an item with the chat stands for its messages, and says when they answered", () => {
  put(desk, undefined, { what: "对字段", owner: "claude-aaaaaaaa", waits: "林知夏", chat: "oc_lin" }, T - 30 * MIN);
  expect(lines(desk, seen([watch({})]), T)).toMatchObject([{ own: true, what: "对字段" }]);
  expect(lines(desk, seen([watch({ answered: T - MIN })]), T)).toMatchObject([{ answered: T - MIN }]);
  expect(lines(desk, seen([watch({ answered: T - 40 * MIN })]), T)[0]!.answered).toBeUndefined();
});
test("a stopped session waits for the user; what waits longest comes first, what is in work last", () => {
  put(desk, undefined, { what: "改接口", owner: "claude-bbbbbbbb" }, T - 500 * MIN);
  put(desk, undefined, { what: "对字段", owner: "claude-aaaaaaaa", waits: "林知夏" }, T - 10 * MIN);
  const stopped = [{ id: "cccccccc-1", title: "对账", text: "想跑一次", at: T - 20 * MIN }];
  expect(lines(desk, seen([], stopped), T).map((x) => x.owner)).toEqual(["claude-cccccccc", "claude-aaaaaaaa", "claude-bbbbbbbb"]);
});
test("the ID of a chat is kept as it is, and only an ID is taken", () => {
  const id = "oc_1234567890abcdef1234567890abcdef";
  expect(put(desk, undefined, { what: "x", chat: id }).chat).toBe(id);
  expect(() => put(desk, undefined, { what: "x", chat: "the chat with Nora" })).toThrow();
});
test("secrets are not kept", () => {
  expect(JSON.stringify(put(desk, undefined, { what: "用 ghp_" + "a1B2".repeat(9) + " 登录", owner: "" }))).not.toContain("a1B2a1B2");
});

test("trace follows a message across sessions and restarts without treating a passing check as a reply", async () => {
  const dir = tempDir("board-trace-"), api = new OncallApi("ou_me");
  desk.db.close();
  desk = new Desk(api, dir);
  const print = console.log;
  let out = "";
  console.log = (line) => { out = line; };
  const trace = async (...args: string[]) => { await board(desk, ["trace", ...args, "--json"]); return JSON.parse(out); };
  try {
    await board(desk, ["add", "check", "--chat", "oc_test", "--message", "om_one", "--session", "claude-a", "--issue", "demo/app#1", "--event", "delivery:unclear", "--json"]);
    const { id } = JSON.parse(out);
    const set = (...args: string[]) => board(desk, ["set", id, ...args]);
    expect(await trace("--filter", "delivery")).toHaveLength(1);
    await set("--event", "delivery:accepted");
    await set("--session", "codex-b", "--waits", "me", "--pr", "demo/app#2");
    expect(await trace("--filter", "approval")).toHaveLength(1);
    await set("--waits", "", "--event", "turn:ended");
    await set("--event", "ci:passed");
    await set("--event", "ci:passed");
    desk.db.close();
    desk = new Desk(api, dir);
    expect(await trace("--filter", "unreplied")).toHaveLength(1);
    expect(await trace("--filter", "delivery")).toHaveLength(0);
    const [x] = await trace("om_one");
    expect(x.owner).toBe("codex-b");
    expect(x.progress.events.map((e: { stage: string }) => e.stage)).toEqual(["owner", "delivery", "delivery", "owner", "turn", "ci"]);
    await set("--session", "claude-a", "--event", "reply:sent");
    expect(await trace("--filter", "unreplied")).toEqual([]);
    expect(finish(desk, id)).toBe(true);
    expect(await trace()).toEqual([]);
    for (const ref of ["codex-b", "demo/app#1", "demo/app#2", "om_one", id])
      expect((await trace(ref))[0]).toMatchObject({ id, owner: "claude-a", progress: { message: "om_one" } });
  } finally { console.log = print; }
});

test("trace rejects ambiguous edits and unrelated replies, bounds history and keeps the original session", () => {
  const source = { chat: "oc_lin", message: "om_test", owner: "claude-a", what: "check", waits: "Nora" };
  const { id } = put(desk, undefined, source, T);
  expect(() => put(desk, undefined, source)).toThrow();
  for (const change of [{ chat: null }, { message: "om_other" }, { pr: "https://example.com/secret" }, { event: "ci:sent" }, { event: "constructor:test" }])
    expect(() => put(desk, id, change)).toThrow();
  expect(lines(desk, seen([watch({ answered: T + MIN })]), T + 2 * MIN)[0]!.answered).toBeUndefined();
  for (let i = 0; i < 80; i++) put(desk, id, { owner: "codex-" + i });
  const events = items(desk)[0]!.progress!.events;
  expect(events).toHaveLength(64);
  expect(events[0]!.owner).toBe("claude-a");
  expect(events.at(-1)!.owner).toBe("codex-79");
});

test("handoff starts a new turn with unknown delivery, keeping CI and reply evidence separate", () => {
  const x = put(desk, undefined, { chat: "oc_test", message: "om_test", owner: "claude-a", what: "check", event: "delivery:accepted" });
  put(desk, x.id, { event: "turn:ended" });
  put(desk, x.id, { event: "ci:passed" });
  const y = put(desk, x.id, { owner: "codex-b" });
  expect(summary(y.progress!, "zh")).toBe("上报进度 · 投递 未知 · 本轮 未知 · CI 通过 · 回复 未知");
  const z = put(desk, x.id, { event: "reply:sent" });
  expect(summary(z.progress!, "en")).toContain("Reply sent");
  expect(summary(z.progress!, "en")).not.toContain("received");
});
