// The chat apps besides Lark that on-call answers in. The service, the App and the tab take them from here.
import { spawnSync } from "node:child_process";
import { APPS, detectLang, type ChatApp, type Locale } from "../i18n.ts";
import type { Desk } from "./lark/oncall.ts";
import { larkCliPath } from "./lark/chat.ts";
import { Unreached } from "./lark/login.ts";
import { setup } from "./lark/oncall-setup.ts";
import { ownRound, type WithOwn } from "./own-chat.ts";
import { sideRound } from "./side-deputy.ts";
import { DingtalkTrouble, dingtalkDesk } from "./oncall-dingtalk.ts";
import { dwsPath } from "./dingtalk/dws.ts";
import { slackDesk, SlackDesk } from "./oncall-slack.ts";
import { TelegramDesk, telegramDesk } from "./oncall-telegram.ts";
import { telegramAccount } from "./telegram/gramjs.ts";
import { sayProblem } from "./slack/connect.ts";
import { slackTokenPath } from "./slack/chat.ts";
import { lookAgain } from "./slack/signin.ts";
import { signInWords } from "./slack/signin-words.ts";
import { tell } from "./lark/notify.ts";
import { maintenance } from "./wechat/hold.ts";
export { maintenance };
import { type WechatApi, WechatDesk, WechatTrouble, moreWechats, wechatDesks, type WechatStep } from "./oncall-wechat.ts";
import { wechatSetup } from "./wechat/wechat-setup.ts";
import { whatsappDesk, WhatsappDesk, WhatsappTrouble } from "./oncall-whatsapp.ts";
import { linkedOnce } from "./whatsapp/wacli.ts";
import { LOOK_MS, Silent } from "./look.ts";

