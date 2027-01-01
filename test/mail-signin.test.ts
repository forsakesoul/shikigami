// Connecting a mailbox from the window of the app. mail-use is a stand-in; every address and code is made up.
import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { MailSignIn, mailSignInDeps, type MailSignInDeps } from "../src/platforms/mail/signin.ts";
import { mailWords } from "../src/platforms/mail/signin-words.ts";
import { pathOf, walk } from "../src/platforms/mail/walk.ts";
import type { Json } from "../src/platforms/mail/chat.ts";
import type { CliRun } from "../src/platforms/types.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const w = mailWords.en, SECRET = "abcdefghijklmnop";
const qq = { success: true, provider: "qq", label: "QQ", kind: "code", like: "[a-z]{16}", url: "https://wx.mail.qq.com", exists: false };
function made(answers: Record<string, Json | null>, more: Partial<MailSignInDeps> = {}) {
  const calls: { args: string[]; input?: string }[] = [];
  let connected = 0;
  const s = new MailSignIn({ mail: async (args, input) => { calls.push({ args, input }); return answers[args.slice(0, 2).join(" ")] ?? null; }, bring: async () => undefined, profile: async () => [], note: async () => false, walk: () => null, open: () => {}, vault: () => false, ...more }, () => { connected++; });
  /** Sends a step and waits for what comes of it, as the window does. */
  const send = async (field: string, key = "") => { let r = await s.step(key, field, "en"); while (r.next === "wait") { await Bun.sleep(1); r = await s.step("", "wait", "en"); } return r; };
  return { s, send, calls, connected: () => connected };
}

test("an address is enough: the code goes in through stdin and shows up nowhere", async () => {
  const x = made({ "account plan": qq, "account add": { success: true, stored: "keychain", latest: { subject: "Lunch?", date: "" }, checked: { smtp: { success: true } } } });
  expect(await x.send("start")).toMatchObject({ next: "address", also: { next: "see" } });
  expect((await x.send("address", "nobody")).wrong).toBe(w.badAddress);
  const code = await x.send("address", " me@qq.com ");
  expect(code).toMatchObject({ next: "code", ask: [{ secret: true, like: "[a-z]{16}" }], link: { url: "https://wx.mail.qq.com" } });
  const done = await x.send("code", SECRET);
  expect(done).toEqual({ done: true, text: w.done("me@qq.com", "Lunch?") });
  expect(x.calls.at(-1)).toEqual({ args: ["account", "add", "me@qq.com", "--password-stdin"], input: SECRET + "\n" });
  expect(JSON.stringify([done, ...x.calls.map((c) => c.args)])).not.toContain(SECRET);
  expect(x.connected()).toBe(1);
});

test("a refused code is not tried twice, one that never reached the provider is", async () => {
  const answers: Record<string, Json | null> = { "account plan": qq, "account add": { success: false, error_code: "auth_failed", reason: "refused" } }, x = made(answers);
  await x.send("address", "me@qq.com");
  expect(await x.send("code", SECRET)).toMatchObject({ next: "code", wrong: w.why.refused! });
  const n = x.calls.length;
  expect((await x.send("code", SECRET)).wrong).toBe(w.same);
  expect(x.calls.length).toBe(n);
  answers["account add"] = { success: false, error_code: "network_error", reason: "unreachable" };
  expect((await x.send("code", "ponmlkjihgfedcba")).wrong).toBe(w.why.unreachable!);
  await x.send("code", "ponmlkjihgfedcba");
  expect(x.calls.length).toBe(n + 2);
});

test("Microsoft is said at once, unknown servers are asked for, and a mailbox that is there is not added again", async () => {
  const x = (plan: Json) => made({ "account plan": plan, "account add": { success: true, stored: "keychain", latest: null } });
  expect((await x({ success: false, error_code: "unsupported_provider", provider: "outlook", kind: "web" }).send("address", "me@corp.example")).wrong).toBe(w.microsoft);
  expect((await x({ ...qq, exists: true }).send("address", "me@qq.com")).wrong).toBe(w.had);
  const own = x({ success: false, error_code: "invalid_argument", reason: "unknown_servers", provider: "custom", kind: "password", url: "" });
  expect((await own.send("address", "me@corp.example")).next).toBe("servers");
  expect((await own.send("servers", "imap.corp.example\n--force")).wrong).toBe(w.why.no_such_server!);
  expect((await own.send("servers", "imap.corp.example\nsmtp.corp.example")).next).toBe("code");
  expect((await own.send("code", "a password")).text).toBe(w.empty("me@corp.example"));
  expect(own.calls.at(-1)!.args).toEqual(["account", "add", "me@corp.example", "--password-stdin", "--imap-host", "imap.corp.example", "--smtp-host", "smtp.corp.example"]);
});

