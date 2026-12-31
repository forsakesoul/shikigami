// Connecting a mailbox from the window of the app. mail-use is a stand-in; every address and code is made up.
import { expect, test } from "bun:test";
import { MailSignIn, type MailSignInDeps } from "../src/platforms/mail/signin.ts";
import { mailWords } from "../src/platforms/mail/signin-words.ts";
import type { Json } from "../src/platforms/mail/chat.ts";

const w = mailWords.en, SECRET = "abcdefghijklmnop";
const qq = { success: true, provider: "qq", label: "QQ", kind: "code", like: "[a-z]{16}", url: "https://wx.mail.qq.com", exists: false };
function made(answers: Record<string, Json | null>, more: Partial<MailSignInDeps> = {}) {
  const calls: { args: string[]; input?: string }[] = [];
  let connected = 0;
  const s = new MailSignIn({ mail: async (args, input) => { calls.push({ args, input }); return answers[args.slice(0, 2).join(" ")] ?? null; }, bring: async () => true, profile: async () => [], vault: () => false, ...more }, () => { connected++; });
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
  const x = made({}, { bring: async () => false });
  expect(await x.send("address", "me@qq.com")).toMatchObject({ next: "bring", text: w.bring });
  expect((await x.send("bring")).wrong).toBe(w.notBrought);
  // It goes on with the address that was entered, and does not ask for it again.
  const answers: Record<string, Json | null> = {}, y = made(answers, { bring: async () => { answers["account plan"] = { ...qq, provider: "sina", unconfirmed: true }; return true; } });
  await y.send("address", "me@sina.com");
  const code = await y.send("bring");
  expect(code.next).toBe("code");
  expect(code.text).toStartWith(w.unconfirmed);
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
