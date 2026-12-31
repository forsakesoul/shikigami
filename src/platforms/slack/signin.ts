// Connecting Slack from the window of the Mac app or in a terminal, one step at a time (../step.ts). Slack's own command line
// signs the user in: they send one command in Slack, confirm, and copy a code. With that sign-in the app is made and
// installed in their workspace, its tokens are kept, and the sign-in ends. It stays only while an admin has to approve
// the app. The tokens are in no answer, error or log. Pasting them by hand is the other way.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Locale } from "../../i18n.ts";
import { saidBy } from "../../said.ts";
import type { Step } from "../step.ts";
import { APPS_PAGE, connectSlack, keepApp, madeApp, manifest, manifestLink, sayProblem, slackAccount, userTokenFile, type Connected } from "./connect.ts";
import { Login, official, officialRunner, type Lacks, type Run } from "./official.ts";
import { signInWords, type Why } from "./signin-words.ts";

/** Nobody waits longer than this for the code. */
const LIMIT = 10 * 60_000;
/** So long an admin has, and so often it is asked whether they approved. */
export const DAYS = 7;
const WAIT_MS = DAYS * 86_400_000, ASK_MS = 10 * 60_000;
const TRY = "slack-signin-";
export const CODE = "[A-Za-z0-9]{3,11}[A-Z0-9][A-Za-z0-9]{0,8}";

export interface SignInDeps {
  program(): Promise<{ bin: string } | { lacks: Lacks }>;
  runner(bin: string, dir: string): Run;
  fetch: typeof fetch;
  now(): number;
  /** Slack's app is on this computer, else the browser has to do. */
  desktop(): boolean;
}
export const signInDeps = (env: NodeJS.ProcessEnv, fetchImpl: typeof fetch = fetch): SignInDeps => ({
  program: () => official(env), runner: (bin, dir) => officialRunner(bin, dir, env), fetch: fetchImpl, now: Date.now,
  desktop: () => existsSync("/Applications/Slack.app") || existsSync(join(env.HOME ?? "", "Applications", "Slack.app")),
});

const base = (env: NodeJS.ProcessEnv) => dirname(userTokenFile(env));
const waitDir = (env: NodeJS.ProcessEnv) => join(base(env), "slack-waiting");
interface Waiting { bin: string; app: string; wide: boolean; /** It was made for this. */ made: boolean; since: number; asked: number }
function waiting(env: NodeJS.ProcessEnv): Waiting | null { try { return JSON.parse(readFileSync(join(waitDir(env), "waiting.json"), "utf8")) as Waiting; } catch { return null; } }
const note = (dir: string, w: Waiting) => writeFileSync(join(dir, "waiting.json"), JSON.stringify(w), { mode: 0o600 });
/** An admin has to approve the app: since when that is waited for. */
export const slackWaiting = (env: NodeJS.ProcessEnv = process.env): number | null => waiting(env)?.since ?? null;

type Outcome = { at: "connected"; got: Connected & { ok: true } } | { at: "waiting" } | { at: "failed"; why: Why; said?: string; problem?: Connected & { ok: false } };
/** Installs the app and keeps its tokens, or asks the admin where one has to approve it. go: false when nobody wants it any more. */
async function installed(login: Login, app: string, wide: boolean, ask: boolean, env: NodeJS.ProcessEnv, d: SignInDeps, go: () => boolean = () => true): Promise<Outcome> {
  const r = await login.api("apps.developerInstall", { app_id: app });
  if (r === null) return { at: "failed", why: "offline" };
  if (r.ok !== true) {
    const error = String(r.error ?? "");
    if (error === "app_approval_request_pending") return { at: "waiting" };
    if (error === "app_approval_request_eligible") {
      if (!ask) return { at: "waiting" };
      const team = typeof r.team_id === "string" && r.team_id.startsWith("T") ? { team_id: r.team_id } : {};
      const q = await login.api("apps.approvals.requests.create", { app, reason: "Shikigami, an assistant on my own computer. The app is for me alone.", ...team });
      return q?.ok === true ? { at: "waiting" } : { at: "failed", why: "admin", said: said(q) };
    }
    return { at: "failed", why: error === "app_approval_request_denied" ? "denied" : error === "service_limits_exceeded" ? "full" : "slack", said: said(r) };
  }
  const t = (r.api_access_tokens ?? {}) as Record<string, unknown>;
  if (typeof t.user !== "string" || t.user === "") return { at: "failed", why: "slack", said: "no user token" };
  if (!go()) return { at: "failed", why: "slack" };
  let got = await connectSlack([t.user, t.app_level].filter((x) => typeof x === "string" && x !== "").join(" "), env, "user", d.fetch, wide);
  // Without events Slack is looked at every few seconds, which is better than nothing.
  if (!got.ok && got.problem === "refusedApp") got = await connectSlack(t.user, env, "user", d.fetch, wide);
  if (!got.ok) return { at: "failed", why: "slack", problem: got };
  keepApp(env, got.account.team, app);
  return { at: "connected", got };
}
/** Slack's code for an error, and nothing else of what it said. */
const said = (r: Record<string, unknown> | null): string => (typeof r?.error === "string" && /^[a-z_]{3,60}$/.test(r.error) ? r.error : "");

