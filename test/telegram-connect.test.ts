// Signing in to Telegram from the window of the app, against a Telegram that is made up.
import { beforeEach, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { errors } from "telegram";
import type { Locale } from "../src/i18n.ts";
import { TelegramSignIn, telegramAbout } from "../src/platforms/telegram/connect.ts";
import { telegramAccount, telegramSessionPath, writeSession } from "../src/platforms/telegram/gramjs.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const HASH = "0123456789abcdef0123456789abcdef", SESSION = "made-up-session", KEY = "12345\n" + HASH;
/** What Telegram answers when a code is asked for, one after the other. */
let answers: (() => unknown)[], calls: string[], made: [string, number, string][], update: (u: unknown) => void, now: number, env: NodeJS.ProcessEnv, s: TelegramSignIn, gate: Promise<void> | undefined;
const refuse = (code: string) => () => { throw new errors.RPCError(code, undefined as never, 400); };
const token = (x: string, seconds = 30) => () => ({ className: "auth.LoginToken", token: Buffer.from(x), expires: Math.floor(now / 1000) + seconds });
const success = () => ({ className: "auth.LoginTokenSuccess" });
const client = {
  connected: true,
  connect: async () => { calls.push("connect"); return true; },
  destroy: async () => { calls.push("destroy"); },
  addEventHandler: (f: (u: unknown) => void) => { update = f; },
  getMe: async () => { await gate; return { id: { toString: () => "700000009" }, firstName: "Me", lastName: "Made Up" }; },
  session: { save: () => SESSION },
  _switchDC: async (dc: number) => { calls.push("dc" + dc); },
  invoke: async (r: { className: string; token?: Buffer }) => {
    calls.push(r.className.replace("auth.", "") + (r.token ? ":" + r.token : ""));
    if (r.className === "auth.LogOut") return {};
    return answers.shift()!();
  },
};
const step = (field: string, key = "", l: Locale = "en") => s.step(key, field, l);
beforeEach(() => {
  answers = []; calls = []; made = []; now = 1_800_000_000_000; gate = undefined;
  env = { HOME: tempDir("tg-in-") };
  s = new TelegramSignIn(env, (async (...a: [string, number, string]) => { made.push(a); return client; }) as never, () => now);
});

test("what it means comes first, then the id, then a code to scan, and only then is there a sign-in", async () => {
  expect(await step("start")).toMatchObject({ done: false, next: "agree", text: expect.stringContaining("terms") });
  // One thing at a time, each with its page.
  const link = { url: "https://my.telegram.org/apps" };
  expect(await step("agree")).toMatchObject({ next: "form", link });
  expect(await step("form")).toMatchObject({ next: "copy", link });
  const last = await step("copy");
  expect(last).toMatchObject({ next: "key", ask: [{ label: "api_id" }, { label: "api_hash", secret: true }], link });
  const [id, hash] = last.ask!.map((a) => new RegExp("^(?:" + a.like + ")$")) as [RegExp, RegExp];
  expect([id.test("1234567"), hash.test(HASH)]).toEqual([true, true]);
  for (const other of ["1234", "+15550100123", "a note", HASH + "0", "12 345"]) expect([id.test(other), hash.test(other)]).toEqual([false, false]);
  expect([made, calls]).toEqual([[], []]);
  for (const bad of ["", "12345", "abc\n" + HASH, "12345\nshort", "0\n" + HASH]) expect(await step("key", bad)).toMatchObject({ next: "key", wrong: expect.stringContaining("32") });
  answers = [token("one"), token("two"), success];
  const first = await step("key", " 12345 \n" + HASH + " ");
  expect(first).toMatchObject({ next: "scan", qr: "tg://login?token=" + Buffer.from("one").toString("base64url") });
  expect(made).toEqual([["", 12345, HASH]]);
  expect((await step("scan")).qr).toBe(first.qr!);
  now += 28_000; // it is about to end
  expect((await step("scan")).qr).toBe("tg://login?token=" + Buffer.from("two").toString("base64url"));
  expect(existsSync(telegramSessionPath(env, false)!)).toBeFalse();
  update({ className: "UpdateUserStatus" });
  await step("scan");
  update({ className: "UpdateLoginToken" });
  expect(await step("scan")).toMatchObject({ done: true, text: expect.stringContaining("drafted") });
  expect(telegramAccount(env)).toMatchObject({ user: "700000009", name: "Me Made Up" });
  if (process.platform !== "win32") expect(statSync(telegramSessionPath(env)!).mode & 0o777).toBe(0o600);
  expect(calls).toEqual(["connect", "ExportLoginToken", "ExportLoginToken", "ExportLoginToken", "destroy"]);
});

test("an account in another data center, with a two-step password", async () => {
  await step("start");
  answers = [token("one"), () => ({ className: "auth.LoginTokenMigrateTo", dcId: 4, token: Buffer.from("moved") }), refuse("SESSION_PASSWORD_NEEDED")];
  await step("key", KEY);
  update({ className: "UpdateLoginToken" });
  expect(await step("scan")).toMatchObject({ next: "password", ask: [{ secret: true }] });
  expect(calls.slice(-3)).toEqual(["ExportLoginToken", "dc4", "ImportLoginToken:moved"]);
  answers = [() => { throw new errors.FloodWaitError({ request: undefined, capture: 300 }); }];
  expect(await step("password", "not this")).toMatchObject({ next: "password", wrong: expect.stringContaining("5 min") });
  answers = [refuse("PASSWORD_HASH_INVALID")];
  const wrong = await step("password", "hunter-made-up");
  expect(wrong).toMatchObject({ next: "password", wrong: "That is not the password." });
  expect(JSON.stringify(wrong)).not.toContain("hunter");
  expect(existsSync(telegramSessionPath(env, false)!)).toBeFalse();
});

test("closing the window ends it, and whoever agreed on the phone just then is signed out again", async () => {
  await step("start");
  answers = [token("one"), success];
  await step("key", KEY);
  update({ className: "UpdateLoginToken" });
  let open = () => {};
  gate = new Promise((go) => { open = go; });
  const late = step("scan");
  await Bun.sleep(1);
  expect(await step("stop")).toMatchObject({ done: false });
  open();
  expect(await late).toEqual({ done: false, text: "" });
  await Bun.sleep(1);
  expect(calls.slice(-2)).toEqual(["LogOut", "destroy"]);
  expect(existsSync(telegramSessionPath(env, false)!)).toBeFalse();
  expect(await step("scan")).toMatchObject({ next: "again" });
  expect(await step("password", "x")).toMatchObject({ next: "again" });
});

test("what Telegram refuses is said plainly, without what was typed", async () => {
  for (const [code, next, says] of [["API_ID_INVALID", "key", "Copy both again"], ["API_ID_PUBLISHED_FLOOD", "key", "published"], ["AUTH_RESTART", "again", "AUTH_RESTART"]] as const) {
    await step("start");
    answers = [refuse(code)];
    const got = await step("key", KEY);
    expect(got.next).toBe(next);
    expect(got.wrong ?? got.text).toContain(says);
    expect(JSON.stringify(got)).not.toContain(HASH);
  }
  await step("start");
  answers = [() => { throw Error("Cannot send requests while disconnected " + HASH); }];
  expect(await step("key", KEY)).toEqual({ done: false, next: "again", text: expect.stringContaining("cannot be reached") as never });
});

test("signing in again needs no new id, and the file is replaced only at the end", async () => {
  writeSession(telegramSessionPath(env, false)!, { apiId: 12345, apiHash: HASH, session: "old", user: "700000009", name: "Me" });
  await step("start");
  answers = [token("one"), refuse("API_ID_INVALID")];
  expect(await step("agree")).toMatchObject({ next: "scan" });
  expect(made).toEqual([["", 12345, HASH]]);
  expect(readFileSync(telegramSessionPath(env)!, "utf8")).toContain('"old"');
  now += 60_000;
  expect(await step("scan")).toMatchObject({ next: "key", wrong: expect.any(String) }); // the id was deleted meanwhile
});

test("every language says what it is about, and that it is a trial", async () => {
  for (const [l, trial] of [["en", "trial"], ["zh", "试用"], ["ja", "試用"], ["es", "prueba"]] as const) {
    expect(telegramAbout(l, "Me")).toContain("Me");
    expect(telegramAbout(l)).toContain(trial);
    expect((await step("start", "", l)).text).toContain(trial);
    for (const [at, page] of [["agree", "3"], ["form", "Create application"], ["copy", "api_hash"]] as const) expect((await step(at, "", l)).text).toContain(page);
  }
});