test("addresses are looked for only when asked, each once, without those that are connected", async () => {
  let read = 0;
  const x = made({ "apple-mail status": { success: true, accounts: [{ email: "a@example.com", in_mail_use: true, in_apple_mail: true }, { email: "b@example.com", in_mail_use: false, in_apple_mail: true }] } }, { profile: async () => { read++; return ["B@example.com", "c@example.com", ""]; } });
  await x.send("start");
  expect([read, x.calls.length]).toEqual([0, 0]);
  expect((await x.send("see")).pick).toEqual([{ label: "b@example.com\nMail app", next: "b@example.com" }, { label: "c@example.com\nPersonal details", next: "c@example.com" }]);
});

test("without mail-use, or with an old one, it is installed after a yes", async () => {
  let fault: "download" | "failed" = "download";
  const x = made({}, { bring: async () => fault });
  expect(await x.send("address", "me@qq.com")).toMatchObject({ next: "bring", text: w.bring, button: w.bringIt });
  expect((await x.send("bring")).wrong).toBe(w.notBrought);
  fault = "failed";
  expect((await x.send("bring")).wrong).toBe(w.notInstalled);
  expect(await made({ "account plan": { success: false, error: "unknown command 'plan'", error_code: "invalid_argument" } }).send("address", "me@qq.com")).toMatchObject({ next: "bring", text: w.renew, button: w.renewIt });
  // It goes on with the address that was entered, and does not ask for it again.
  const answers: Record<string, Json | null> = {}, y = made(answers, { bring: async () => { answers["account plan"] = { ...qq, provider: "sina", unconfirmed: true }; return undefined; } });
  await y.send("address", "me@sina.com");
  const code = await y.send("bring");
  expect(code.next).toBe("code");
  expect(code.text).toStartWith(w.unconfirmed);
});

test("a mail-use that fails says why, and is not said to be missing or too old", async () => {
  const answers: Record<string, Json | null> = { "account plan": { success: false, error: "EACCES: permission denied, mkdir '/Users/kim/.config/mailbox'", error_code: "operation_failed" } }, x = made(answers);
  const no = await x.send("address", "me@qq.com");
  expect(no.next).toBe("address");
  expect(no.wrong).toBe(w.broke("EACCES: permission denied, mkdir '~/.config/mailbox'") + "\n" + w.noWrite);
  answers["account plan"] = { success: false, error_code: "no_answer", error: "no answer within 120 s" };
  expect((await x.send("address", "me@qq.com")).wrong).toBe(w.broke("no answer within 120 s"));
  // Its answer to the code may repeat the code.
  answers["account plan"] = qq; answers["account add"] = { success: false, error: "cannot store " + SECRET, error_code: "operation_failed" };
  await x.send("address", "me@qq.com");
  expect(await x.send("code", SECRET)).toMatchObject({ next: "code", wrong: w.broke("cannot store [secret]") });
  answers["apple-mail status"] = { success: false, error: "Mail cannot be read", error_code: "operation_failed" };
  expect((await x.send("see")).wrong).toBe(w.broke("Mail cannot be read"));
});

test.skipIf(process.platform === "win32")("the program itself: none, one that breaks, one that says nothing", async () => {
  const dir = tempDir("mail-use-"), bin = join(dir, "mail-use"), ask = (path: string) => mailSignInDeps({ HOME: dir, PATH: "/usr/bin:/bin", OCS_MAIL_CLI: path }).mail(["account", "plan", "me@qq.com"]);
  const is = (body: string) => { writeFileSync(bin, "#!/bin/sh\n" + body + "\n", { mode: 0o700 }); return ask(bin); };
  expect(await is("echo '{\"success\":false,\"error\":\"x\"}'")).toEqual({ success: false, error: "x" });
  expect(await is("echo 'dyld: library missing' >&2; exit 134")).toEqual({ success: false, error_code: "no_answer", error: "dyld: library missing" });
  expect(await is("exit 3")).toEqual({ success: false, error_code: "no_answer", error: "exit 3" });
});

test("Bitwarden only by choice, and what comes after the window closed is let go of", async () => {
  const x = made({ "account plan": qq, "account add": { success: false, error_code: "secret_store_failed" } }, { vault: () => true });
  expect((await x.send("address", "me@qq.com")).also).toEqual({ label: w.toVault, next: "vault" });
  expect((await x.send("vault")).also).toEqual({ label: w.toKeychain, next: "vault" });
  expect((await x.send("code", SECRET)).wrong).toBe(w.why.store!);
  expect(x.calls.at(-1)!.args.slice(-2)).toEqual(["--store", "bitwarden"]);
  await x.s.step("me@qq.com", "address", "en");
  await x.s.step("", "stop", "en");
  await Bun.sleep(5);
  expect((await x.s.step("", "wait", "en")).next).toBe("address");
});

