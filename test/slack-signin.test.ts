// Connecting Slack with Slack's own command line, against one that is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOCALES, type Locale } from "../src/i18n.ts";
import { appTokenFile, madeApp, slackAccount, userTokenFile } from "../src/platforms/slack/connect.ts";
import { official, officialRunner, PACKAGES, toolDir, type Run } from "../src/platforms/slack/official.ts";
import { walk } from "../src/platforms/slack/setup.ts";
import { CODE, lookAgain, SlackSignIn, slackWaiting, type SignInDeps } from "../src/platforms/slack/signin.ts";
import { signInWords } from "../src/platforms/slack/signin-words.ts";
import { APP_TOKEN, FakeSlack, TEAM, USER_TOKEN, WIDE } from "./slack-server.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const SIGNIN = "xoxe.xoxp-made-up-sign-in", RENEW = "xoxe-made-up-renewal", TICKET = "MADEUPTICKET01", RIGHT = "JDt1IK7X", APP = "A0MADEUP01";
let slack: FakeSlack, env: NodeJS.ProcessEnv, base: string, calls: string[], argv: string[], now: number, connected: number, d: SignInDeps, s: SlackSignIn;
/** What Slack says to an installation, one after the other; the last one stays. */
let installs: object[], over: Record<string, object | null>, org: boolean, offline: boolean, gripe: string, hold: Record<string, Promise<void>>;
const fine = { ok: true, app_id: APP, api_access_tokens: { user: USER_TOKEN, app_level: APP_TOKEN } }, no = (error: string) => ({ ok: false, error });
const run = (dir: string): Run => async (args, token) => {
  argv.push(args.join(" "));
  const out = (stdout: string, code = 0) => ({ code, stdout, stderr: "" }), keys = join(dir, "credentials.json"), what = args[0] === "api" ? args[1]! : args.slice(0, 2).join(" ");
  calls.push(what);
  await hold[what];
  if (offline) return { code: 1, stdout: "", stderr: gripe };
  if (what === "login --no-prompt") return out("\nRun the following slash command\n\n/slackauthticket " + TICKET + "\n\n");
  if (what === "login --ticket") {
    if (args[2] !== TICKET || args[4] !== RIGHT) return out("", 1);
    writeFileSync(keys, JSON.stringify({ [TEAM]: { token: SIGNIN, refresh_token: RENEW, team_id: TEAM, is_enterprise_install: org } }));
    return out("signed in");
  }
  if (what === "auth logout") { writeFileSync(keys, "{}"); return out("gone"); }
  if (what === "auth list") return out("");
  if (token !== SIGNIN) return out(JSON.stringify(no("invalid_auth")), 1);
  const said = Object.hasOwn(over, what) ? over[what] : what === "apps.developerInstall" ? (installs.length > 1 ? installs.shift()! : installs[0]!) : what === "apps.manifest.create" ? { ok: true, app_id: APP, credentials: { client_secret: "made-up-secret" } } : { ok: true };
  return said === null ? out("", 1) : out(JSON.stringify(said), (said as { ok: boolean }).ok ? 0 : 1);
};
const step = (field: string, key = "", l: Locale = "en") => s.step(key, field, l);
const settle = async () => { let r = await step("wait"); for (let i = 0; r.next === "wait" && i < 200; i++) { await Bun.sleep(2); r = await step("wait"); } return r; };
const toCode = async (first = "start") => { await step(first); await step("agree"); return settle(); };
/** What is left of a sign-in on this computer. */
const left = () => readdirSync(base).filter((x) => x.startsWith("slack-signin-") || x === "slack-waiting");
const deleted = () => calls.includes("apps.delete");
beforeEach(() => {
  slack = new FakeSlack(); slack.scopes = "identify,im:history,im:read,im:write,users:read,chat:write";
  env = { HOME: tempDir("slack-in-") }; base = join(env.HOME!, ".config", "shikigami"); mkdirSync(base, { recursive: true });
  calls = []; argv = []; installs = [fine]; over = {}; hold = {}; org = offline = false; gripe = ""; now = Date.now(); connected = 0;
  d = { program: async () => ({ bin: "/made-up/slack" }), runner: (_, dir) => run(dir), fetch: slack.fetch, now: () => now, desktop: () => true };
  s = new SlackSignIn(env, () => { connected++; }, d);
});
afterEach(async () => { s.stop(); await s.ending; await slack.stop(); });

