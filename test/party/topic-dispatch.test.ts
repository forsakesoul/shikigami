// #583: other people write in the topics of a group, and the real poller hands it on: `shikigami lark serve --once` in a
// program of its own, with stand-ins for lark-cli and ocs. Made-up names; nothing is sent and nobody is asked.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cmdLark } from "../../src/platforms/lark/cli.ts";
import { endSend, joinParty } from "../../src/platforms/lark/party/party.ts";
import { Desk } from "../../src/platforms/lark/oncall.ts";
import { topicsOn } from "../../src/things.ts";
import { codeStamp } from "../../src/wake-cli.ts";
import { pollerPath, readState, updateState } from "../../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "../tmp";
autoCleanupTempDirs();

const ME = "ou_me000001", OWEN = "ou_owen00001", CHAT = "oc_group00001", BOSS = "claude-aaaa0001", LAMP = "claude-bbbb0002", BUS = "claude-cccc0003", MIN = 60_000;
const KEYS = ["OCS_HOME", "SHIKIGAMI_HOME", "PATH", "OCS_LARK_SERVICE"], old = { ...process.env };
type Row = Record<string, unknown> & { message_id: string; thread_id?: string; thread_replies?: Row[] };
let dir = "", env: NodeJS.ProcessEnv = {}, roots: Row[] = [], n = 0, seen = 0;

const script = (name: string, body: string) => { const path = join(dir, name); writeFileSync(path, "#!" + process.execPath + "\n" + body); chmodSync(path, 0o755); return path; };
const LARK = `const { readFileSync } = require("node:fs"), a = process.argv.slice(2), roots = JSON.parse(readFileSync(__dirname + "/chat.json", "utf8")), after = (k) => a[a.indexOf(k) + 1];
const ok = (data) => console.log(JSON.stringify({ ok: true, data })), all = roots.flatMap((r) => [r, ...(r.thread_replies ?? [])]);
if (a[0] === "auth") console.log(JSON.stringify({ appId: "cli_app0001", identities: { user: { openId: "${ME}" } } }));
else if (a[1] === "chats") ok({ chat_mode: "group", name: "Shop" });
else if (a[1] === "chat.members") ok({ items: [{ member_id: "${ME}", name: "me" }, { member_id: "${OWEN}", name: "Owen" }] });
else if (a[1] === "+messages-mget") ok({ messages: all.filter((m) => after("--message-ids").split(",").includes(m.message_id)) });
else if (a[1] === "+threads-messages-list") ok({ messages: [...(roots.find((r) => r.thread_id === after("--thread"))?.thread_replies ?? [])].reverse() });
else if (a[1] === "+chat-messages-list") ok({ messages: a.includes("desc") ? [...roots].reverse() : roots });
else ok({ messages: [], items: [] });`;
const OCS = `const { readFileSync, appendFileSync, mkdirSync } = require("node:fs"), a = process.argv.slice(2), at = (f) => readFileSync(__dirname + "/" + f, "utf8");
if (a[0] === "whoami") { const me = at("me"); if (me === "") process.exit(1); console.log(JSON.stringify({ id: me, name: me })); }
else if (a[0] === "who") console.log(JSON.stringify({ entries: JSON.parse(at("live.json")).map((id) => ({ kind: "claude", id, target: id, status: "idle" })) }));
else if (a[0] === "dm" && a.includes("--")) {
  const i = a.indexOf("--"), slow = at("slow");
  appendFileSync(__dirname + "/told", JSON.stringify({ to: a[i + 1], text: a.slice(i + 2).join(" "), as: a.includes("--as") ? a[a.indexOf("--as") + 1] : null }) + "\\n");
  if (slow === "") console.log(JSON.stringify({ v: 1, stored: true, wake: "accepted", exit: 0 }));
  else {
    // As ocs does on a busy computer: no word in time, and the receipt is written a moment later.
    mkdirSync(process.env.OCS_HOME + "/channels", { recursive: true });
    if (slow !== "none") appendFileSync(process.env.OCS_HOME + "/channels/dm-x.jsonl", JSON.stringify({ v: 1, type: "receipt", seq: 7, to: a[i + 1], status: slow }) + "\\n");
    console.log(JSON.stringify({ v: 1, stored: true, channel: "dm-x", seq: 7, wake: "unknown", exit: 3 })); process.exitCode = 3;
  }
}`;
beforeEach(() => {
  dir = tempDir("topic-dispatch-"); roots = []; n = 0; seen = 0;
  const cli = script("lark-cli", LARK);
  script("ocs", OCS);
  // The poller names the tabs of sessions: not those of the person who runs this.
  for (const f of ["rex", "tmux", "osascript", "launchctl"]) script(f, "process.exit(1)");
  env = { HOME: dir, SHIKIGAMI_HOME: join(dir, "shikigami"), OCS_HOME: join(dir, "home"), CLAUDE_CONFIG_DIR: join(dir, "claude"), CODEX_HOME: join(dir, "codex"), OCS_LARK_CLI: cli, PATH: dir + ":/usr/bin:/bin", OCS_LARK_SERVICE: "off", SHIKIGAMI_LANG: "en" };
  for (const k of KEYS) process.env[k] = env[k];
  save(); as(BOSS); live(BOSS, LAMP, BUS); writeFileSync(join(dir, "slow"), "");
  joinParty({ chat: CHAT, owner: BOSS, cursor: 0, tenant: null, title: "Shop", keep: true, all: true }, env);
});
afterEach(() => { process.exitCode = 0; for (const k of KEYS) if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; });