/** Deletes what a program that was killed left behind, and signs it out. */
async function sweep(env: NodeJS.ProcessEnv, d: SignInDeps): Promise<void> {
  let all: string[] = [];
  try { all = readdirSync(base(env)).filter((x) => x.startsWith(TRY)); } catch { /* nothing yet */ }
  for (const x of all) {
    const dir = join(base(env), x);
    try {
      if (d.now() - statSync(dir).mtimeMs < 2 * LIMIT) continue;
      const p = existsSync(join(dir, "credentials.json")) ? await d.program() : null;
      if (p && "bin" in p) await new Login(dir, d.runner(p.bin, dir)).end(); else rmSync(dir, { recursive: true, force: true });
    } catch { /* the next time */ }
  }
}

const looks = new Map<string, Promise<Outcome | null>>();
/** Asks whether the admin has approved by now, at most every ten minutes. Null: nothing is waited for. */
export function lookAgain(env: NodeJS.ProcessEnv = process.env, d: SignInDeps = signInDeps(env)): Promise<Outcome | null> {
  const key = waitDir(env), on = looks.get(key);
  if (on) return on;
  const look = (async (): Promise<Outcome | null> => {
    await sweep(env, d);
    const w = waiting(env);
    if (w === null) return null;
    const login = new Login(key, d.runner(w.bin, key)), late = d.now() - w.since >= WAIT_MS;
    if (!late && d.now() - w.asked < ASK_MS) return { at: "waiting" };
    if (late) { await drop(login, w); return { at: "failed", why: "late" }; }
    note(key, { ...w, asked: d.now() });
    await login.renew();
    if (login.who() === null) { rmSync(key, { recursive: true, force: true }); return { at: "failed", why: "ended" }; }
    const r = await installed(login, w.app, w.wide, false, env, d, () => waiting(env) !== null);
    if (r.at === "waiting" || (r.at === "failed" && (r.why === "offline" || r.problem?.problem === "offline"))) return { at: "waiting" };
    if (r.at === "connected") await login.end(); else await drop(login, w);
    return r;
  })().finally(() => looks.delete(key));
  looks.set(key, look);
  return look;
}
async function drop(login: Login, w: Waiting): Promise<void> {
  await login.renew();
  await login.api("apps.approvals.requests.cancel", { app_id: w.app });
  if (w.made) await login.api("apps.delete", { app_id: w.app });
  await login.end();
}
/** The user no longer wants it: takes the request back, and deletes the app and the sign-in. */
export async function giveUp(env: NodeJS.ProcessEnv = process.env, d: SignInDeps = signInDeps(env)): Promise<void> {
  await looks.get(waitDir(env));
  const w = waiting(env);
  if (w) await drop(new Login(waitDir(env), d.runner(w.bin, waitDir(env))), w);
}

/** Slack no longer talks to this version of its program, as the program says itself. */
const OLD = /cli_update_required|(?:please |must |need to )(?:update|upgrade)|(?:update|upgrade) (?:is )?required|no longer supported|unsupported version|deprecated/i;
interface Try { login?: Login; bin?: string; ticket?: string; at: "fetching" | "code" | "making" | "over"; out?: Outcome; lacks?: Lacks; /** The code was taken, and the work ends it. */ working?: boolean; timer?: ReturnType<typeof setTimeout> }

