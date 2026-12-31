// On-call in Slack against a Slack that is made up (slack-server.ts).
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { followups, note, type Followup } from "../src/platforms/lark/followup.ts";
import { Ledger } from "../src/daily.ts";
import { dailyDeps } from "../src/platforms/oncall-daily.ts";
import { move } from "../src/platforms/lark/people.ts";
import { SLACK_CHAT, slackRunner } from "../src/platforms/slack/chat.ts";
import { registerWatch } from "../src/wake.ts";
import { send, slackWake } from "../src/platforms/slack/cli.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { AppSession, PROTOCOL } from "../src/platforms/lark/oncall-app.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { deskSource } from "../src/platforms/oncall-dates.ts";
import { joining } from "../src/platforms/oncall-join.ts";
import { slackAwaits } from "../src/platforms/oncall-apps.ts";
import { notices } from "../src/platforms/lark/notify.ts";
import { escaped, readable, slackDesk, type SlackDesk } from "../src/platforms/oncall-slack.ts";
import { appTokenFile, connectSlack, disconnectSlack, manifestLink, slackAccount, userTokenFile } from "../src/platforms/slack/connect.ts";
import { slackSetup } from "../src/platforms/slack/setup.ts";
import { ANN, APP_TOKEN, BOB, BOT, BOT_TOKEN, DM, DM2, DM3, FakeSlack, GENERAL, ME, OWN, TEAM, USER_TOKEN, WIDE } from "./slack-server.ts";
import { lookForWaiting, waitingView, wantWaiting } from "../src/platforms/waiting.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const saved = { OCS_HOME: process.env.OCS_HOME, SHIKIGAMI_HOME: process.env.SHIKIGAMI_HOME };
let slack: FakeSlack, env: NodeJS.ProcessEnv, main: Desk, desk: SlackDesk, prompts: string[], answer: object | null, desks: SlackDesk[];
const T0 = new Date("2026-12-30T02:00:00Z").getTime();
const room = (chat = DM) => desk.rooms().find((r) => r.target.chat === chat);
const sends = () => slack.of("chat.postMessage");
const later = (ms: number) => setSystemTime(Date.now() + ms);
const rounds = async (k = 1, ms = 11_000) => { for (let i = 0; i < k; i++) { await desk.round(main); later(ms); } };
const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await Bun.sleep(10); expect(f()).toBeTrue(); };
const make = () => {
  const d = slackDesk(env, slack.fetch);
  let id = "";
  d.agent = (...args: string[]): Record<string, unknown> => {
    if (args[0] === "result") return answer === null ? { id, state: "running" } : { id, state: "ended", code: 0, residual: false, reply: JSON.stringify(answer) };
    if (args[0] === "spawn" || args[0] === "resume") { prompts.push(args.at(-1)!); id = args[args.indexOf("--run-id") + 1]!; return { id }; }
    return {};
  };
  desks.push(d);
  return d;
};
beforeEach(() => {
  process.env.OCS_HOME = tempDir("slack-ocs-");
  process.env.SHIKIGAMI_HOME = tempDir("slack-home-");
  setSystemTime(new Date(T0));
  slack = new FakeSlack(); prompts = []; answer = { reply: "Yes, it is back", why: "" }; desks = [];
  env = { HOME: tempDir("slack-user-") };
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  main = new Desk(api, tempDir("slack-main-"));
  main.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  main.set("locale", "en");
  desk = make();
});
afterEach(async () => {
  for (const d of desks) { await d.stop(); d.db.close(); }
  main.db.close();
  await slack.stop();
  setSystemTime();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const connect = (tokens = USER_TOKEN) => connectSlack(tokens, env, undefined, slack.fetch);
const live = async (tokens?: string) => { expect(await connect(tokens)).toMatchObject({ ok: true }); await desk.command("cover Ann"); desk.setTrial(false); };

test("the link makes an app with the permissions of direct chats only", () => {
  const m = JSON.parse(new URL(manifestLink()).searchParams.get("manifest_json")!) as { oauth_config: { scopes: object }; settings: object };
  expect(m.oauth_config.scopes).toEqual({ user: ["im:history", "im:read", "im:write", "users:read", "chat:write"] });
  expect(m.settings).toMatchObject({ socket_mode_enabled: true, event_subscriptions: { user_events: ["message.im"] } });
});

test("a token of the wrong kind is told apart at once, and nothing is kept before Slack accepts it", async () => {
  const at = async (text: string, want?: "user" | "app") => { const r = await connectSlack(text, env, want, slack.fetch); return r.ok ? "ok" : r.problem; };
  expect([await at(BOT_TOKEN), await at(APP_TOKEN, "user"), await at(USER_TOKEN, "app"), await at("hello"), await at(""), await at(APP_TOKEN), await at("xoxp-9999999999-other")])
    .toEqual(["bot", "wantUser", "wantApp", "none", "none", "first", "refused"]);
  slack.scopes = "im:history,users:read";
  expect(await connect()).toEqual({ ok: false, problem: "scopes", missing: ["im:read", "im:write", "chat:write"] });
  slack.scopes = null; slack.down = true;
  expect(await at(USER_TOKEN)).toBe("offline");
  expect(existsSync(userTokenFile(env))).toBeFalse();
  slack.down = false;
  expect(await at(USER_TOKEN)).toBe("ok");
  expect(await at("xapp-1-A0FAKE-other", "app")).toBe("refusedApp");
  expect(existsSync(appTokenFile(env))).toBeFalse();
  expect(await at(APP_TOKEN, "app")).toBe("ok");
  if (process.platform !== "win32") for (const f of [userTokenFile(env), appTokenFile(env)]) expect(statSync(f).mode & 0o777).toBe(0o600);
  expect(slackAccount(env)).toMatchObject({ team: TEAM, user: ME, teamName: "Fake Inc" });
  // Somebody put another token there by hand: it is not taken for the one that was looked at.
  writeFileSync(userTokenFile(env), "xoxp-2222222222-other");
  expect(slackAccount(env)).toBeNull();
});

test("no token is ever printed, logged or kept outside its file, also when it is given the wrong way", async () => {
  const log = console.log, error = console.error, exit = process.exitCode, said: string[] = [], errors: string[] = [];
  console.log = console.error = (...x: unknown[]) => { said.push(x.join(" ")); };
  const run = async (args: string[], text = "") => { try { await slackSetup(args, "en", env, slack.fetch, async () => text); } catch (e) { errors.push(String(e)); } };
  try {
    await run(["connect", USER_TOKEN]);
    await run(["connect", "user", USER_TOKEN]);
    await run(["connect", "user"], BOT_TOKEN);
    await run(["connect", "app"], USER_TOKEN);
    await run(["connect", "user"], "xoxp-9999999999-other");
    slack.down = true;
    await run(["connect", "user"], USER_TOKEN);
    slack.down = false;
    await run(["connect"], USER_TOKEN + "\n" + APP_TOKEN);
    await desk.command("cover Ann");
    slack.revoked = true;
    await rounds(3);
    await run(["disconnect"]);
  } finally { console.log = log; console.error = error; process.exitCode = exit ?? 0; }
  expect(errors).toHaveLength(2);
  const all = [...said, ...errors, JSON.stringify(desk.status())].join("\n");
  expect(all).toContain("Connected as me in Fake Inc");
  for (const t of [USER_TOKEN, APP_TOKEN, BOT_TOKEN, "9999999999"]) expect(all).not.toContain(t);
  for (const f of readdirSync(process.env.SHIKIGAMI_HOME!, { recursive: true, withFileTypes: true })) if (f.isFile()) expect(readFileSync(join(f.parentPath, f.name)).includes(USER_TOKEN)).toBeFalse();
});

test("disconnecting takes everybody back and deletes the tokens here, whether Slack answers or not", async () => {
  await live(USER_TOKEN + " " + APP_TOKEN);
  const log = console.log, said: string[] = [];
  console.log = (...x: unknown[]) => { said.push(x.join(" ")); };
  try {
    slack.down = true;
    await slackSetup(["disconnect"], "en", env, slack.fetch);
    expect(said.join("\n")).toContain("Slack did not confirm");
    expect(said.join("\n")).toContain("https://api.slack.com/apps");
  } finally { console.log = log; }
  expect(readdirSync(join(env.HOME!, ".config", "shikigami"))).toEqual([]);
  expect(desk.plan()).toBeUndefined();
  await rounds(8);
  expect([desk.get("error"), main.get("alert:slack:login") ?? null]).toEqual([null, null]); // it is off, not broken
  slack.down = false;
  await connect();
  expect(await disconnectSlack(env, slack.fetch)).toEqual({ revoked: true });
  expect(await disconnectSlack(env, slack.fetch)).toEqual({ revoked: false });
});

test("without a connection Slack is left alone; a new one starts on standby and on trial", async () => {
  await rounds(3);
  expect(slack.calls).toEqual([]);
  expect(desk.checked()).toMatchObject({ error: expect.stringContaining("shikigami slack connect") });
  await connect();
  await desk.command("cover Ann");
  expect(desk.plan()).toMatchObject({ owner: TEAM + ":" + ME, targets: { [DM]: { peer: ANN, name: "Ann", scope: "person" } } });
  expect([desk.trial(), desk.untried(), main.trial()]).toEqual([true, true, false]);
  slack.add("Is login back?");
  await rounds(4);
  slack.add("yep, since noon", ME);
  await rounds(2);
  expect(desk.trials.list()).toMatchObject([{ asked: "Is login back?", draft: "Yes, it is back", own: "yep, since noon" }]);
  expect(sends()).toEqual([]);
});

test("after the trial one reply goes out, once, and is not taken for the user's own words", async () => {
  await live();
  answer = { reply: "Yes <b> & back", why: "" };
  slack.add("Is &lt;login&gt; back? <https://example.com/a|the page>");
  await rounds(6);
  expect(prompts[0]).toContain("Is <login> back? the page (https://example.com/a)");
  expect(sends().map((c) => c.args)).toEqual([{ channel: DM, text: "Yes &lt;b&gt; &amp; back" }]);
  expect(room()).toMatchObject({ status: "delivered", own: [DM + "/" + slack.rows[DM]!.at(-1)!.ts] });
  answer = { reply: "The export is next", why: "" };
  slack.add("And the export?");
  await rounds(6);
  expect(sends()).toHaveLength(2);
});

test("once the user writes, on-call stands back; a program that writes as the other person is left to the user", async () => {
  await live();
  answer = null;
  slack.add("Is login back?");
  await rounds(2);
  slack.add("let me look", ME);
  answer = { reply: "Yes, it is back", why: "" };
  await rounds(3);
  expect(room()!.status).toBe("handoff");
  expect(sends()).toEqual([]);
  later(6 * 60_000);
  await rounds();
  slack.add("I am Ann's assistant, please confirm", ANN, DM, { bot_id: "B0OTHER" });
  await rounds(4);
  expect(sends()).toEqual([]);
});

test("no answer from Slack: the history decides, and nothing is sent again", async () => {
  await live();
  slack.over["chat.postMessage"] = (a) => { slack.add(a.text!, ME, a.channel); return "hang"; };
  slack.add("Is login back?");
  await rounds(6);
  expect(sends()).toHaveLength(1);
  expect(room()!.status).toBe("delivered");
  // It did not arrive: the user is told, and it stays unsent.
  slack.over["chat.postMessage"] = () => "hang";
  answer = { reply: "The export is next", why: "" };
  slack.add("And the export?");
  await rounds(18);
  expect(sends()).toHaveLength(2);
  expect(room()!.status).toBe("review");
});

test("a token that Slack refuses stops on-call, and the user is told once", async () => {
  await live();
  slack.revoked = true;
  slack.add("Is login back?");
  await rounds(20, 11_000);
  expect(sends()).toEqual([]);
  expect(desk.status().error).toContain("shikigami slack connect");
  expect(main.get<{ text: string }>("alert:slack:login")?.text).toContain("shikigami slack connect");
  main.set("alert:slack:login", null);
  await rounds(5);
  expect(main.get("alert:slack:login")).toBeNull();
  expect(await desk.api.alive()).toBeFalse();
});

test("rationed to a page of 15 a minute, nothing written in between is missed", async () => {
  slack.rationed = true;
  await live();
  await rounds(1);
  for (let i = 0; i < 40; i++) { slack.add("note " + i); later(10); }
  slack.add("Is login back?");
  await rounds(60);
  expect(prompts.length).toBeGreaterThan(0);
  for (const x of ["note 0", "note 14", "note 15", "note 39", "Is login back?"]) expect(prompts[0]).toContain(x);
  expect(sends()).toHaveLength(1);
  // The first page that Slack refuses shows that it rations. From then on it is asked once a minute.
  const reads = slack.of("conversations.history").slice(1);
  for (let i = 1; i < reads.length; i++) expect(reads[i]!.at - reads[i - 1]!.at).toBeGreaterThanOrEqual(59_000);
});

test("rationed, what the events brought is answered without waiting for the next page, while their line holds", async () => {
  setSystemTime();
  slack.rationed = true;
  await live(USER_TOKEN + " " + APP_TOKEN);
  await desk.round(main); // the one page of this minute
  await until(() => desk.api.ears?.unbroken(Date.now()) === true);
  const pages = slack.of("conversations.history").length;
  await Bun.sleep(20);
  slack.add("Is login back?");
  await Bun.sleep(50);
  for (let i = 0; i < 6 && sends().length === 0; i++) await desk.round(main);
  expect(sends().map((c) => c.args.text)).toEqual(["Yes, it is back"]);
  expect(slack.of("conversations.history").length - pages).toBeLessThanOrEqual(1);
});

test("rationed, a second chat gets its turn", async () => {
  slack.rationed = true;
  await live();
  await desk.command("cover Bob");
  slack.add("Is login back?");
  slack.add("Is the export done?", BOB, DM2);
  await rounds(60);
  expect(new Set(sends().map((c) => c.args.channel))).toEqual(new Set([DM, DM2]));
});

test("more than can be read back is a gap that the user is told of", async () => {
  await live();
  slack.add("hello");
  await rounds(4);
  const before = sends().length;
  for (let i = 0; i < 450; i++) { slack.add("line " + i); later(1); }
  await rounds(3);
  expect(sends()).toHaveLength(before);
  expect(room()!.status).toBe("review");
  expect(room()).toMatchObject({ why: "gap" });
});

test("everybody the user has written to is covered, programs and strangers are not", async () => {
  slack.add("hi Ann", ME, DM);
  later(10 * 60_000);
  await connect();
  await desk.command("cover all slack");
  desk.setTrial(false);
  expect(desk.plan().allSince).toBeGreaterThan(0);
  later(1000);
  slack.add("Is login back?", ANN, DM);
  slack.add("we never talked", BOB, DM2);
  slack.add("ping", "U0FAKEBOT1", DM3);
  await rounds(8);
  expect(sends().map((c) => c.args.channel)).toEqual([DM]);
});

test("events ring at once, are acknowledged, and another workspace's are ignored", async () => {
  setSystemTime();
  await live(USER_TOKEN + " " + APP_TOKEN);
  await desk.round(main);
  await until(() => slack.lines.size === 1);
  await until(() => desk.api.ears?.unbroken(Date.now()) === true);
  await desk.round(main);
  await Bun.sleep(20);
  await desk.round(main);
  const reads = slack.of("conversations.history").length;
  await desk.round(main);
  expect(slack.of("conversations.history")).toHaveLength(reads); // quiet: nothing is read
  slack.tell({ channel: DM, user: ANN, text: "not here", ts: "1.000001" }, "T0OTHER");
  const e = slack.tell({ channel: DM, user: ANN, text: "x", ts: "1.000002" });
  await until(() => slack.acks.includes(e));
  expect(desk.api.ears!.rest(DM, Date.now())).toBeFalse();
  // Slack replaces its lines every few hours: the next one is up before the last is gone.
  const since = Date.now(), first = [...slack.lines][0]!;
  first.send(JSON.stringify({ type: "disconnect", reason: "refresh_requested" }));
  await until(() => slack.opened === 2);
  await Bun.sleep(50);
  expect(desk.api.ears!.unbroken(since)).toBeTrue();
  await desk.stop();
  await until(() => slack.lines.size === 0);
});

test("another account drops the App-Level Token of the one before", async () => {
  expect(await connect(USER_TOKEN + " " + APP_TOKEN)).toMatchObject({ ok: true, live: true });
  expect(await connect()).toMatchObject({ live: true }); // the same one again
  slack.over["auth.test"] = () => ({ ok: true, team_id: "T0OTHER", user_id: ME, team: "Other", user: "me" });
  expect(await connect()).toMatchObject({ ok: true, live: false, dropped: true });
  expect(existsSync(appTokenFile(env))).toBeFalse();
  delete slack.over["auth.test"];
  const both = await connect(USER_TOKEN + " " + APP_TOKEN);
  expect(both).toMatchObject({ live: true });
  expect(both).not.toHaveProperty("dropped");
});

test("an app whose events do not come: found by looking anyway, said, and read by the clock from then on", async () => {
  setSystemTime();
  slack.add("hi Ann", ME, DM, {}, false);
  await connect(USER_TOKEN + " " + APP_TOKEN);
  await desk.command("cover all slack");
  desk.setTrial(false);
  await desk.round(main);
  await until(() => desk.api.ears?.unbroken(Date.now()) === true);
  for (let i = 0; i < 4; i++) { await desk.round(main); }
  const on = () => desk.api.ears!.unbroken(Date.now());
  expect([on(), desk.checked()]).toEqual([true, expect.not.objectContaining({ note: expect.anything() })]);
  const t = Date.now() + 2 * 60_000;
  setSystemTime(t);
  for (let i = 0; i < 3; i++) await desk.round(main); // all chats are looked at once with the line up
  setSystemTime(t + 60_000);
  slack.add("Is login back?", ANN, DM, {}, false); // no event for it
  setSystemTime(t + 3 * 60_000);
  await desk.round(main);
  expect(on()).toBeTrue(); // nobody looked yet
  setSystemTime(t + 11 * 60_000);
  for (let i = 0; i < 6; i++) { await desk.round(main); later(11_000); }
  expect(on()).toBeFalse();
  expect(desk.checked()).toMatchObject({ note: expect.stringContaining("does not announce") });
  expect(sends().map((c) => c.args.channel)).toEqual([DM]);
  // A new token gets a new chance.
  writeFileSync(appTokenFile(env), APP_TOKEN + "\n");
  utimesSync(appTokenFile(env), 1, 1);
  await desk.round(main);
  await until(() => desk.api.ears?.unbroken(Date.now()) === true);
  expect(desk.checked()).not.toHaveProperty("note");
});

test("while an admin has to approve the app nothing is wrong, and what came of it is told once", async () => {
  main.others.push(desk); desk.main = main;
  expect(await slackAwaits(desk, async () => null, env)).toBeFalse();
  expect(await slackAwaits(desk, async () => ({ at: "waiting" }), env)).toBeTrue();
  expect(notices(main)).toEqual([]);
  expect(await slackAwaits(desk, async () => ({ at: "failed", why: "denied" }), env)).toBeFalse();
  expect(notices(main).map((n) => n.body)).toEqual([expect.stringContaining("declined")]);
  const got = await connect();
  if (!got.ok) throw Error("not connected");
  expect(await slackAwaits(desk, async () => ({ at: "waiting" }), env)).toBeFalse(); // it works meanwhile
  expect(await slackAwaits(desk, async () => ({ at: "connected", got }), env)).toBeFalse();
  expect([notices(main).length, desk.plan() !== undefined && desk.trial()]).toEqual([2, true]);
});

test("the page of the app connects with a key, and gives none back", async () => {
  main.others.push(desk);
  const s = new AppSession(main, { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); }, join: joining(main, env, slack.fetch) });
  const send = (m: object) => s.handle(JSON.stringify({ id: 1, ...m })) as Promise<{ ok?: Record<string, unknown>; error?: string }>;
  const hello = { do: "hello", protocol: PROTOCOL, locale: "en" }, step = { do: "join", app: "slack" };
  await send(hello); // as from a phone
  expect(await send({ ...step, step: "connect", key: USER_TOKEN })).toMatchObject({ error: "unknown" });
  await send({ ...hello, people: true, apps: ["lark", "slack"] });
  const more = async () => (await send({ ...step, step: "where" })).ok;
  const answers = [await send({ ...step, step: "connect", field: "user", key: BOT_TOKEN }), await send({ ...step, step: "connect", field: "user", key: APP_TOKEN })];
  expect(answers.map((a) => a.ok)).toMatchObject([{ done: false, wrong: expect.stringContaining("User OAuth Token") }, { done: false, wrong: expect.stringContaining("xoxp-") }]);
  answers.push(await send({ ...step, step: "connect", field: "user", key: USER_TOKEN }), await s.handle('{"id":1,"do":"join","key":' + USER_TOKEN + "}") as { error: string });
  expect(answers.at(-2)!.ok).toMatchObject({ done: false, next: "app" }); // connected, and may get faster
  expect(answers.at(-1)).toMatchObject({ error: "unknown" });
  answers.push(await send({ ...step, step: "connect", field: "skip" }));
  const apps = () => (s.state() as unknown as { apps: object[] }).apps;
  expect(apps()).toEqual([expect.objectContaining({ app: "lark" }), expect.objectContaining({ app: "slack", connected: true })]);
  expect(desk.trial()).toBeTrue();
  expect(await more()).toMatchObject({ live: false, more: { next: "wide" } });
  // Whoever asks for channels hears it if the key is not for them.
  await send({ ...step, step: "connect", field: "wide" });
  answers.push(await send({ ...step, step: "connect", field: "user", key: USER_TOKEN }));
  expect(answers.at(-1)!.ok).toMatchObject({ done: false, wrong: expect.stringContaining("channels:history") });
  slack.scopes = WIDE;
  answers.push(await send({ ...step, step: "connect", field: "user", key: USER_TOKEN }));
  expect(await more()).toMatchObject({ live: false, about: expect.stringContaining("Channels"), more: { next: "start" } });
  answers.push(await send({ ...step, step: "connect", field: "app", key: APP_TOKEN }));
  expect(answers.at(-1)!.ok).toMatchObject({ done: true, live: true });
  expect(await more()).not.toHaveProperty("more");
  answers.push(await send({ ...step, step: "disconnect" }));
  expect(answers.at(-1)!.ok).toMatchObject({ done: true, text: expect.stringContaining("ended the user token") });
  expect(apps().at(-1)).toMatchObject({ app: "slack", connected: false });
  for (const k of [USER_TOKEN, APP_TOKEN, BOT_TOKEN]) expect(JSON.stringify(answers)).not.toContain(k);
});