test("one command, one code: the app is made, both tokens are kept and the sign-in ends", async () => {
  expect(await step("start")).toMatchObject({ done: false, next: "agree", text: expect.stringContaining("only drafted"), also: { next: "manual" } });
  expect(calls).toEqual([]); // nothing before the user agreed
  await step("agree");
  const form = await settle();
  expect(form).toMatchObject({ next: "code", link: { url: "slack://open", copy: "/slackauthticket " + TICKET } });
  expect(form.ask![0]).toMatchObject({ like: CODE });
  expect(await step("code", "not a code!")).toMatchObject({ next: "code", wrong: expect.stringContaining("not the code"), link: { copy: form.link!.copy } });
  expect(await step("code", " " + RIGHT + "\n")).toMatchObject({ next: "wait" });
  expect(await settle()).toMatchObject({ done: true, live: true });
  expect(connected).toBe(1);
  expect([readFileSync(userTokenFile(env), "utf8").trim(), readFileSync(appTokenFile(env), "utf8").trim()]).toEqual([USER_TOKEN, APP_TOKEN]);
  expect(statSync(userTokenFile(env)).mode & 0o077).toBe(0);
  expect(calls).toEqual(["login --no-prompt", "login --ticket", "apps.manifest.create", "apps.developerInstall", "auth logout"]);
  expect([left(), madeApp(env, TEAM)]).toEqual([[], APP]);
  // No token as an argument, where any program could see it.
  expect(argv.join("\n")).not.toMatch(/xox|xapp-/);
});

test("the app is used again, so that a free workspace does not fill up; channels are one permission more", async () => {
  await toCode(); await step("code", RIGHT); await settle();
  calls = []; argv = []; slack.scopes = WIDE;
  expect(await step("wide")).toMatchObject({ next: "agree", text: expect.stringContaining("every channel") });
  await step("agree"); await settle(); await step("code", RIGHT);
  expect(await settle()).toMatchObject({ done: true });
  expect(calls).toContain("apps.manifest.update");
  expect(calls).not.toContain("apps.manifest.create");
  expect(argv.find((x) => x.includes("manifest.update"))).toContain("channels:history");
  expect(slackAccount(env)?.channels).toBe(true);
  // Deleted at Slack meanwhile: a new one.
  over["apps.manifest.update"] = no("app_not_found"); calls = [];
  await toCode(); await step("code", RIGHT);
  expect(await settle()).toMatchObject({ done: true });
  expect(calls).toContain("apps.manifest.create");
});

test("whatever goes wrong is said, and leaves no sign-in and no app behind", async () => {
  const w = signInWords.en;
  const tryIt = async (code = RIGHT) => { calls = []; await toCode(); await step("code", code); const r = await settle(); await s.ending; expect([left(), slackAccount(env)]).toEqual([[], null]); return r; };
  expect(await tryIt("WRONGcode1")).toMatchObject({ next: "again", text: w.why.code, also: { next: "manual" } });
  org = true;
  expect((await tryIt()).text).toBe(w.why.org);
  org = false; over = { "apps.manifest.create": no("service_limits_exceeded") };
  expect((await tryIt()).text).toBe(w.why.full);
  over = { "apps.manifest.create": no("restricted_action") };
  expect((await tryIt()).text).toBe(w.why.slack + " (restricted_action)");
  expect(deleted()).toBe(false);
  over = {};
  for (const [answer, text] of [[no("app_approval_request_denied"), w.why.denied], [{ ok: true, api_access_tokens: { app_level: APP_TOKEN } }, w.why.slack + " (no user token)"], [no("<b>" + SIGNIN), w.why.slack]] as const) {
    installs = [answer];
    const r = await tryIt();
    expect(r.text === text || text.startsWith(r.text)).toBe(true);
    expect([calls.includes("auth logout"), deleted()]).toEqual([true, true]);
    expect(JSON.stringify(r)).not.toMatch(/xox|xapp-/);
  }
  installs = [fine]; slack.scopes = "identify,im:history";
  expect((await tryIt()).text).toContain("im:read");
  expect(deleted()).toBe(true);
  // Its program gets nowhere. Slack answers: the program says whether it is too old, or what else. It does not: the network.
  offline = true;
  expect(await toCode()).toMatchObject({ next: "again", text: w.why.broke + " (exit 1)" });
  gripe = "Error: mkdir: permission denied";
  expect(await toCode()).toMatchObject({ next: "again", text: w.why.broke + " (Error: mkdir: permission denied)" });
  gripe = "Slack CLI update required (cli_update_required)";
  expect(await toCode()).toMatchObject({ next: "again", text: w.why.old });
  d.fetch = (async () => { throw Error("offline"); }) as unknown as typeof fetch;
  expect(await toCode()).toMatchObject({ next: "again", text: w.why.offline });
  await s.ending;
  expect(left()).toEqual([]);
});

