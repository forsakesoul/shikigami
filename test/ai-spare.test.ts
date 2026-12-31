// A second AI that the user named writes the replies while the allowance of the first is used up. No other chat's text goes to it.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { choose } from "../src/ai.ts";
import { gaveOut, REST_MS, setSpare, spareOf, stepsIn, wrote } from "../src/ai-spare.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import type { Plan, Target } from "../src/platforms/lark/oncall-policy.ts";
import { Desk, FIRST_AI } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const MIN = 60_000, START = new Date(2026, 0, 5, 10, 0, 0).getTime(), kept = [process.env.OCS_HOME, process.env.SHIKIGAMI_HOME] as const;
const lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "Lin", since: START - 60 * MIN };
let clock: number, chat: LarkMessage[], sent: string[], asked: { by: string; op: string }[], runs: Map<string, string>, out: Record<string, string | undefined>, desk: Desk, n: number;
const write = (who: "ou_me" | "ou_lin", content: string) => chat.unshift({ chat_id: "oc_lin", message_id: "om_" + ++n, content, msg_type: "text", create_time: new Date(clock).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" }), sender: { id: who, sender_type: "user" } } as unknown as LarkMessage);
const pass = (ms: number) => { clock += ms; setSystemTime(clock); };
const rounds = async (k = 6) => { for (let i = 0; i < k; i++) { await desk.tick(); await desk.alerts(); pass(1_000); } };
const room = () => desk.rooms()[0];

beforeEach(() => {
  process.env.OCS_HOME = tempDir("ai-spare-ocs-");
  process.env.SHIKIGAMI_HOME = tempDir("ai-spare-home-");
  clock = START; setSystemTime(clock);
  chat = []; sent = []; asked = []; runs = new Map(); out = { codex: "quota" }; n = 0;
  choose(process.env, { id: "codex" });
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  api.read = async () => ({ messages: chat, has_more: false });
  api.membership = async () => {};
  api.discover = async () => [];
  api.send = async (_t, _m, body, _id, guard, mark) => { await guard(); mark(); sent.push(body); write("ou_me", body); return null as never; };
  api.get = async () => ({});
  desk = new Desk(api, tempDir("ai-spare-"));
  // As confined.ts chooses.
  desk.agent = (...a: string[]) => {
    if (a[0] === "cancel") return {};
    if (a[0] === "spawn" || a[0] === "resume") {
      const id = a[a.indexOf("--run-id") + 1]!, by = a[0] === "resume" ? runs.get(a[1]!)! : (a.includes("--spare") ? stepsIn(process.env)?.id : undefined) ?? "codex";
      asked.push({ by, op: a[0] });
      if (out[by] === "signin") throw Object.assign(Error("not signed in"), { trouble: "signin" });
      runs.set(id, by);
      return { id };
    }
    const host = runs.get(a[1]!)!, end = { id: a[1]!, host, session: "s", state: "ended", residual: false, cancel: 0 };
    return out[host] && a[0] === "result" ? { ...end, state: "failed", code: 1, reply: null, trouble: out[host] } : { ...end, code: 0, reply: JSON.stringify({ reply: host + " " + asked.length }) };
  };
  desk.exec = async () => null;
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] } satisfies Plan);
  desk.set("locale", "en"); desk.set("notify", { from: 0, to: 0 });
});
afterEach(() => { desk.db.close(); setSystemTime(); for (const [i, k] of (["OCS_HOME", "SHIKIGAMI_HOME"] as const).entries()) if (kept[i] === undefined) delete process.env[k]; else process.env[k] = kept[i]; });
const by = () => asked.map((x) => x.by);
const said = () => notices(desk).filter((x) => x.id === "spare-ai" && !x.over).map((x) => x.title);

test("nothing goes to another AI before the user has named one", async () => {
  write("ou_lin", "Is the build out?");
  await rounds();
  expect(by()).toEqual(["codex"]);
  expect(room()).toMatchObject({ status: "review", why: "quota" });
});

test("the second one answers at once, and the first takes over again; the user hears of each once", async () => {
  setSpare(process.env, { id: "claude" });
  write("ou_lin", "Is the build out?");
  await rounds();
  expect(by()).toEqual(["codex", "claude"]);
  expect(sent).toEqual(["claude 2"]);
  expect(said()).toEqual(["Claude Code writes the replies for now"]);
  pass(MIN);
  write("ou_lin", "And the notes?");
  await rounds();
  expect(by().slice(2)).toEqual(["claude"]); // the first is not asked for a while
  pass(REST_MS);
  write("ou_lin", "Still there?");
  await rounds();
  expect(by().slice(3)).toEqual(["codex", "claude"]);
  out = {};
  pass(REST_MS + MIN);
  write("ou_lin", "Thanks, and the log?");
  await rounds();
  expect(asked.at(-1)).toEqual({ by: "codex", op: "spawn" }); // not the conversation with the other one
  expect(said()).toEqual(["Codex writes the replies again"]);
  expect(sent).toHaveLength(4);
});

test("a chat that is kept to the first AI waits for it", async () => {
  setSpare(process.env, { id: "claude" });
  desk.set(FIRST_AI + "oc_lin", true);
  write("ou_lin", "Is the build out?");
  await rounds();
  expect(by()).toEqual(["codex"]);
  expect(room()).toMatchObject({ status: "review", why: "quota" });
  expect(said()).toEqual([]);
});

test("where the second one cannot answer either, the chat waits as before", async () => {
  for (const why of ["quota", "signin"]) {
    setSpare(process.env, { id: "claude" });
    out = { codex: "quota", claude: why }; asked = [];
    write("ou_lin", "Is the build out? " + why);
    await rounds();
    expect(by()).toEqual(["codex", "claude"]);
    expect(room()).toMatchObject({ status: "review", why: "quota" });
  }
  expect(sent).toEqual([]);
});

test("only want of allowance hands over, and the first AI is never its own second", () => {
  setSpare(process.env, { id: "claude" });
  for (const why of ["net", "signin", "failed", undefined] as const) expect(gaveOut(process.env, "codex", why, START)).toBeFalse();
  expect(gaveOut(process.env, "codex", "quota", START)).toBeTrue();
  expect(wrote(process.env, "claude", START)).toBe("spare");
  expect(wrote(process.env, "claude", START)).toBeUndefined();
  choose(process.env, { id: "claude" });
  expect([spareOf(process.env), stepsIn(process.env, START)]).toEqual([undefined, undefined]);
});