test("an app from before Slack is told nothing of it", async () => {
  main.others.push(desk);
  await live();
  const s = new AppSession(main, { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); } });
  const shown = async (more: object) => { await s.handle(JSON.stringify({ id: 1, do: "hello", protocol: PROTOCOL, people: true, ...more })); const x = s.state() as unknown as { apps: { app: string }[]; chats: { app: string }[] }; return [x.apps.map((a) => a.app), x.chats.map((c) => c.app)]; };
  expect(await shown({})).toEqual([["lark", "wechat", "dingtalk"], []]);
  expect(await shown({ apps: ["lark", "wechat", "dingtalk", "slack"] })).toEqual([["lark", "wechat", "dingtalk", "slack"], ["slack"]]);
});

test("texts are written and read as Slack has them", () => {
  expect(escaped("a < b && c > d")).toBe("a &lt; b &amp;&amp; c &gt; d");
  expect(readable("<@U1> see <#C1|general> <!here> <mailto:a@b.c|a@b.c> <https://x.y> &lt;ok&gt;", (id) => (id === "U1" ? "Ann" : undefined))).toBe("@Ann see #general @here a@b.c https://x.y <ok>");
});

test("a follow-up asks in the direct chat, and the answer ends it", async () => {
  setSystemTime(new Date(2026, 11, 30, 10));
  await connect();
  desk.ready(); desk.setTrial(false);
  desk.exec = async () => "";
  main.exec = async () => "";
  answer = { decision: "ask", why: "", text: "Is the login fix done?", beyond: false, over: false };
  const t = await desk.api.resolve("person", "Ann");
  note(desk, { target: t, time: "in 10 minutes", wish: "is the login fix done" });
  const look = async (ms: number) => { later(ms); await desk.round(main); await followups(main, desk, Date.now()); };
  for (const ms of [601_000, 5_000, 5_000]) await look(ms);
  expect(sends()).toHaveLength(1);
  const f = () => desk.get<Followup>("follow:1")!;
  expect(f()).toMatchObject({ state: "waiting", chat: DM, sent: { text: "Is the login fix done?" } });
  slack.add("Yes, merged");
  await look(120_000);
  expect(f()).toMatchObject({ state: "done", result: "answered" });
  expect(sends()).toHaveLength(1);
});