/** A desk that runs in the service of another one. */
export type SideDesk = Desk & WithOwn & {
  /** Where people, requests and notifications are kept. */
  main?: Desk;
  /** Answers until the service stops. */
  follow(main: Desk): Promise<void>;
};
/** Where a chat app stands. unfit: it does not run on this computer. approval: somebody else has to allow it first, which can take days and is no fault. unclear: it could not be found out just now. */
export type Standing = { state: "ready" | "missing" | "unfit" | "signin" | "approval" | "unclear"; /** One line about what is next. */ how?: string; /** Its program did not answer in time. */ silent?: true; /** What WeChat waits for. */ step?: WechatStep };
/** The same, for one app. unclear: the last answer, as there was none now. */
export type Stands = Standing & { app: string; connected: boolean; unclear?: boolean };
export type SideApp = {
  /** Its desk, one for each account, or null where its program is not installed. later: without asking the program anything; more() finds the rest. */
  make(later?: boolean): SideDesk | SideDesk[] | null;
  /** Desks of accounts that were added since, or of a program that was installed since. */
  more?(main: Desk): Promise<SideDesk[]>;
  /** Asks the program; may take seconds. A failure counts as unclear. */
  standing(desk: Desk | undefined): Promise<Standing>;
};
/** True while an admin has to approve the app of the user and nothing else is connected. Goes on by itself once they did, and tells the user what came of it. */
export async function slackAwaits(desk: Desk | undefined, look = lookAgain, env = process.env): Promise<boolean> {
  const r = await look();
  if (r === null) return false;
  if (r.at === "waiting") return slackTokenPath(env) === null;
  const l = detectLang(), w = signInWords[l], main = (desk as SideDesk | undefined)?.main;
  if (r.at === "connected" && desk instanceof SlackDesk) desk.ready();
  const body = r.at === "connected" ? w.done : r.problem ? sayProblem(r.problem, l) : w.why[r.why];
  if (main) await tell(main, "Slack\n" + body, { tier: "fyi", title: "Slack", body, open: { page: "settings" } });
  return false;
}
const SIDE: Record<Exclude<ChatApp, "lark">, SideApp> = {
  wechat: { make: (later) => wechatDesks(later), more: async (main) => (main.others.some((d) => d.app === "wechat") ? moreWechats(main) : wechatDesks()), async standing(desk) {
    if (!desk) return { state: fitsWechat() ? "missing" : "unfit" };
    try { await desk.api.signedInAs(); return { state: "ready" }; } catch (e) {
      if (maintenance()) throw e; // what was known before the upgrade holds
      const step = e instanceof Silent ? undefined : await (desk.api as Partial<WechatApi>).step?.().catch(() => undefined), closed = e instanceof WechatTrouble && e.closed;
      if (closed || step) return { state: "signin", ...(closed ? { how: e.message } : {}), ...(step ? { step } : {}) };
      throw e;
    }
  } },
  dingtalk: { make: () => dingtalkDesk(), more: async (main) => (main.others.some((d) => d.app === "dingtalk") ? [] : [dingtalkDesk() ?? []].flat()), async standing(desk) {
    if (!desk) return { state: "missing" };
    try { await desk.api.signedInAs(); return { state: "ready" }; } catch (e) { if (e instanceof DingtalkTrouble && e.login) return { state: "signin", how: e.message }; throw e; }
  } },
  slack: { make: () => slackDesk(), async standing(desk) {
    if (await slackAwaits(desk)) return { state: "approval", how: signInWords[detectLang()].row };
    if (slackTokenPath() === null || !(desk instanceof SlackDesk)) return { state: "missing" };
    const l = detectLang(), how = desk.note(l);
    return (await desk.api.alive()) ? { state: "ready", ...(how ? { how } : {}) } : { state: "signin", how: desk.signin(l) };
  } },
  whatsapp: { make: () => whatsappDesk(), async standing(desk) {
    if (!linkedOnce() || !(desk instanceof WhatsappDesk)) return { state: "missing" };
    try { await desk.api.signedInAs(); return { state: "ready" }; } catch (e) { if (e instanceof WhatsappTrouble && e.login) return { state: "signin", how: desk.signin(detectLang()) }; throw e; }
  } },
  telegram: { make: () => telegramDesk(), async standing(desk) {
    if (telegramAccount() === null || !(desk instanceof TelegramDesk)) return { state: "missing" };
    return (await desk.api.alive()) ? { state: "ready" } : { state: "signin", how: desk.signin(detectLang()) };
  } },
};
/** What the Mac app can do for a chat app that a click does not connect yet. */
export const helping = (main: Desk) => ({
  /** Brings the app that on-call works with to the front. For WeChat never the user's everyday one. */
  async show(app: string, chat = ""): Promise<boolean> {
    const all = main.others.filter((d): d is WechatDesk => d instanceof WechatDesk && d.app === app);
    return (await (all.find((d) => chat !== "" && d.holds(chat)) ?? (all.length > 1 ? all.find((d) => d.get("failing")) : undefined) ?? all[0])?.api.open(true)) ?? false;
  },
  /** What Terminal has to run to install it and set it up, or to sign in again. */
  setup(app: string, l: Locale, state?: string): string | undefined {
    if (app === "wechat") return wechatSetup(l, process.env.PATH ?? "/usr/bin:/bin");
    const dws = app === "dingtalk" && state === "signin" ? dwsPath() : null;
    return dws === null ? undefined : "#!/bin/sh\nexec '" + dws.replaceAll("'", "'\\''") + "' auth login\n";
  },
});
/** What wechat-use needs. A shikigami for Intel under Rosetta says x64 on Apple silicon too, so macOS is asked. */
export const fitsWechat = (platform = process.platform as string, arch = process.arch as string, ask = (): string | undefined => spawnSync("sysctl", ["-n", "hw.optional.arm64"], { encoding: "utf8", timeout: 5_000 }).stdout?.trim()): boolean =>
  platform === "darwin" && (arch === "arm64" || ask() === "1");
const report = (app: string, e: unknown) => console.error(new Date().toISOString() + " " + app + " on-call: " + (e instanceof Error ? e.message : String(e)).slice(0, 300));
async function larkStanding(main: Desk): Promise<Standing> {
  if (!larkCliPath()) return { state: "missing" };
  const how = setup[detectLang()].login;
  try { await main.api.signedInAs(); return { state: "ready" }; } catch (e) {
    if (e instanceof Unreached) return { state: "unclear", how: e.message };
    if (e instanceof Error && e.message === how) return { state: "signin", how };
    throw e;
  }
}