test("closing the window signs out, at any moment", async () => {
  await toCode();
  expect(left()).toHaveLength(1);
  await step("stop"); await s.ending;
  expect(left()).toEqual([]);
  // In the middle of the work: nothing is kept, the app is deleted.
  for (const at of ["login --ticket", "apps.manifest.create", "apps.developerInstall"]) {
    let go = () => {};
    hold = { [at]: new Promise<void>((r) => { go = r; }) }; calls = [];
    await toCode(); await step("code", RIGHT);
    while (!calls.includes(at)) await Bun.sleep(1);
    await step("stop"); go(); await s.ending;
    expect([at, left(), slackAccount(env), connected, calls.at(-1), deleted()]).toEqual([at, [], null, 0, "auth logout", at !== "login --ticket"]);
  }
  hold = {};
  // Nobody comes back to a code that was given up.
  expect(await step("code", RIGHT)).toMatchObject({ next: "again", text: signInWords.en.why.time });
});

test("what a killed program left behind is signed out and deleted, one that is under way is not", async () => {
  const old = join(base, "slack-signin-old"), fresh = join(base, "slack-signin-new");
  for (const dir of [old, fresh]) { mkdirSync(dir); writeFileSync(join(dir, "credentials.json"), JSON.stringify({ [TEAM]: { token: SIGNIN, team_id: TEAM } })); }
  utimesSync(old, now / 1000 - 3600, now / 1000 - 3600);
  expect(await lookAgain(env, d)).toBeNull();
  expect([left(), calls]).toEqual([["slack-signin-new"], ["auth logout"]]);
});

const toWait = async () => { installs = [no("app_approval_request_eligible"), no("app_approval_request_pending")]; await toCode(); await step("code", RIGHT); return settle(); };
test("an admin has to approve: the request is sent, the window may close, and it goes on by itself", async () => {
  expect(await toWait()).toMatchObject({ done: false, next: "look", button: expect.any(String), text: expect.stringContaining("7 more days"), also: { next: "cancel" } });
  expect(calls).toContain("apps.approvals.requests.create");
  await step("stop"); await s.ending;
  expect([left(), slackWaiting(env), calls.includes("auth logout")]).toEqual([["slack-waiting"], now, false]);
  expect([statSync(join(base, "slack-waiting")).mode & 0o077, slackAccount(env)]).toEqual([0, null]);
  // Not asked all the time.
  calls = [];
  expect(await lookAgain(env, d)).toEqual({ at: "waiting" });
  expect(calls).toEqual([]);
  now += 11 * 60_000;
  expect(await lookAgain(env, d)).toEqual({ at: "waiting" });
  expect(calls).toEqual(["auth list", "apps.developerInstall"]);
  // Without a network it waits on.
  now += 11 * 60_000; offline = true;
  expect(await lookAgain(env, d)).toEqual({ at: "waiting" });
  offline = false; now += 86_400_000; installs = [fine];
  expect(await step("start")).toMatchObject({ next: "look", text: expect.stringContaining("6 more days") });
  expect((await Promise.all([lookAgain(env, d), lookAgain(env, d)])).map((r) => r?.at)).toEqual(["connected", "connected"]);
  expect([left(), slackAccount(env)?.team, calls.filter((c) => c === "auth logout").length]).toEqual([[], TEAM, 1]);
});

test("the wait ends after seven days, with a no, or when the user takes it back", async () => {
  const over7 = async () => { now += 7 * 86_400_000; return lookAgain(env, d); };
  const denied = async () => { now += 11 * 60_000; installs = [no("app_approval_request_denied")]; return lookAgain(env, d); };
  const back = async () => { expect(await step("cancel")).toMatchObject({ next: "agree" }); return null; };
  for (const [end, r] of [[over7, { at: "failed", why: "late" }], [denied, { at: "failed", why: "denied" }], [back, null]] as const) {
    await toWait(); calls = [];
    const got = await end();
    if (r === null) expect(got).toBeNull(); else expect(got).toMatchObject(r);
    expect(calls.slice(-3)).toEqual(["apps.approvals.requests.cancel", "apps.delete", "auth logout"]);
    expect([left(), slackWaiting(env), slackAccount(env)]).toEqual([[], null, null]);
  }
  // A window that closes while the request goes out leaves none.
  let go = () => {};
  hold = { "apps.approvals.requests.create": new Promise<void>((r) => { go = r; }) }; installs = [no("app_approval_request_eligible")]; calls = [];
  await toCode(); await step("code", RIGHT);
  while (!calls.includes("apps.approvals.requests.create")) await Bun.sleep(1);
  await step("stop"); go(); await s.ending;
  expect([left(), calls.slice(-3)]).toEqual([[], ["apps.approvals.requests.cancel", "apps.delete", "auth logout"]]);
});