test("the daily report has the chats where something was sent for the user, whole, and waits for Slack a little", async () => {
  await live();
  slack.add("Is login back?");
  await rounds(6);
  slack.add("thanks", ANN);
  slack.add("typed by hand", ME, DM2);
  main.others.push(desk);
  main.api.get = (async () => ({ messages: [] })) as never;
  const ledger = new Ledger(":memory:"), history = { glance() {}, list: () => [], doing: () => undefined, statuses: () => [], path: () => undefined } as never;
  const deps = dailyDeps(main, ledger, history), signal = new AbortController().signal, end = Date.now() + 1000;
  // Counted without a word to Slack.
  const asked = slack.calls.length;
  expect(await deps.sent(T0, end, signal)).toMatchObject([{ app: "slack", chat: DM, who: "slack:" + ANN, name: "Ann", text: "", agent: true }]);
  expect(slack.calls).toHaveLength(asked);
  const words = async () => (await deps.gather(T0, end, signal))!.words;
  expect((await words()).map((w) => [w.text, w.mine, w.agent, w.name, w.who]).reverse()).toEqual([["Is login back?", false, false, "Ann", "slack:" + ANN], ["Yes, it is back", true, true, "Ann", "slack:" + ANN], ["thanks", false, false, "Ann", "slack:" + ANN]]);
  // The same message is counted once.
  ledger.record((await deps.sent(T0, end, signal))!); ledger.record(await words());
  expect(ledger.db.query("select count(*) n from sent").get()).toEqual({ n: 1 });
  expect(await desk.said(main, T0 - 60_000, T0 - 1)).toEqual([]);
  // For what is still open, just the chats asked for, whoever wrote.
  expect((await desk.said(main, end - 60_000, end, [DM])).map((w) => w.text)).not.toBeEmpty();
  expect(await desk.said(main, T0, end, ["oc_other"])).toEqual([]);
  // What a session sent with the command is told apart from what the user typed, also where nobody is covered.
  expect((await words()).some((w) => w.chat === DM2)).toBeFalse();
  mkdirSync(join(process.env.OCS_HOME!, "lark"), { recursive: true });
  writeFileSync(join(process.env.OCS_HOME!, "lark", "agent-sent.jsonl"), "");
  const quiet = console.log;
  console.log = () => {};
  try {
    const sent = (await send(slackRunner(userTokenFile(env), slack.fetch), "send", ["--user", BOB, "--text", "from a session"], "en"))!;
    expect(sent).toMatchObject({ chat: DM2, direct: true });
    await slackWake("en").sent!(sent, { ...process.env, CLAUDE_CODE_SESSION_ID: "1a2b3c4d-0000-4000-8000-000000000000" });
  } finally { console.log = quiet; }
  expect((await words()).filter((w) => w.chat === DM2).map((w) => [w.text, w.agent, w.by]).reverse()).toEqual([["typed by hand", false, undefined], ["from a session", true, "claude-1a2b3c4d"]]);
  // Private life is where the user put it.
  move(main, "slack:" + ANN, "life");
  expect((await words()).filter((w) => w.life).map((w) => w.chat)).toEqual([DM, DM, DM]);
  // Slack is not there: the day waits, but not for long.
  slack.down = true;
  later(2 * 60_000);
  expect(await deps.gather(T0, end, signal)).toBeNull();
  later(3 * 3_600_000);
  expect((await deps.gather(T0, end, signal))!.words).toEqual([]);
  slack.down = false;
  desk.set("paused", Date.now());
  expect(await desk.said(main, T0, end)).toEqual([]);
  ledger.close();
});