test("memory-use gets the address and how it was connected, never the code", async () => {
  const notes: unknown[] = [], x = made({ "account plan": qq, "account add": { success: true, stored: "keychain", latest: null } }, { note: async (address, what) => { notes.push([address, what]); return true; } });
  await x.send("address", "me@qq.com");
  expect(notes).toEqual([]);
  expect((await x.send("code", SECRET)).text).toContain(w.noted);
  expect(notes).toEqual([["me@qq.com", { title: "Mailbox me@qq.com", body: expect.stringContaining("QQ Mail") }]]);
  expect(JSON.stringify(notes)).not.toContain(SECRET);
});

test("the page opens in Chrome where chrome-use is there, and in the usual browser where it cannot", async () => {
  const opened: string[] = [], walked: { url: string; path: string[][]; stop: AbortSignal }[] = [];
  let can = true;
  const x = made({ "account plan": qq }, { open: (url) => opened.push(url), walk: () => async (url, path, stop) => { walked.push({ url, path, stop }); return can; } });
  const code = await x.send("address", "me@qq.com");
  expect([code.link!.next, opened, walked]).toEqual(["page", [], []]);
  expect(await x.send("page")).toEqual(code);
  await Bun.sleep(1);
  expect([walked[0]!.url, walked[0]!.path, opened]).toEqual([qq.url, pathOf("qq"), []]);
  can = false;
  await x.send("page");
  await Bun.sleep(1);
  expect([walked[0]!.stop.aborted, opened]).toEqual([true, [qq.url]]);
  await x.send("stop");
  expect(walked[1]!.stop.aborted).toBe(true);
  expect((await made({ "account plan": { ...qq, provider: "gmail" } }, { walk: () => async () => true }).send("address", "me@gmail.com")).link).not.toHaveProperty("next");
});

test("in Chrome it waits for each name, clicks it, reads nothing after the last and leaves the page open", async () => {
  const said: string[][] = [];
  let users: object[] = [{ dir: "Default", connected: true, root: "/x/Google/Chrome" }, { dir: "Profile 1", connected: false, root: "/x/Google/Chrome" }], signedIn = false;
  const chrome: CliRun = async (args) => {
    const a = args.filter((x) => !["--session", "shikigami-mail", "--json"].includes(x));
    said.push(a);
    const ok = a[0] === "wait" ? signedIn : true;
    return { code: ok ? 0 : 1, stdout: JSON.stringify({ success: ok, data: { browsers: users } }), stderr: "" };
  };
  const wait = async () => { signedIn = true; };
  expect(await walk(chrome, "https://mail.example/", [["Settings"], ["IMAP"]], new AbortController().signal, wait)).toBe(true);
  for (let i = 0; i < 100 && said.at(-1)![0] !== "done"; i++) await Bun.sleep(1);
  expect(said.map((a) => a[0])).toEqual(["browsers", "--browser", "bringToFront", "wait", "wait", "find", "wait", "find", "done"]);
  expect(said.filter((a) => a[0] === "find").map((a) => a[2])).toEqual(["Settings", "IMAP"]);
  expect(said.at(-1)).toEqual(["done", "--keep"]);
  // Two that are open: which one is meant is not guessed.
  users = users.map((u) => ({ ...u, connected: true })); said.length = 0;
  expect(await walk(chrome, "https://mail.example/", [], new AbortController().signal, wait)).toBe(false);
  expect(said.length).toBe(1);
});

test("Microsoft login waits for a click and never takes a password or a provider-supplied URL", async () => {
  const email = "me@corp.example";
  const x = made({ "account plan": { success: true, kind: "microsoft_oauth", provider: "outlook", url: "https://example.invalid" },
    "account microsoft": { success: true, account: { email }, stored: "keychain", checked: { smtp: { success: false } } } });
  const step = await x.send("address", email);
  expect(step.next).toBe("microsoft");
  expect(step.ask).toBeUndefined();
  expect(JSON.stringify(step)).not.toContain("example.invalid");
  expect(x.calls).toHaveLength(1);
  const result = await x.send("microsoft");
  expect(result.done).toBe(true);
  expect(result.text).toContain(w.noSending);
  expect(x.calls[1]).toEqual({ args: ["account", "microsoft", email], input: undefined });
  await x.send("microsoft");
  expect(x.calls).toHaveLength(2);
  expect(x.connected()).toBe(1);
});
test("cancelled or mismatched Microsoft login never falls back to requesting a password", async () => {
  const x = made({ "account plan": { success: true, kind: "microsoft_oauth", provider: "outlook" },
    "account microsoft": { success: true, account: { email: "other@example.org" }, stored: "keychain" } });
  await x.send("address", "me@corp.example");
  expect((await x.send("microsoft")).next).toBe("address");
  expect(x.connected()).toBe(0);
  await x.send("address", "me@corp.example");
  x.s.stop();
  expect((await x.send("microsoft")).next).toBe("address");
  expect(x.calls).toHaveLength(3);
});