test("by hand it is one page after the other", async () => {
  const like = (x: { ask?: { like?: string }[] }, t: string) => new RegExp("^(?:" + x.ask![0]!.like + ")$").test(t);
  expect(await step("manual")).toMatchObject({ next: "made", link: { url: expect.stringContaining("new_app=1") } });
  const user = await step("made");
  expect([like(user, USER_TOKEN), like(user, APP_TOKEN), like(user, RIGHT)]).toEqual([true, false, false]);
  expect(await step("user", APP_TOKEN)).toMatchObject({ next: "user", wrong: expect.stringContaining("xoxp-") });
  const app = await step("user", USER_TOKEN);
  expect([app.next, app.also?.next, connected, like(app, APP_TOKEN), like(app, USER_TOKEN)]).toEqual(["app", "skip", 1, true, false]);
  expect(await step("skip")).toMatchObject({ done: true });
  expect(await step("app", APP_TOKEN)).toMatchObject({ done: true, live: true });
  expect(calls).toEqual([]);
});

test("a copied code is taken, the command and other texts are not", () => {
  const like = (t: string) => new RegExp("^(?:" + CODE + ")$").test(t);
  expect([RIGHT, "eXaMpLeCoDe", "abcd1234"].map(like)).toEqual([true, true, true]);
  expect(["/slackauthticket " + TICKET, "password", "hello there", "https://a.b", "a".repeat(40) + "B"].map(like)).toEqual([false, false, false, false, false]);
});

test("Slack's program is kept only when it is the published one, and sees nothing of the user's own", async () => {
  const home = { HOME: tempDir("slack-tool-") }, body = new TextEncoder().encode("made up"), p = PACKAGES["darwin-arm64"]!, was = p.sha256;
  const deps = { fetch: (async () => new Response(body)) as unknown as typeof fetch, platform: "darwin", arch: "arm64", unpack: (_: string, dir: string) => { mkdirSync(join(dir, "bin")); writeFileSync(join(dir, "bin", "slack"), '#!/bin/sh\nenv\npwd\necho "$@"\n'); return true; } };
  expect(await official(home, deps)).toEqual({ lacks: "checksum" });
  expect(existsSync(toolDir(home))).toBe(false);
  expect(await official(home, { ...deps, arch: "mips" })).toEqual({ lacks: "system" });
  expect(await official(home, { ...deps, fetch: (async () => { throw Error("offline"); }) as unknown as typeof fetch })).toEqual({ lacks: "download" });
  try {
    p.sha256 = createHash("sha256").update(body).digest("hex");
    expect(await official(home, deps)).toEqual({ bin: join(toolDir(home), "slack") });
  } finally { p.sha256 = was; }
  expect(readdirSync(toolDir(home))).toEqual(["slack"]);
  const dir = tempDir("slack-own-"), r = await officialRunner(join(toolDir(home), "slack"), dir, { PATH: process.env.PATH, HOME: "/made-up", SLACK_BOT_TOKEN: "xoxb-made-up", SLACK_CONFIG_DIR: "/made-up" })(["api", "x"], SIGNIN);
  expect(r.stdout).toContain("SLACK_DISABLE_TELEMETRY=true");
  expect(r.stdout).toContain("SLACK_USER_TOKEN=" + SIGNIN);
  expect(r.stdout).toContain("--config-dir " + dir + " --skip-update --no-color api x");
  expect(r.stdout).not.toMatch(/made-up$|xoxb-/m);
});

test("the same steps in a terminal, in every language", async () => {
  for (const l of LOCALES) {
    const said: string[] = [], answers = ["y", RIGHT];
    expect(await walk(s, "start", l, async () => answers.shift()!, (t) => said.push(t), () => Bun.sleep(1))).toBe(true);
    expect(said.join("\n")).toContain("/slackauthticket " + TICKET);
    expect(said.at(-1)).toBe(signInWords[l].done);
  }
  calls = [];
  expect(await walk(s, "start", "en", async () => "", () => {})).toBe(false);
  expect(calls).toEqual([]);
});