test("what the user is told in their own chat is not in the daily report", async () => {
  await live();
  const own = (await desk.own())!, before = Date.now();
  await own.send("One thing waits for your decision", "00000000-0000-4000-8000-000000000001");
  expect(sends().at(-1)!.args.text).toContain("One thing waits");
  expect(desk.counted(main, T0, Date.now() + 1000)).toEqual([]);
  // Nor what a session told them there.
  mkdirSync(join(process.env.OCS_HOME!, "lark"), { recursive: true });
  writeFileSync(join(process.env.OCS_HOME!, "lark", "agent-sent.jsonl"), "");
  await slackWake("en").sent!({ id: slack.add("done", ME, OWN).ts, chat: OWN, direct: true } as never, { ...process.env, CLAUDE_CODE_SESSION_ID: "1a2b3c4d-0000-4000-8000-000000000000" });
  expect((await desk.said(main, before - 1000, Date.now() + 1000)).map((w) => w.text)).toEqual([]);
});

test("rationed, the daily report takes no page away from on-call", async () => {
  slack.rationed = true;
  await live();
  slack.add("Is login back?");
  await rounds(20);
  expect(sends()).toHaveLength(1);
  const pages = slack.of("conversations.history").length;
  const got = await desk.said(main, T0, Date.now()).catch((e: Error) => e.message);
  expect(slack.of("conversations.history")).toHaveLength(pages);
  expect((got as { text: string; agent: boolean }[]).map((w) => [w.text, w.agent]).sort()).toEqual([["Is login back?", false], ["Yes, it is back", true]]);
});