export class SlackSignIn {
  private at?: Try;
  private wide = false;
  /** Signing out goes on after the window has closed. */
  ending: Promise<unknown> = Promise.resolve();
  constructor(private env: NodeJS.ProcessEnv = process.env, private connected: () => void = () => {}, private d: SignInDeps = signInDeps(env)) {}

  async step(key: string, field: string | undefined, l: Locale): Promise<Step> {
    const w = signInWords[l];
    switch (field) {
      case "start": case "wide": {
        this.stop();
        this.wide = field === "wide" || slackAccount(this.env)?.channels === true;
        const since = slackWaiting(this.env);
        if (since !== null) return this.pending(l, since);
        return { done: false, text: field === "wide" ? w.wide : w.about, next: "agree", also: { label: w.byHand, next: "manual" } };
      }
      case "agree": case "again": this.stop(); void this.begin(); return { done: false, next: "wait", text: w.fetching };
      case "wait": return this.now(l);
      case "code": {
        const at = this.at, code = key.trim();
        if (at?.at !== "code") return this.now(l);
        if (!/^[A-Za-z0-9]{6,20}$/.test(code)) return { ...this.form(at.ticket!, l), wrong: w.badCode };
        at.at = "making";
        void this.make(at, code);
        return { done: false, next: "wait", text: w.making };
      }
      case "look": {
        const r = await lookAgain(this.env, this.d);
        if (r === null) return this.step("", "start", l);
        return this.told(r, l);
      }
      case "cancel": await giveUp(this.env, this.d); return this.step("", "start", l);
      // By hand, one page after the other.
      case "manual": this.stop(); return { done: false, text: w.create, next: "made", link: { url: manifestLink(this.wide), label: w.createIt } };
      case "made": return this.paste("user", l);
      case "user": case "app": {
        const r = await connectSlack(key, this.env, field, this.d.fetch, field === "user" && this.wide);
        if (!r.ok) return { ...this.paste(field, l), wrong: sayProblem(r, l) };
        this.connected();
        return r.live ? { done: true, live: true, text: w.done } : this.paste("app", l);
      }
      case "skip": return { done: true, text: w.done };
      default: this.stop(); return { done: false, text: "" };
    }
  }
  /** The window has closed, or it starts over. What waits for an admin goes on. */
  stop(): void {
    const at = this.at;
    this.at = undefined;
    if (!at) return;
    clearTimeout(at.timer);
    // While it is under way the work itself cleans up.
    if (at.login && !at.working) this.ending = at.login.end().catch(() => {});
  }

  private paste(what: "user" | "app", l: Locale): Step {
    const w = signInWords[l], user = what === "user";
    return {
      done: false, text: user ? w.copyUser : w.copyApp, next: what, link: { url: APPS_PAGE, label: w.appsPage },
      ask: [{ label: user ? "User OAuth Token" : "App-Level Token", secret: true, like: user ? "(xoxe\\.)?xoxp-[A-Za-z0-9-]{10,}" : "xapp-[A-Za-z0-9-]{10,}" }],
      ...(user ? {} : { also: { label: w.skip, next: "skip" } }),
    };
  }
  private form(ticket: string, l: Locale): Step {
    const w = signInWords[l], app = this.d.desktop();
    return { done: false, text: w.send, next: "code", ask: [{ label: w.code, like: CODE }], link: { url: app ? "slack://open" : "https://app.slack.com/client", label: w.copy, copy: "/slackauthticket " + ticket } };
  }
  private pending(l: Locale, since: number): Step {
    const w = signInWords[l], left = Math.max(1, Math.ceil((since + WAIT_MS - this.d.now()) / 86_400_000));
    return { done: false, text: w.waiting(left), next: "look", button: w.look, also: { label: w.cancel, next: "cancel" } };
  }
  private now(l: Locale): Step {
    const w = signInWords[l], at = this.at;
    if (!at) return { done: false, text: w.why.time, next: "again", also: { label: w.byHand, next: "manual" } };
    if (at.at === "code") return this.form(at.ticket!, l);
    if (at.at !== "over") return { done: false, next: "wait", text: at.at === "fetching" ? w.fetching : w.making };
    this.at = undefined;
    if (at.lacks) return { done: false, text: w.lacks[at.lacks], next: at.lacks === "system" ? "manual" : "again", ...(at.lacks === "system" ? { button: w.byHand } : { also: { label: w.byHand, next: "manual" } }) };
    return this.told(at.out!, l);
  }
  private told(r: Outcome, l: Locale): Step {
    const w = signInWords[l];
    if (r.at === "connected") return { done: true, live: r.got.live, text: w.done };
    if (r.at === "waiting") return this.pending(l, slackWaiting(this.env) ?? this.d.now());
    const text = r.problem ? sayProblem(r.problem, l) : w.why[r.why] + (r.said && (r.why === "slack" || r.why === "admin" || r.why === "broke") ? " (" + r.said + ")" : "");
    return { done: false, text, next: "again", also: { label: w.byHand, next: "manual" } };
  }

