// Connecting a mailbox from the window of the Mac app, one step at a time (../step.ts), through mail-use. The user gives
// the address; mail-use finds the servers and says which code the mailbox wants. The code comes in once, goes to mail-use
// through its stdin, and is in no argument, answer, error or log.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Locale } from "../../i18n.ts";
import { programPath } from "../../program-path.ts";
import { byUse, type Fault } from "../../recommended.ts";
import { saidBy } from "../../said.ts";
import { toolDeps } from "../../tools.ts";
import { findNotes } from "../../notes-dir.ts";
import type { Step } from "../step.ts";
import { isObject, line, mailCliPath, type Json } from "./chat.ts";
import { mailWords, providerName } from "./signin-words.ts";
import { pathOf, walker } from "./walk.ts";
import { ready } from "../../keep-tools.ts";

type Kind = "code" | "app_password" | "password";
interface Plan { email: string; kind: Kind; provider: string; like?: string; unconfirmed: boolean; url: string; imap?: string; smtp?: string }
export interface Found { email: string; from: "mail" | "profile" }
export interface MailSignInDeps {
  /** Runs mail-use and reads its JSON; null only when there is no mail-use. Without an answer the error is no_answer. */
  mail(args: string[], input?: string): Promise<Json | null>;
  /** Installs mail-use, or a newer one. */
  bring(): Promise<Fault | undefined>;
  /** The addresses in the user's personal details, those two fields and nothing else. */
  profile(): Promise<string[]>;
  /** Keeps a note with memory-use, or takes it away again; false where that is not set up. Never the code. */
  note(address: string, what: { title: string; body: string } | null): Promise<boolean>;
  /** Opens a page in the user's Chrome and clicks its way there (walk.ts); null without chrome-use. */
  walk(): ReturnType<typeof walker>;
  /** Opens a page in whichever browser they have. */
  open(url: string): unknown;
  /** bitwarden-use is installed. */
  vault(): boolean;
}