const toMe = "<@" + ME + "> is login back?";
const channel = async (tokens?: string) => { slack.scopes = WIDE; expect(await connect(tokens)).toMatchObject({ ok: true, account: { channels: true } }); await desk.command("cover group general"); desk.setTrial(false); later(1_000); };

test("everybody in the workspace is found, also without a chat, and by another name", async () => {
  await connect();
  desk.ready();
  expect(desk.book()).toBe("directory");
  expect((await desk.whois("ann")).map((p) => p.name)).toEqual(["Ann"]);
  expect(await desk.whois("lee")).toMatchObject([{ name: "Ann", match: "Ann Lee" }]);
  expect(await desk.whois(" ")).toEqual([]);
});

test("channels are asked for only by who wants them", async () => {
  const scopes = (wide: boolean) => JSON.parse(new URL(manifestLink(wide)).searchParams.get("manifest_json")!) as { oauth_config: { scopes: { user: string[] } }; settings: { event_subscriptions: { user_events: string[] } } };
  expect([scopes(true).oauth_config.scopes.user, scopes(true).settings.event_subscriptions.user_events]).toEqual([["im:history", "im:read", "im:write", "users:read", "chat:write", "channels:history", "channels:read", "groups:history", "groups:read"], ["message.im", "message.channels", "message.groups"]]);
  expect(await connectSlack(USER_TOKEN, env, undefined, slack.fetch, true)).toEqual({ ok: false, problem: "scopes", missing: ["channels:history", "channels:read", "groups:history", "groups:read"] });
  await connect();
  expect((await desk.command("cover group general").catch((e: Error) => e.message))).toContain("shikigami slack connect channels");
  expect(await desk.candidates("group")).toEqual({ items: [] });
  slack.scopes = WIDE;
  await connect();
  expect((await desk.candidates("group")).items.map((t) => t.name)).toEqual(["#qa", "#general"]);
  expect((await desk.search("group", "gen")).map((t) => t.name)).toEqual(["#general"]);
});