  private async begin(): Promise<void> {
    const at: Try = this.at = { at: "fetching" }, mine = () => this.at === at;
    try {
      await this.ending;
      void sweep(this.env, this.d);
      const p = await this.d.program();
      if (!mine()) return;
      if ("lacks" in p) { at.lacks = p.lacks; at.at = "over"; return; }
      const dir = join(base(this.env), TRY + randomUUID().slice(0, 8));
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      at.bin = p.bin;
      at.login = new Login(dir, this.d.runner(p.bin, dir));
      const ticket = await at.login.ticket();
      if (!mine()) { await at.login.end(); return; }
      if (ticket === null) { const problem = at.login.problem; await at.login.end(); at.out = { at: "failed", ...((await this.reachable()) ? { why: OLD.test(problem) ? "old" as const : "broke" as const, said: problem } : { why: "offline" as const }) }; at.at = "over"; return; }
      at.ticket = ticket;
      at.at = "code";
      at.timer = setTimeout(() => { if (mine() && !at.working) this.stop(); }, LIMIT);
      at.timer.unref?.();
    } catch (e) { if (at.login) await at.login.end().catch(() => {}); at.out = { at: "failed", why: "broke", said: saidBy(e instanceof Error ? e.message : "") }; at.at = "over"; }
  }
  /** Slack answers, so that it is not the network. */
  private async reachable(): Promise<boolean> {
    try { return (await this.d.fetch("https://slack.com/api/api.test", { method: "POST", signal: AbortSignal.timeout(10_000) })).ok; } catch { return false; }
  }
  /** Everything that needs the sign-in, which ends with it whatever comes of it. */
  private make(at: Try, code: string): Promise<void> {
    const login = at.login!, mine = () => this.at === at, env = this.env;
    at.working = true;
    const work = (async () => {
      let out: Outcome = { at: "failed", why: "slack" }, made = "";
      try {
        if (!(await login.enter(at.ticket!, code))) { out = { at: "failed", why: "code" }; return; }
        const who = login.who()!;
        if (who.org) { out = { at: "failed", why: "org" }; return; }
        if (!mine()) return;
        const body = JSON.stringify(manifest(this.wide)), old = madeApp(env, who.team);
        let app = old !== null && (await login.api("apps.manifest.update", { app_id: old, manifest: body }))?.ok === true ? old : "";
        if (app === "") {
          const r = await login.api("apps.manifest.create", { manifest: body });
          if (r?.ok !== true || typeof r.app_id !== "string") { out = r === null ? { at: "failed", why: "offline" } : { at: "failed", why: r.error === "service_limits_exceeded" ? "full" : "slack", said: said(r) }; return; }
          app = made = r.app_id;
        }
        if (!mine()) return;
        out = await installed(login, app, this.wide, true, env, this.d, mine);
        if (!mine() && out.at === "waiting") { await login.api("apps.approvals.requests.cancel", { app_id: app }); out = { at: "failed", why: "slack" }; }
        if (out.at === "waiting") {
          note(login.dir, { bin: at.bin!, app, wide: this.wide, made: made !== "", since: this.d.now(), asked: this.d.now() });
          rmSync(waitDir(env), { recursive: true, force: true });
          renameSync(login.dir, waitDir(env));
        }
        if (out.at !== "failed") made = "";
        if (out.at === "connected") this.connected();
      } catch { out = { at: "failed", why: "slack" }; } finally {
        if (made !== "") await login.api("apps.delete", { app_id: made }).catch(() => null);
        if (out.at !== "waiting") await login.end().catch(() => {});
        at.out = out;
        at.at = "over";
      }
    })();
    this.ending = work;
    return work;
  }
}