const save = () => writeFileSync(join(dir, "chat.json"), JSON.stringify(roots));
const as = (me: string) => writeFileSync(join(dir, "me"), me);
const live = (...ids: string[]) => writeFileSync(join(dir, "live.json"), JSON.stringify(ids));
const local = (t: number) => { const d = new Date(t), two = (x: number) => String(x).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()); };
const row = (from: string, content: string, more: object): Row => ({ message_id: "om_m" + String(++n).padStart(6, "0"), chat_id: CHAT, msg_type: "text", content, create_time: local(Date.now()), sender: { id: from, name: from === ME ? "me" : "Owen", sender_type: "user" }, ...more });
/** Somebody writes in the group. */
const post = (from: string, content: string, more: object = {}): Row => { const m = row(from, content, { message_position: String(roots.length + 1), ...more }); roots.push(m); save(); return m; };
/** Somebody writes in a topic. */
const reply = (root: Row, from: string, content: string): Row => {
  root.thread_id ??= "omt_" + root.message_id.slice(3); root.thread_replies ??= [];
  const m = row(from, content, { thread_id: root.thread_id, thread_message_position: String(root.thread_replies.length + 1) });
  root.thread_replies.push(m); save(); return m;
};
/** A command of the session that runs now. */
async function lark(positional: string[], flags: Record<string, string | true> = {}): Promise<string> {
  const out: string[] = [], keep = (...x: unknown[]) => { out.push(x.join(" ")); }, spies = [spyOn(console, "log").mockImplementation(keep), spyOn(console, "error").mockImplementation(keep)];
  // A poller that seems to run, so that none is started.
  mkdirSync(dirname(pollerPath(env)), { recursive: true });
  writeFileSync(pollerPath(env), JSON.stringify({ pid: process.pid, interval: 5, started: Date.now(), lastPoll: Date.now(), code: codeStamp() }));
  try { await cmdLark({ positional, flags: new Map(Object.entries(flags)) }, "en", env); } finally { for (const s of spies) s.mockRestore(); rmSync(pollerPath(env), { force: true }); process.exitCode = 0; }
  return out.join("\n");
}
type Told = { to: string; text: string; as: string | null };
const told = (): Told[] => { const all = existsSync(join(dir, "told")) ? readFileSync(join(dir, "told"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Told) : [], fresh = all.slice(seen); seen = all.length; return fresh; };
/** One round of the poller, `ms` after the one before. Whom it woke. */
async function round(ms = 40_000): Promise<Told[]> {
  updateState(env, (s) => {
    for (const t of topicsOn(s)) { t.topic.looked -= ms; if (t.topic.open !== undefined) t.topic.open.at -= ms; }
    const p = (s as unknown as { party?: { topics?: Record<string, { looked: number }> } }).party;
    for (const t of Object.values(p?.topics ?? {})) t.looked -= ms;
  });
  rmSync(join(env.OCS_HOME!, "lark", "who.json"), { force: true });
  const child = Bun.spawn([process.execPath, join(import.meta.dir, "..", "..", "src", "cli.ts"), "lark", "serve", "--once"], { env: env as Record<string, string>, stdout: "pipe", stderr: "pipe" });
  const [out] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  expect(out).not.toContain("errors:");
  expect(out).not.toContain("round failed");
  return told();
}
/** A topic about something, given to a session; the first round has noted where the group is. */
async function topic(title: string, to: string): Promise<Row> {
  const root = post(OWEN, title);
  reply(root, OWEN, "said before");
  await lark(["topic", "open", CHAT, root.message_id], { to, title });
  return root;
}
const who = (list: Told[]) => list.map((x) => x.to);

test("somebody writes: in a topic it wakes the session of that topic, once, and nobody else; outside of it that session is left alone", async () => {
  const lamp = await topic("Lamp page", LAMP), bus = await topic("Bus times", BUS);
  await round(); await round();
  reply(lamp, OWEN, "it takes nine seconds");
  const got = await round();
  expect(who(got)).toEqual([LAMP]);
  expect(got[0]!.text).toContain("it takes nine seconds");
  expect(got[0]!.text).not.toContain("said before");
  expect(got[0]!.as).toBe("lark");
  expect(who([...(await round()), ...(await round())])).toEqual([]);
  // Another topic, and the group itself.
  reply(bus, OWEN, "line 4 is missing");
  expect(who(await round())).toEqual([BUS]);
  post(OWEN, "@me lunch?", { mentions: [{ id: ME, name: "me" }] });
  expect(who([...(await round()), ...(await round())])).toEqual([BOSS]);
}, 60_000);

test("written while its session was closed for a moment: the session gets it when it is back", async () => {
  const lamp = await topic("Lamp page", LAMP);
  await round();
  live(BOSS, BUS);
  reply(lamp, OWEN, "anybody there?");
  expect(await round()).toEqual([]);
  expect(await round()).toEqual([]);
  live(BOSS, LAMP, BUS);
  const got = await round();
  expect(who(got)).toEqual([LAMP]);
  expect(got[0]!.text).toContain("anybody there?");
  expect(await round()).toEqual([]);
}, 60_000);

test("closed for good: the group's session gets what is written, with the matter and what was put down, once", async () => {
  const lamp = await topic("Lamp page", LAMP);
  await round();
  as(LAMP);
  await lark(["topic", "note", lamp.message_id, "the picture is 9 MB"]);
  live(BOSS, BUS);
  expect(await round()).toEqual([]);
  expect(await round(3 * MIN)).toEqual([]); // the computer was asleep for a part of this
  await round(80_000); await round(80_000);
  expect(topicsOn(readState(env))[0]!.topic.gone).toBeDefined();
  told();
  reply(lamp, OWEN, "still slow");
  const got = await round();
  expect(who(got)).toEqual([BOSS]);
  for (const part of ["still slow", 'the topic "Lamp page", which was with ' + LAMP, "the picture is 9 MB"]) expect(got[0]!.text).toContain(part);
  expect(await round()).toEqual([]);
}, 60_000);

test("after done, what is written there wakes the group's session, not the one that had the topic", async () => {
  const lamp = await topic("Lamp page", LAMP);
  await round();
  reply(lamp, OWEN, "it is slow");
  expect(who(await round())).toEqual([LAMP]);
  as(LAMP);
  await lark(["topic", "done", lamp.message_id, "smaller picture"]);
  expect(who(told())).toEqual([BOSS]);
  expect(await round()).toEqual([]);
  reply(lamp, OWEN, "slow again");
  const got = [...(await round()), ...(await round()), ...(await round())];
  expect(who(got)).toEqual([BOSS]);
  expect(got[0]!.text).toContain("slow again");
  expect(got[0]!.text).not.toContain("it is slow");
}, 60_000);

test("the notes of a topic come from the session that sends them, so that a reply reaches it; from the user, they say that nobody reads one", async () => {
  const lamp = await topic("Lamp page", LAMP);
  const [first] = told();
  expect([first!.to, first!.as]).toEqual([LAMP, null]); // ocs takes the name of the session that runs the command
  expect(first!.text).not.toContain("reaches nobody");
  as(LAMP);
  await lark(["topic", "stuck", lamp.message_id, "no access"]);
  expect(told().map((x) => [x.to, x.as])).toEqual([[BOSS, null]]);
  as("");
  await lark(["topic", "open", CHAT, lamp.message_id], { to: BUS });
  const mine = told().find((x) => x.to === BUS)!;
  expect(mine.as).toBe("lark");
  expect(mine.text).toContain("a reply to it reaches nobody. The session that sees to the whole is " + BOSS);
  // It is told what the one before put down.
  expect(mine.text).toContain("stuck: no access");
});

test("ocs could not say in time whether the note arrived: the receipt that it writes later is believed, and without one it is said", async () => {
  for (const [slow, sure] of [["accepted", true], ["delivered", true], ["held", false]] as const) {
    const root = post(OWEN, "Matter " + slow);
    rmSync(join(env.OCS_HOME!, "channels"), { recursive: true, force: true });
    writeFileSync(join(dir, "slow"), slow);
    const out = await lark(["topic", "open", CHAT, root.message_id], { to: LAMP });
    expect(out).toContain("is with " + LAMP);
    expect([slow, !out.includes("not certain")]).toEqual([slow, sure]);
  }
  // Turned away for certain: nobody has the topic.
  writeFileSync(join(dir, "slow"), "refused");
  rmSync(join(env.OCS_HOME!, "channels"), { recursive: true, force: true });
  await expect(lark(["topic", "open", CHAT, post(OWEN, "Matter five").message_id], { to: LAMP })).rejects.toThrow("could not be delivered");
  expect(topicsOn(readState(env)).map((t) => t.title)).not.toContain("Matter five");
});

test("whoever decides for the user writes in a group: the wake says so and how to go by it, once, and says nothing of others", async () => {
  const at = Date.now() - MIN, desk = new Desk(undefined, join(env.SHIKIGAMI_HOME!, "oncall"));
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("delegates", { owner: ME, list: { "project:atlas": { key: "project:atlas", scope: { kind: "project", project: "Atlas", names: [] }, people: [{ id: OWEN, name: "Owen" }], at, grave: true, graveAt: at } } });
  desk.db.close();
  await round();
  const toMe = { mentions: [{ id: ME, name: "me" }] };
  post("ou_uma000001", "@me is it broken?", toMe);
  const other = [...(await round()), ...(await round())];
  expect(who(other)).toEqual([BOSS]);
  expect(other[0]!.text).not.toContain("--said");
  post(OWEN, "@me You can release now.", toMe);
  const [got] = [...(await round()), ...(await round())];
  expect(got!.to).toBe(BOSS);
  expect(got!.text).toContain("Owen decides for the user about the project Atlas, high-risk matters included.");
  expect(got!.text).toContain("oncall ask --said");
  post(OWEN, "@me Is it out?", toMe);
  const [next] = [...(await round()), ...(await round())];
  expect(next!.text).toContain("Is it out?");
  expect(next!.text).not.toContain("--said");
}, 60_000);