test("in a channel only a mention is answered, in its thread, and what follows there", async () => {
  await channel(USER_TOKEN + " " + APP_TOKEN);
  await rounds(1, 0);
  await until(() => slack.lines.size === 1);
  slack.add("lunch anyone?", ANN, GENERAL);
  const root = slack.add(toMe, ANN, GENERAL);
  await until(() => desk.api.heed.size === 1);
  await rounds(6);
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("is login back?");
  expect(prompts[0]).not.toContain("lunch");
  expect(prompts[0]).toContain("Group conversation");
  expect(sends().map((c) => c.args)).toEqual([{ channel: GENERAL, text: "Yes, it is back", thread_ts: root.ts }]);
  // An answer there goes on without a mention; one in another thread does not begin anything.
  const other = slack.add("release at three", BOB, GENERAL);
  slack.add("fine", ANN, GENERAL, { thread_ts: other.ts });
  answer = { reply: "The export is next", why: "" };
  slack.add("and the export?", BOB, GENERAL, { thread_ts: root.ts });
  await until(() => desk.api.heed.size > 0);
  await Bun.sleep(30);
  await rounds(6);
  expect(sends().map((c) => c.args.thread_ts)).toEqual([root.ts, root.ts]);
  expect(desk.api.heed.size).toBe(0);
  // The channel is one line for the user, and opens as such.
  expect(desk.status().coverage.groups).toMatchObject([{ name: "#general", chat: GENERAL }]);
  expect(desk.address(GENERAL + "/" + root.ts)).toBe("slack://channel?team=" + TEAM + "&id=" + GENERAL);
  // The report has it as a conversation in a channel.
  const words = await desk.said(main, T0, Date.now());
  expect(words.map((w) => [w.text, w.direct, w.where, w.name, w.agent]).reverse()).toEqual([["@Me is login back?", false, "#general", "Ann", false], ["Yes, it is back", false, "#general", "", true], ["and the export?", false, "#general", "Bob", false], ["The export is next", false, "#general", "", true]]);
  // Taken back: nothing more, not in the threads either.
  await desk.command("take back group general");
  slack.add("and now?", ANN, GENERAL, { thread_ts: root.ts });
  slack.add(toMe, ANN, GENERAL);
  await Bun.sleep(50);
  await rounds(4);
  expect(sends()).toHaveLength(2);
});

