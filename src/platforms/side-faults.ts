// What the desks beside Lark do alike when something goes wrong: nobody is left to believe that all is well.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { APPS, type ChatApp, type Locale } from "../i18n.ts";
import type { RoundContext, WakeCli } from "../wake-cli.ts";
import { liveAddresses, spawnerOf } from "../wake-cli.ts";
import { readState, updateState, type WakeState } from "../wake.ts";
import { DINGTALK_CHAT } from "./dingtalk/chat.ts";
import { clear, tell } from "./lark/notify.ts";
import { tellOrphans } from "./lark/orphans.ts";
import { Desk, home } from "./lark/oncall.ts";
import type { ChatPlatform } from "./types.ts";
import { SLACK_CHAT } from "./slack/chat.ts";
import { TELEGRAM_CHAT } from "./telegram/chat.ts";
import { splitChat } from "./wechat/accounts.ts";
import { WECHAT_CHAT } from "./wechat/chat.ts";
import { WHATSAPP_CHAT } from "./whatsapp/chat.ts";

type Side = Exclude<ChatApp, "lark">;
/** Where each app keeps who waits for an answer. */
export const CHATS: Record<Side, ChatPlatform> = { wechat: WECHAT_CHAT, dingtalk: DINGTALK_CHAT, slack: SLACK_CHAT, telegram: TELEGRAM_CHAT, whatsapp: WHATSAPP_CHAT };

/** An app that could not be read for this long is said, once until it works again. */
export const TROUBLE_MS = 10 * 60_000;
const trouble: Record<Locale, (app: string, minutes: number, why: string) => string> = {
  en: (a, n, why) => a + " could not be read for " + n + " min, so nobody answers there for you now. Reason: " + why,
  zh: (a, n, why) => a + "已经 " + n + " 分钟读不到消息，这段时间没人替你回。原因：" + why,
  ja: (a, n, why) => a + " のメッセージを " + n + " 分間読めていません。その間は代わりに返信できません。原因: " + why,
  es: (a, n, why) => "No se puede leer " + a + " desde hace " + n + " min, así que ahora nadie responde por ti ahí. Motivo: " + why,
};
/** Said through the main desk, like a lost sign-in, and taken back the same way: when "asked-login" is gone. */
export function sayTrouble(desk: Desk & { app: Side }, main: Desk, since: number, lang: Locale, now = Date.now()): void {
  const why = desk.get<string | null>("error");
  if (!why || desk.get("asked-login") || now - since < TROUBLE_MS) return;
  desk.set("asked-login", true);
  main.set("alert:" + desk.app + ":" + (desk.acct ? desk.acct + "~" : "") + "login", { text: trouble[lang](desk.called(lang), Math.round((now - since) / 60_000), why), name: desk.called(lang), id: randomUUID(), owner: main.me() });
}

/** Where on-call keeps the things of the account that a chat belongs to. */
export const sideDir = (app: Side, chat: string): string => { const { account } = app === "wechat" ? splitChat(chat) : { account: "" }; return join(home(), account ? app + "~" + account : app); };

/** Without the watches whose session is closed while somebody's answer lies unread: on-call may see to those chats. */
export function withoutClosed(s: WakeState): WakeState {
  const lost = (chat: string, owner: string) => { const x = s.orphans?.[chat]; return x !== undefined && x.owner === owner && x.items.length > 0; };
  return s.orphans === undefined ? s : { ...s, watches: s.watches.filter((w) => !lost(w.chat, w.owner)) };
}
/** Nobody waits for an answer in this chat any more. */
export const stopWaiting = (app: Side, chat: string, env: NodeJS.ProcessEnv = process.env): boolean =>
  updateState(env, CHATS[app], (s) => { const n = s.watches.length; s.watches = s.watches.filter((w) => w.chat !== chat); return s.watches.length < n; });

/** For the wake commands of these apps: whose session is closed, and the user told where nobody took over. */
export const closedSessions = (app: Side, lang: Locale): Pick<WakeCli, "roster" | "spawner" | "round"> => ({
  roster: (env, need) => liveAddresses(env, undefined, undefined, { need, sure: true }),
  spawner: spawnerOf,
  round: async (c: RoundContext) => {
    // Where on-call was never set up nobody could be told: `status` lists it.
    if (existsSync(join(home(), "desk.sqlite")) && Object.keys(readState(c.env, CHATS[app]).orphans ?? {}).length > 0) {
      const main = new Desk();
      try {
        const sides = new Map<string, Desk | undefined>(), open = (chat: string) => { const dir = sideDir(app, chat); if (!sides.has(dir)) sides.set(dir, existsSync(join(dir, "desk.sqlite")) ? new Desk(undefined, dir) : undefined); return sides.get(dir); };
        try {
          const name = (chat: string) => { const side = open(chat); return side?.plan()?.targets[chat]?.name ?? side?.rooms().find((r) => r.target.chat === chat)?.target.name ?? null; };
          if (main.isSetUp()) await tellOrphans(c.env, lang, Date.now(), { at: { app, P: CHATS[app] }, tell: (text, about) => tell(main, text, about), clear: (id) => clear(main, id), title: async (chat) => name(chat), log: c.log });
        } finally { for (const side of sides.values()) side?.db.close(); }
      } finally { main.db.close(); }
    }
    return { errors: [], active: false, delivered: 0 };
  },
});
