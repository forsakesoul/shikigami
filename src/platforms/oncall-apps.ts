// The chat apps besides Lark that on-call answers in. The service, the App and the tab take them from here.
import { detectLang, type ChatApp } from "../i18n.ts";
import type { Desk } from "./lark/oncall.ts";
import { larkCliPath } from "./lark/chat.ts";
import { setup } from "./lark/oncall-setup.ts";
import { ownRound, type WithOwn } from "./own-chat.ts";
import { DingtalkTrouble, dingtalkDesk } from "./oncall-dingtalk.ts";
import { slackDesk, SlackDesk } from "./oncall-slack.ts";
import { TelegramDesk, telegramDesk } from "./oncall-telegram.ts";
import { telegramAccount } from "./telegram/gramjs.ts";
import { slackTokenPath } from "./slack/chat.ts";
import { WechatTrouble, wechatDesk } from "./oncall-wechat.ts";

/** A desk that runs in the service of another one. */
export type SideDesk = Desk & WithOwn & {
  /** Where people, requests and notifications are kept. */
  main?: Desk;
  /** Answers until the service stops. */
  follow(main: Desk): Promise<void>;
};
/** Where a chat app stands. approval: somebody else has to allow it first, which can take days and is no fault. unclear: it could not be found out just now. */
export type Standing = { state: "ready" | "missing" | "signin" | "approval" | "unclear"; /** One line about what is next. */ how?: string };
export type SideApp = {
  /** Its desk, or null where its program is not installed. */
  make(): SideDesk | null;
  /** Asks the program; may take seconds. A failure counts as unclear. */
  standing(desk: Desk | undefined): Promise<Standing>;
};
const SIDE: Record<Exclude<ChatApp, "lark">, SideApp> = {
  wechat: { make: wechatDesk, async standing(desk) {
    if (!desk) return { state: "missing" };
    try { desk.api.identity(); return { state: "ready" }; } catch (e) { if (e instanceof WechatTrouble && e.closed) return { state: "signin", how: e.message }; throw e; }
  } },
  dingtalk: { make: dingtalkDesk, async standing(desk) {
    if (!desk) return { state: "missing" };
    try { desk.api.identity(); return { state: "ready" }; } catch (e) { if (e instanceof DingtalkTrouble && e.login) return { state: "signin", how: e.message }; throw e; }
  } },
  slack: { make: slackDesk, async standing(desk) {
    if (slackTokenPath() === null || !(desk instanceof SlackDesk)) return { state: "missing" };
    const l = detectLang(), how = desk.note(l);
    return (await desk.api.alive()) ? { state: "ready", ...(how ? { how } : {}) } : { state: "signin", how: desk.signin(l) };
  } },
  telegram: { make: telegramDesk, async standing(desk) {
    if (telegramAccount() === null || !(desk instanceof TelegramDesk)) return { state: "missing" };
    return (await desk.api.alive()) ? { state: "ready" } : { state: "signin", how: desk.signin(detectLang()) };
  } },
};
const report = (app: string, e: unknown) => console.error(new Date().toISOString() + " " + app + " on-call: " + (e instanceof Error ? e.message : String(e)).slice(0, 300));
async function larkStanding(main: Desk): Promise<Standing> {
  if (!larkCliPath()) return { state: "missing" };
  const how = setup[detectLang()].login;
  try { main.api.identity(); return { state: "ready" }; } catch (e) { if (e instanceof Error && e.message === how) return { state: "signin", how }; throw e; }
}

/** The main desk with those of the other chat apps beside it. One that cannot be opened is left out. */
export function withApps(main: Desk, side: Record<string, Pick<SideApp, "make">> = SIDE): Desk {
  for (const [app, { make }] of Object.entries(side)) {
    try {
      const desk = make();
      if (desk) { desk.main = main; main.others.push(desk); }
    } catch (e) { report(app, e); }
  }
  return main;
}
/** Starts all of them; what one does never holds up another. */
export function followApps(main: Desk, again = 30_000): void {
  void (async () => { while (!main.stopping) { try { await ownRound(main); } catch (e) { report("own chat", e); } await Bun.sleep(5_000); } })();
  for (const desk of main.others) void (async () => {
    // An error nobody caught would end the service, and with it every other app.
    while (!main.stopping) try { return await (desk as SideDesk).follow(main); } catch (e) { report(desk.app, e); await Bun.sleep(again); }
  })();
}

/** Every chat app and where it stands. When that is unclear the last answer holds: a hiccup signs nobody out. */
export async function standings(main: Desk, ask: Record<string, (desk: Desk | undefined) => Promise<Standing>> = { lark: larkStanding as (d: Desk | undefined) => Promise<Standing>, ...Object.fromEntries(Object.entries(SIDE).map(([k, a]) => [k, a.standing])) }) {
  return Promise.all(Object.entries(ask).map(async ([app, look]) => {
    const desk = app === "lark" ? main : main.others.find((d) => d.app === app), key = "standing:" + app;
    const now = await look(desk).catch((): Standing => ({ state: "unclear" })), last = main.get<Standing | null>(key);
    if (now.state !== "unclear") main.set(key, now);
    return { app, connected: !!desk?.plan(), ...(now.state === "unclear" && last ? { ...last, unclear: true } : now) };
  }));
}