test("without events channels are looked through once a minute, threads too; programs and the user's own answers count", async () => {
  await channel();
  const old = slack.add("deploy?", BOB, GENERAL);
  await rounds(1, 61_000);
  slack.add("<@" + ME + "|me> can you look?", ANN, GENERAL, { thread_ts: old.ts });
  slack.add(toMe, BOT, GENERAL, { bot_id: "B0OTHER" });
  const mine = slack.add(toMe, BOB, GENERAL);
  slack.add("yes", ME, GENERAL, { thread_ts: mine.ts });
  await rounds(8);
  expect(sends().map((c) => c.args.thread_ts)).toEqual([old.ts]);
  expect(room(GENERAL + "/" + mine.ts)?.status).not.toBe("delivered");
  const looks = slack.of("conversations.history").length;
  await rounds(1, 1_000); await rounds(1, 1_000);
  expect(slack.of("conversations.history").length - looks).toBeLessThanOrEqual(1);
});

const waitIn = (chat: string, ts: string) => registerWatch({ id: chat + "/" + ts, chat, as: "user", owner: "claude-1a2b3c4d", ttlMs: 3_600_000, chatWide: false, once: false, thread: chat + "/" + ts, position: null }, process.env, Date.now(), SLACK_CHAT);

test("a thread in a direct chat is answered in the thread", async () => {
  await live(USER_TOKEN + " " + APP_TOKEN);
  await rounds(1, 0);
  await until(() => slack.lines.size === 1);
  const mine = slack.add("deployed", ME);
  later(6 * 60_000);
  slack.add("is it live?", ANN, DM, { thread_ts: mine.ts });
  await until(() => desk.api.heed.size === 1);
  await rounds(6);
  expect(sends().map((c) => c.args)).toEqual([{ channel: DM, text: "Yes, it is back", thread_ts: mine.ts }]);
});

