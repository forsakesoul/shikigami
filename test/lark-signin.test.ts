// Connecting Lark from the window of the app, with a lark-cli that is made up.
import { beforeEach, expect, test } from "bun:test";
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { scopesOf } from "../src/platforms/lark/scopes.ts";
import { LarkSignIn, larkWords, pageIn, type Account, type LarkSignInDeps } from "../src/platforms/lark/lark-signin.ts";

type Run = { args: string[]; killed: boolean; says(t: string): void; ends(code: number): void };
const w = larkWords.en, LOGIN = ["auth", "login", "--scope", scopesOf("login")];
const APP = "https://open.larksuite.com/page/cli?user_code=AAAA-BBBB&from=cli", ALLOW = "https://accounts.larksuite.com/oauth/v1/device/verify?user_code=CCCC";
let runs: Run[], here: boolean, app: boolean, plan: boolean, signedIn: boolean, taken: number, granted: number, inTheWay: "notes" | "other" | undefined, d: LarkSignInDeps, account: Account, s: LarkSignIn;
beforeEach(() => {
  runs = []; here = app = true; plan = signedIn = false; taken = granted = 0; inTheWay = undefined;
  account = { had: () => plan, ready: () => signedIn, take: async () => { taken++; return inTheWay; }, granted: () => { granted++; } };
  d = { here: () => here, install: async () => { here = true; return undefined; }, hasApp: () => app, start: (args) => {
    const child = Object.assign(new EventEmitter(), { stderr: new PassThrough(), kill: () => { run.killed = true; return true; } }) as unknown as ChildProcess;
    const run: Run = { args, killed: false, says: (t) => { (child.stderr as PassThrough).write(t); }, ends: (code) => { child.emit("close", code); } };
    runs.push(run);
    return child;
  } };
  s = new LarkSignIn(account, d);
});
const step = (field: string, l: "en" | "zh" = "en") => s.step(field, l), tick = () => Bun.sleep(5);

test("installs, creates the app and signs in, with a link and a code for each page", async () => {
  here = app = false;
  expect(await step("start")).toEqual({ done: false, next: "agree", text: w.twice + "\n\n" + w.tool, also: { label: w.intl, next: "other" } });
  expect(runs).toHaveLength(0); // nothing before the user agreed
  expect(await step("agree")).toMatchObject({ next: "wait", text: w.fetching });
  await tick();
  expect(runs[0]!.args).toEqual(["config", "init", "--new", "--brand", "lark"]);
  runs[0]!.says("█▀▀█\nOpen this:\n\n  " + APP.slice(0, 40)); await tick();
  expect(await step("wait")).toMatchObject({ next: "wait", text: w.opening }); // half of a link is none
  runs[0]!.says(APP.slice(40) + "\n\nwaiting"); await tick();
  expect(await step("wait")).toEqual({ done: false, next: "scan", text: w.app, qr: APP, link: { url: APP, label: w.open } });
  app = true; runs[0]!.ends(0); await tick();
  expect(runs[1]!.args).toEqual(LOGIN);
  runs[1]!.says("  " + ALLOW + "\n"); await tick();
  expect(await step("scan")).toMatchObject({ next: "scan", text: w.allow, qr: ALLOW });
  expect(taken).toBe(0);
  runs[1]!.ends(0); await tick();
  expect(await step("scan")).toEqual({ done: true, live: true, text: w.done });
  expect(taken).toBe(1);
});

test("Feishu for those who read Chinese, and the other one on request", async () => {
  app = false;
  for (const [l, field, brand] of [["zh", "agree", "feishu"], ["zh", "other", "lark"], ["en", "other", "feishu"]] as const) {
    await step("start", l); await step(field, l); await tick();
    expect(runs.at(-1)!.args.at(-1)).toBe(brand);
    runs.at(-1)!.ends(1); await tick();
    await step("again", l); await tick();
    expect(runs.at(-1)!.args.at(-1)).toBe(brand);
  }
});

test("with an app there is one page, and signing in again keeps what is set up", async () => {
  expect(await step("start")).toEqual({ done: false, next: "agree", text: w.once });
  plan = true;
  expect((await step("start")).text).toBe(w.again);
  await step("agree"); await tick();
  expect(runs[0]!.args).toEqual(LOGIN);
  runs[0]!.says(ALLOW + "\n"); await tick();
  expect((await step("wait")).text).toBe(w.page);
  inTheWay = "other"; runs[0]!.ends(0); await tick();
  expect(await step("scan")).toMatchObject({ done: false, next: "again", text: w.why.other });
  inTheWay = undefined; await step("again"); await tick();
  runs[1]!.ends(0); await tick();
  expect(await step("wait")).toMatchObject({ done: true, text: w.back });
});

