// Answers for a session that is closed, and nobody took over: the user hears whose they are and since when they wait (#200).
import type { ChatApp, Locale } from "../../i18n.ts";
import { DINGTALK_CHAT } from "../dingtalk/chat.ts";
import type { ChatPlatform } from "../types.ts";
import { WECHAT_CHAT } from "../wechat/chat.ts";
import { LARK_CHAT } from "./chat.ts";
import type { Say } from "./notify.ts";
import { keyOf } from "./people.ts";
import { readState, updateState, type Orphans, type WakeState } from "../../wake.ts";

const CHATS: Record<ChatApp, ChatPlatform> = { lark: LARK_CHAT, wechat: WECHAT_CHAT, dingtalk: DINGTALK_CHAT };
/** Several messages in a row are told once. */
export const GATHER_MS = 60_000;
/** `lark status` shows one that nobody answered for this long; then it is dropped. */
const KEEP_MS = 86_400_000;

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 5);
const words: Record<Locale, (x: Orphans, where: string | undefined, minutes: number, /** A session can be told to take over what another one watched. */ hand: boolean) => string> = {
  zh: (x, where, n, hand) => "⚠️ " + x.name + (x.p2p ? " 私聊里" : " 在群" + (where ? "「" + where + "」" : "里")) + "回了 " + x.items.length + " 条，还没人看。最早一条 " + clock(x.items[0]!.at) + "，等了 " + n + " 分钟。原来盯回复的会话（" + x.owner + "）已经关了，也找不到开它的会话。你可以自己回" + (hand ? "，或者跟任意一个会话说「接手 " + x.owner + " 盯的消息」。" : "。"),
  en: (x, where, n, hand) => "⚠️ Nobody has seen " + x.items.length + " message(s) from " + x.name + (x.p2p ? " in your direct chat" : where ? " in the group “" + where + "”" : " in a group") + ". The first came at " + clock(x.items[0]!.at) + ", " + n + " min ago. The session that waited for them (" + x.owner + ") is closed, and so is the one that opened it. Answer yourself" + (hand ? ", or tell any session “take over what " + x.owner + " watched”." : "."),
  ja: (x, where, n, hand) => "⚠️ " + x.name + " さんから" + (x.p2p ? "個人チャットに" : where ? "グループ「" + where + "」に" : "グループに") + "返信が " + x.items.length + " 件あり、まだ誰も見ていません。最初は " + clock(x.items[0]!.at) + "（" + n + " 分前）です。待っていたセッション（" + x.owner + "）は閉じていて、それを開いたセッションも見つかりません。ご自身で返信" + (hand ? "するか、どれかのセッションに「" + x.owner + " の監視を引き継いで」と伝えてください。" : "してください。"),
  es: (x, where, n, hand) => "⚠️ Nadie ha visto " + x.items.length + " mensaje(s) de " + x.name + (x.p2p ? " en vuestro chat directo" : where ? " en el grupo «" + where + "»" : " en un grupo") + ". El primero llegó a las " + clock(x.items[0]!.at) + ", hace " + n + " min. La sesión que los esperaba (" + x.owner + ") está cerrada, y la que la abrió tampoco está. Responde tú" + (hand ? ", o di a cualquier sesión «encárgate de lo que vigilaba " + x.owner + "»." : "."),
};

/** Without an answer from the user's account so far. */
export const orphaned = (state: WakeState): { chat: string; owner: string; name: string; ids: string[] }[] =>
  Object.entries(state.orphans ?? {}).flatMap(([chat, x]) => (x.items.length > 0 ? [{ chat, owner: x.owner, name: x.name, ids: x.items.map((i) => i.id) }] : []));

const heads: Record<Locale, (x: Orphans, minutes: number) => { title: string; body: string }> = {
  zh: (x, n) => ({ title: x.name + " 的消息没人看", body: x.items.length + " 条，等了 " + n + " 分钟。盯回复的会话已经关了" }),
  en: (x, n) => ({ title: "Nobody has seen what " + x.name + " wrote", body: x.items.length + " message(s), waiting for " + n + " min. The session that waited for them is closed" }),
  ja: (x, n) => ({ title: x.name + " さんのメッセージが未確認です", body: x.items.length + " 件、" + n + " 分待っています。返信を待っていたセッションは閉じています" }),
  es: (x, n) => ({ title: "Nadie ha visto lo que escribió " + x.name, body: x.items.length + " mensaje(s), hace " + n + " min. La sesión que los esperaba está cerrada" }),
};
/** The notification about a chat. */
export const unseenId = (chat: string): string => "unseen:" + chat;

/** Tells the user once for each chat, and takes it back when they answered or the session is there again. */
export async function tellOrphans(env: NodeJS.ProcessEnv, lang: Locale, now: number, deps: { /** Where the messages are; Lark unless said. */ app?: ChatApp; tell: (text: string, about: Say) => Promise<void>; clear: (id: string) => void; title: (chat: string) => Promise<string | null>; log: (line: string) => void }): Promise<void> {
  const app = deps.app ?? "lark", P = CHATS[app];
  const all = Object.entries(readState(env, P).orphans ?? {}), over = (x: Orphans) => x.items.length === 0 || now - x.items.at(-1)!.at >= KEEP_MS, gone = all.filter(([, x]) => over(x));
  if (gone.length > 0) {
    updateState(env, P, (s) => { for (const [chat, x] of Object.entries(s.orphans ?? {})) if (over(x)) delete s.orphans![chat]; });
    for (const [chat, x] of gone) if (x.told !== undefined) deps.clear(unseenId(chat));
  }
  for (const [chat, x] of all) {
    if (over(x) || x.told !== undefined || now - x.since < GATHER_MS) continue;
    const where = x.p2p ? undefined : (await deps.title(chat).catch(() => null)) ?? undefined, minutes = Math.max(0, Math.round((now - x.items[0]!.at) / 60_000));
    // Marked first, so that a failure never repeats it in every round.
    updateState(env, P, (s) => { const y = s.orphans?.[chat]; if (y !== undefined) y.told = now; });
    await deps.tell(words[lang](x, where, minutes, app === "lark"), { id: unseenId(chat), tier: "fault", ...heads[lang](x, minutes), group: "chat:" + chat, open: { chat, app }, ...(x.p2p && x.from !== undefined ? { who: keyOf(app, x.from) } : {}) }).catch((e) => deps.log("orphans: " + String(e)));
    deps.log("told the user: " + x.items.length + " message(s) in " + chat + " were for " + x.owner + ", which is closed");
  }
}