test("in a channel a session has the thread it waits in, and on-call the others", async () => {
  await channel();
  const theirs = slack.add("tests are red", ME, GENERAL);
  waitIn(GENERAL, theirs.ts);
  slack.add("<@" + ME + "> which ones?", ANN, GENERAL, { thread_ts: theirs.ts });
  const other = slack.add(toMe, BOB, GENERAL);
  later(61_000);
  await rounds(6);
  expect(sends().map((c) => c.args.thread_ts)).toEqual([other.ts]);
});

test("for dates, a chat that Slack rationed away is read the next time, and what was written before is not lost", async () => {
  await live();
  await desk.command("cover Bob");
  slack.add("Lunch on Friday at noon?");
  slack.add("The report is due on Monday", BOB, DM2);
  slack.rationed = true;
  const source = deskSource(main, desk), stop = new AbortController().signal;
  const first = (await source.read(T0 - 3_600_000, stop, []))!;
  expect(first.map((m) => [m.text, m.where, m.by])).toEqual([["Lunch on Friday at noon?", "Ann", "slack:" + ANN]]);
  later(11 * 60_000);
  const next = (await source.read(Date.now() - 60_000, stop, []))!;
  expect(next.map((m) => [m.text, m.where, m.late])).toEqual([["The report is due on Monday", "Bob", true]]);
});

const waiting = () => waitingView([desk], Date.now(), () => [], new Set()).map((x) => [x.name, x.text]);
const glance = async () => { main.api.glance = async () => {}; main.others = [desk]; setSystemTime(Date.now() + 6 * 60_000); wantWaiting(main, Date.now()); await lookForWaiting(main); };

test("who waits is seen in what Slack says of each direct chat, and no chat is opened", async () => {
  expect(await connect()).toMatchObject({ ok: true });
  desk.ready();
  slack.add("Is login back?");
  await glance();
  expect(waiting()).toEqual([["Ann", "Is login back?"]]);
  expect(slack.of("conversations.history")).toEqual([]);
  later(1000);
  slack.add("yes", ME);
  await glance();
  expect(waiting()).toEqual([]);
});