/** err is what it printed there or how it ended. That may repeat what it was given on stdin. */
function run(bin: string, args: string[], env: NodeJS.ProcessEnv, input = "", ms = 120_000): Promise<{ out: string; err: string }> {
  return new Promise((done) => {
    const p = spawn(bin, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "", late = false;
    const timer = setTimeout(() => { late = true; p.kill("SIGTERM"); }, ms);
    p.stdout.on("data", (b: Buffer) => { if (out.length < 1_000_000) out += b.toString("utf8"); });
    p.stderr.on("data", (b: Buffer) => { err = (err + b.toString("utf8")).slice(-4_000); });
    p.stdin.on("error", () => { /* it ended before it read */ });
    p.on("error", (e) => { clearTimeout(timer); done({ out: "", err: e.message }); });
    p.on("close", (code, signal) => { clearTimeout(timer); done({ out, err: late ? "no answer within " + ms / 1000 + " s" : err.trim() || "exit " + (code ?? signal) }); });
    p.stdin.end(input);
  });
}
const json = (s: string): Json | null => { try { const v: unknown = JSON.parse(s); return isObject(v) ? v : null; } catch { return null; } };
const text = (v: unknown): string => (typeof v === "string" ? v : "");

export const mailSignInDeps = (env: NodeJS.ProcessEnv, newer?: Promise<unknown>): MailSignInDeps => ({
  // One that is too old is updated first, and then goes on with what was asked.
  mail: async (args, input) => { await (newer ??= ready("mail-microsoft", env).catch(() => undefined)); const bin = mailCliPath(env); if (bin === null) return null; const r = await run(bin, [...args, "--json"], { ...env, MAIL_USE_BROWSER_AUTH: "1" }, input, args[1] === "microsoft" ? 300_000 : 120_000); return json(r.out) ?? { success: false, error_code: "no_answer", error: saidBy(r.err, input ?? "") }; },
  bring: () => byUse("mail-use", env, toolDeps(env), mailCliPath(env) === null ? "install" : "upgrade"),
  async profile() {
    const at = [".agents", ".claude"].map((d) => join(env.HOME || homedir(), d, "skills", "profile-use", "scripts", "profile_use.py")).find((p) => existsSync(p));
    const got = at === undefined ? null : json((await run("/usr/bin/python3", [at, "values", "contact.email", "contact.work_email"], env, "", 20_000)).out);
    return got === null ? [] : [text(got["contact.email"]), text(got["contact.work_email"])];
  },
  async note(address, what) {
    const bin = programPath(env, "memory-use");
    if (bin === null || findNotes(env) === null) return false;
    const key = ["--key", "shikigami-mailbox-" + address.toLowerCase()], quiet = { ...env, MEMORY_USE_NO_UPDATE_CHECK: "1" };
    return json((await run(bin, what === null ? ["forget", ...key] : ["note", "--title", what.title, "--body", what.body, "--source", "Shikigami", ...key], quiet, "", 20_000)).out)?.committed === true;
  },
  walk: () => walker(env),
  open: (url) => { spawn("/usr/bin/open", [url], { stdio: "ignore" }).on("error", () => {}); },
  vault: () => programPath(env, "bitwarden-use") !== null,
});

const ADDRESS = /^[^@\s"\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i, HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
/** In the order of the names in walk.ts. */
const LOCALES: Locale[] = ["zh", "en", "ja", "es"];
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

/** What mail-use said was wrong. A mail-use that is there and fails is not one that is missing: installing it again does not help. */
const broke = (r: Json, l: Locale, secret = ""): string => {
  const w = mailWords[l], why = saidBy(text(r.error) || text(r.error_code), secret);
  return w.broke(why) + (/\b(?:EACCES|EPERM|EROFS)\b|permission denied/i.test(why) ? "\n" + w.noWrite : "");
};
/** One from before it could be asked. */
const tooOld = (r: Json): boolean => r.success === true || /unknown (?:command|option)/i.test(text(r.error));

const nameOf = (p: Plan, l: Locale): string => providerName(p.provider, l) || p.email.slice(p.email.indexOf("@") + 1);

const microsoft = {
  en: { ask: "Sign in on Microsoft’s website. Only mail-use keeps the authorization in the Mac keychain. Shikigami never asks for your Microsoft password.", open: "Continue to Microsoft", wait: "Finish signing in to Microsoft in the browser", done: "Microsoft mailbox connected.", failed: "The mailbox was not connected. Check the selected account and whether IMAP is enabled." },
  zh: { ask: "在微软网页上登录，授权由 mail-use 存在 Mac 钥匙串里。不要在式神里输入微软密码。", open: "去微软登录", wait: "请在浏览器里完成微软登录", done: "微软邮箱已接上。", failed: "邮箱没接上。请检查登录的账号是否正确，以及邮箱是否允许 IMAP。" },
  ja: { ask: "Microsoft のサイトでログインします。認証情報は mail-use が Mac のキーチェーンに保存します。ここにはパスワードを入力しないでください。", open: "Microsoft でログイン", wait: "ブラウザでログインを完了してください", done: "Microsoft のメールを接続しました。", failed: "接続できませんでした。アカウントと IMAP の設定を確認してください。" },
  es: { ask: "Inicia sesión en la web de Microsoft. mail-use guarda la autorización en el llavero del Mac. No escribas aquí tu contraseña.", open: "Continuar a Microsoft", wait: "Termina de iniciar sesión en el navegador", done: "Buzón de Microsoft conectado.", failed: "No se pudo conectar el buzón. Comprueba la cuenta y el acceso IMAP." },
};
export class MailSignIn {
  private plan?: Plan;
  private microsoftEmail = "";
  private store: "" | "bitwarden" = "";
  /** What was entered before mail-use had to be installed. */
  private email = "";
  /** There is a mail-use, from before it could do this. */
  private old = false;
  /** What goes on, or came of it. A newer one takes its place, and what an older one finds is let go of. */
  private work?: { says: (l: Locale) => string; out?: (l: Locale) => Step };
  /** Codes that were refused, hashed, while the window is open: a provider locks an account that tries the same again and again. */
  private refused = new Set<string>();
  /** Ends the clicks in Chrome. */
  private walking?: AbortController;
  constructor(private d: MailSignInDeps, private connected: () => unknown = () => {}) {}

  async step(key: string, field: string | undefined, l: Locale): Promise<Step> {
    const w = mailWords[l], plan = this.plan;
    switch (field) {
      case "start": case "again": this.stop(); return this.address(l);
      case "wait": {
        const at = this.work;
        if (!at) return this.address(l);
        if (!at.out) return { done: false, next: "wait", text: at.says(l) };
        this.work = undefined;
        return at.out(l);
      }
      case "bring": return this.go(l, (m) => mailWords[m].bringing, async () => {
        const fault = await this.d.bring();
        if (fault) return (m) => ({ ...this.lacking(m), wrong: fault === "download" ? mailWords[m].notBrought : mailWords[m].notInstalled });
        return this.email === "" ? (m) => this.address(m) : this.look(this.email);
      });
      case "see": return this.go(l, (m) => mailWords[m].seeing, async () => { const { all, bad } = await this.found(); return (m) => ({ ...this.address(m, all), ...(bad ? { wrong: broke(bad, m) } : {}) }); });
      case "microsoft": {
        const email = this.microsoftEmail;
        if (!email || email !== this.email || this.work) return this.address(l);
        this.microsoftEmail = "";
        return this.go(l, m => microsoft[m].wait, async () => {
          const result = await this.d.mail(["account", "microsoft", email]);
          if (result?.success !== true || !isObject(result.account) || text(result.account.email).toLowerCase() !== email.toLowerCase() || result.stored !== "keychain")
            return m => ({ ...this.address(m), wrong: microsoft[m].failed });
          await this.connected();
          const limited = isObject(result.checked) && isObject(result.checked.smtp) && result.checked.smtp.success === false;
          return m => ({ done: true, text: microsoft[m].done + (limited ? " " + mailWords[m].noSending : "") });
        });
      }
      case "address": {
        this.microsoftEmail = "";
        this.plan = undefined;
        const email = key.trim();
        if (!ADDRESS.test(email)) return { ...this.address(l), wrong: w.badAddress };
        return this.go(l, (m) => mailWords[m].looking, () => this.look(email));
      }
      case "servers": {
        const [imap = "", smtp = ""] = key.split("\n").map((x) => x.trim());
        if (!plan) return this.address(l);
        if (!HOST.test(imap) || !HOST.test(smtp)) return { ...this.servers(l), wrong: w.why.no_such_server };
        this.plan = { ...plan, imap, smtp };
        return this.code(l);
      }
      case "page": {
        if (!plan?.url) return this.address(l);
        this.walking?.abort();
        const { signal } = (this.walking = new AbortController());
        void (async () => { if (!(await this.d.walk()?.(plan.url, pathOf(plan.provider), signal).catch(() => false)) && !signal.aborted) this.d.open(plan.url); })();
        return this.code(l);
      }
      case "vault": this.store = this.store === "" ? "bitwarden" : ""; return plan ? this.code(l) : this.address(l);
      case "code": {
        const secret = key.trim();
        if (!plan) return this.address(l);
        if (secret === "" || this.refused.has(digest(secret))) return { ...this.code(l), wrong: w.same };
        return this.go(l, (m) => mailWords[m].checking, () => this.enter(plan, secret, l));
      }
      default: this.stop(); return { done: false, text: "" };
    }
  }
  stop(): void { this.microsoftEmail = ""; this.walking?.abort(); this.email = ""; this.plan = undefined; this.work = undefined; this.store = ""; this.refused.clear(); }

  private go(l: Locale, says: (l: Locale) => string, job: () => Promise<(l: Locale) => Step>): Step {
    const at: NonNullable<MailSignIn["work"]> = (this.work = { says });
    void job().catch(() => (m: Locale) => ({ ...this.address(m), wrong: mailWords[m].why.failed! })).then((out) => { at.out = out; });
    return { done: false, next: "wait", text: says(l) };
  }
  private address(l: Locale, found?: Found[]): Step {
    const w = mailWords[l], ask = [{ label: w.address }];
    if (!found) return { done: false, next: "address", text: w.about, ask, also: { label: w.see, next: "see" } };
    return { done: false, next: "address", text: found.length === 0 ? w.none : w.pick, ask, pick: found.map((x) => ({ label: x.email + "\n" + w.from[x.from], next: x.email })) };
  }
  private lacking(l: Locale): Step { const w = mailWords[l]; return { done: false, next: "bring", text: this.old ? w.renew : w.bring, button: this.old ? w.renewIt : w.bringIt }; }
  private servers(l: Locale): Step { const w = mailWords[l]; return { done: false, next: "servers", text: w.unknown, ask: [{ label: w.imap }, { label: w.smtp }] }; }
  private code(l: Locale): Step {
    const w = mailWords[l], p = this.plan!, vault = this.store !== "", name = nameOf(p, l), path = pathOf(p.provider), walks = path.length > 0 && this.d.walk() !== null;
    return {
      done: false, next: "code", text: [...(p.unconfirmed ? [w.unconfirmed] : []), w.code[p.kind](name), ...(walks ? [w.walks(path.map((x) => x[LOCALES.indexOf(l)] ?? x[0]!).join(" → "))] : []), vault ? w.vaulted : w.kept].join("\n"), ask: [{ label: w.field[p.kind], secret: true, ...(p.like ? { like: p.like } : {}) }],
      ...(p.url ? { link: { url: p.url, label: w.open(name), ...(walks ? { next: "page" } : {}) } } : {}), ...(this.d.vault() ? { also: { label: vault ? w.toKeychain : w.toVault, next: "vault" } } : {}),
    };
  }

  /** Mailboxes on this Mac that mail-use does not have yet. bad: mail-use could not look. */
  private async found(): Promise<{ all: Found[]; bad?: Json }> {
    const [apple, own] = await Promise.all([this.d.mail(["apple-mail", "status"]), this.d.profile().catch(() => [])]);
    const rows = Array.isArray(apple?.accounts) ? apple.accounts.filter(isObject) : [], had = new Set(rows.filter((x) => x.in_mail_use === true).map((x) => text(x.email).toLowerCase()));
    const all = [...rows.filter((x) => x.in_apple_mail === true).map((x): Found => ({ email: text(x.email), from: "mail" })), ...own.map((email): Found => ({ email, from: "profile" }))];
    const bad = apple !== null && apple.success === false && !tooOld(apple) ? { bad: apple } : {};
    return { ...bad, all: all.filter((x) => { const k = x.email.toLowerCase(); return ADDRESS.test(k) && !had.has(k) && had.add(k); }).slice(0, 12) };
  }
  private async look(email: string): Promise<(l: Locale) => Step> {
    this.email = email;
    const r = await this.d.mail(["account", "plan", email]), kind = text(r?.kind);
    this.old = r !== null && kind === "" && tooOld(r);
    if (r === null || this.old) return (l) => this.lacking(l);
    if (r.exists === true) return (l) => ({ ...this.address(l), wrong: mailWords[l].had });
    if (r.success === true && r.provider === "outlook" && kind === "microsoft_oauth") {
      return l => {
        this.microsoftEmail = email;
        return { done: false, next: "microsoft", text: microsoft[l].ask, button: microsoft[l].open };
      };
    }
    if (r.provider === "outlook" || kind === "microsoft_oauth") return l => ({ ...this.address(l), wrong: mailWords[l].microsoft });
    if (r.error_code === "unsupported_provider") return (l) => ({ ...this.address(l), wrong: r.provider === "outlook" ? mailWords[l].microsoft : mailWords[l].web });
    if (kind === "") return (l) => ({ ...this.address(l), wrong: broke(r, l) });
    const url = text(r.url);
    this.plan = { email, kind: kind === "code" || kind === "app_password" ? kind : "password", provider: text(r.provider), url: url.startsWith("https://") ? url : "", ...(text(r.like) ? { like: text(r.like) } : {}), unconfirmed: r.unconfirmed === true };
    return (l) => (r.success === true ? this.code(l) : this.servers(l));
  }
  private async enter(p: Plan, secret: string, l: Locale): Promise<(l: Locale) => Step> {
    const r = await this.d.mail(["account", "add", p.email, "--password-stdin", ...(p.imap && p.smtp ? ["--imap-host", p.imap, "--smtp-host", p.smtp] : []), ...(this.store ? ["--store", this.store] : [])], secret + "\n");
    if (r?.success === true) {
      this.walking?.abort();
      const latest = isObject(r.latest) ? line(r.latest.subject, 60) : "", checked = isObject(r.checked) && isObject(r.checked.smtp) ? r.checked.smtp.success : true;
      await this.connected();
      const m = mailWords[l], noted = await this.d.note(p.email, m.note(p.email, nameOf(p, l), m.field[p.kind])).catch(() => false);
      return (l) => { const w = mailWords[l]; return { done: true, text: [latest ? w.done(p.email, latest) : w.empty(p.email), ...(checked === false ? [w.noSending] : []), ...(noted ? [w.noted] : []), ...(r.stored === "file" && process.platform === "darwin" ? [w.plain] : [])].join("\n") }; };
    }
    if (r === null) { this.old = false; return (l) => this.lacking(l); }
    const reason = r.error_code === "secret_store_failed" ? "store" : text(r.reason);
    if (r.error_code === "auth_failed" && reason !== "blocked_for_now") this.refused.add(digest(secret));
    return (l) => ({ ...this.code(l), wrong: mailWords[l].why[reason] ?? broke(r, l, secret) });
  }
}