test("signed in and only a message to oneself is missing: no page is opened a second time", async () => {
  signedIn = true; inTheWay = "notes";
  await step("agree"); await tick();
  expect(await step("wait")).toMatchObject({ next: "again", text: w.why.notes });
  inTheWay = undefined;
  await step("again"); await tick();
  expect(await step("wait")).toMatchObject({ done: true });
  expect(runs).toHaveLength(0);
});

test("a no, nobody there, no network and a failed download are told apart", async () => {
  for (const [said, why] of [["app registration denied by user", "denied"], ["device code expired, please try again", "time"], ["dial tcp: lookup x: no such host", "offline"], ["something else", "failed"]] as const) {
    await step("agree"); await tick();
    runs.at(-1)!.says(ALLOW + "\n"); await tick();
    runs.at(-1)!.says(said); await tick();
    runs.at(-1)!.ends(3); await tick();
    expect(await step("scan")).toMatchObject({ done: false, next: "again", text: w.why[why] + (why === "failed" ? "\n" + said : "") });
  }
  const n = runs.length;
  here = false; d.install = async () => "check";
  await step("again"); await tick();
  expect(await step("wait")).toMatchObject({ next: "again", text: w.lacks.check });
  expect(runs).toHaveLength(n);
});

test("closing the window ends lark-cli, and nothing goes on afterwards", async () => {
  app = false;
  await step("agree"); await tick();
  await step("stop");
  expect(runs[0]!.killed).toBeTrue();
  runs[0]!.ends(0); await tick();
  expect(runs).toHaveLength(1);
  expect(taken).toBe(0);
  here = false;
  let give = () => {};
  d.install = () => new Promise((done) => { give = () => done(undefined); });
  await step("agree"); await step("stop"); give(); await tick();
  expect(runs).toHaveLength(1);
});

test("only a page of Lark's own is shown", () => {
  expect(pageIn("see https://evil.example/open.feishu.cn/x \n")).toBeUndefined();
  expect(pageIn("https://feishu.cn.evil.example/x \n")).toBeUndefined();
  expect(pageIn("  https://open.feishu.cn/page/cli?user_code=A-B&x=1\n")).toBe("https://open.feishu.cn/page/cli?user_code=A-B&x=1");
});

test("for the calendar only that is asked for, also of somebody who is signed in", async () => {
  plan = signedIn = true;
  expect(await step("calendar")).toEqual({ done: false, next: "agree", text: w.calendar.read });
  expect(runs).toHaveLength(0);
  await step("agree"); await tick();
  const [auth, login, flag, scopes] = runs[0]!.args;
  expect([auth, login, flag]).toEqual(["auth", "login", "--scope"]);
  expect(scopes!.split(" ").every((x) => /^calendar:[\w.:]+:read$/.test(x))).toBeTrue(); // nothing that writes
  runs[0]!.says(ALLOW + "\n"); await tick();
  expect(await step("wait")).toMatchObject({ next: "scan", text: w.calendarPage, qr: ALLOW });
  // Refused, and tried again: still for the calendar.
  runs[0]!.says("access denied"); runs[0]!.ends(3); await tick();
  expect(await step("scan")).toMatchObject({ next: "again", text: w.why.denied });
  expect(granted).toBe(0);
  await step("again"); await tick();
  expect(runs[1]!.args).toEqual(runs[0]!.args);
  runs[1]!.ends(0); await tick();
  expect(await step("wait")).toEqual({ done: true, live: true, text: w.granted });
  expect(granted).toBe(1);
  // To keep one there it has to write, and an ordinary sign-in afterwards is one again.
  expect((await step("calendar-write")).text).toBe(w.calendar.write);
  await step("agree"); await tick();
  expect(runs[2]!.args[3]).toContain("calendar:calendar.event:create");
  signedIn = false;
  await step("start"); await step("agree"); await tick();
  expect(runs[3]!.args).toEqual(LOGIN);
});

test("agreed with another account: nothing is taken for granted", async () => {
  plan = signedIn = true; inTheWay = "other";
  await step("calendar"); await step("agree"); await tick();
  runs[0]!.ends(0); await tick();
  expect(await step("wait")).toMatchObject({ next: "again", text: w.why.other });
  expect(granted).toBe(0);
});