/** The main desk with those of the other chat apps beside it. One that cannot be opened is left out. later: at once, without
 * asking any program. standings() finds what is missing then. at: told of each app before it is opened, and skip leaves some out. */
export function withApps(main: Desk, side: Record<string, Pick<SideApp, "make">> = SIDE, later = false, at: (app: string) => void = () => {}, skip: readonly string[] = []): Desk {
  for (const [app, { make }] of Object.entries(side)) {
    if (skip.includes(app)) continue;
    at(app);
    try {
      for (const desk of [make(later) ?? []].flat()) { desk.main = main; main.others.push(desk); }
    } catch (e) { report(app, e); }
  }
  return main;
}
/** Puts the desks of accounts that were added since beside the others, and says which. */
export async function widen(main: Desk, side: Record<string, Pick<SideApp, "more">> = SIDE): Promise<SideDesk[]> {
  const out: SideDesk[] = [];
  for (const [app, { more }] of Object.entries(side)) try {
    // Two looks at once must not add one twice.
    for (const d of (await more?.(main)) ?? []) if (!main.others.some((o) => o.ref === d.ref)) { d.main = main; main.others.push(d); out.push(d); } else d.db.close();
  } catch (e) { report(app, e); }
  return out;
}
/** Starts all of them; what one does never holds up another. */
export function followApps(main: Desk, again = 30_000): void {
  void (async () => { while (!main.stopping) { try { await ownRound(main); } catch (e) { report("own chat", e); } try { await sideRound(main); } catch (e) { report("deciders", e); } await Bun.sleep(5_000); } })();
  const start = (desk: SideDesk) => void (async () => {
    // An error nobody caught would end the service, and with it every other app.
    while (!main.stopping) try { return await desk.follow(main); } catch (e) { report(desk.app, e); await Bun.sleep(again); }
  })();
  for (const desk of main.others) start(desk as SideDesk);
  void (async () => { while (!main.stopping) { for (const d of await widen(main)) start(d); await Bun.sleep(60_000); } })();
}

/** Fails when it takes longer than any program may. */
async function inTime<T>(app: ChatApp, work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Silent(APPS[app].en, app)), ms); })]); } finally { clearTimeout(timer); }
}
/** How each app is asked, without those that are skipped. */
export const asks = (skip: readonly string[] = []): Record<string, (desk: Desk | undefined) => Promise<Standing>> => ({ lark: larkStanding as (d: Desk | undefined) => Promise<Standing>, ...Object.fromEntries(Object.entries(SIDE).filter(([k]) => !skip.includes(k)).map(([k, a]) => [k, a.standing])) });
/** Every chat app and where it stands. Each is looked at by itself, and told as soon as it is known. When that is unclear the last answer holds: a hiccup signs nobody out. Not that it was missing: only what is there can be unclear, such as a WeChat that waits for its activation code. */
export async function standings(main: Desk, ask = asks(), told: (s: Stands) => void = () => {}, ms = LOOK_MS + 1_000): Promise<Stands[]> {
  return Promise.all(Object.entries(ask).map(async ([app, look]) => {
    const find = () => (app === "lark" ? main : main.others.find((d) => d.app === app)), key = "standing:" + app, side = SIDE[app as keyof typeof SIDE];
    const now = await inTime(app as ChatApp, (async () => { const wide = side && widen(main, { [app]: side }); if (!find()) await wide; const s = await look(find()); await wide; return s; })(), ms)
      .catch((e): Standing => ({ state: "unclear", ...(e instanceof Silent ? { how: e.message, silent: true as const } : {}) })), last = main.get<Standing | null>(key);
    if (now.state !== "unclear") main.set(key, now);
    const s = { app, connected: !!find()?.plan(), ...(now.state === "unclear" && last && last.state !== "missing" && last.state !== "unfit" ? { ...last, ...(now.how ? { how: now.how } : {}), ...(now.silent ? { silent: now.silent } : {}), unclear: true } : now) };
    told(s);
    return s;
  }));
}
