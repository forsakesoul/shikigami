// Answers for a session that is closed, and nobody took over: the user hears whose they are and since when they wait (#200).
import type { Locale } from "../../i18n.ts";
import { readState, updateState, type Orphans, type WakeState } from "../../wake.ts";

/** Several messages in a row are told once. */
export const GATHER_MS = 60_000;
/** Told this often at most for one chat. */
export const TELL_MS = 15 * 60_000;
/** `lark status` shows one that nobody answered for this long. */
const KEEP_MS = 86_400_000;

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 5);
const words: Record<Locale, (x: Orphans, where: string | undefined, minutes: number) => string> = {
  zh: (x, where, n) => "⚠️ " + x.name + (x.p2p ? " 私聊里" : " 在群" + (where ? "「" + where + "」" : "里")) + "回了 " + x.items.length + " 条，还没人看。最早一条 " + clock(x.items[0]!.at) + "，等了 " + n + " 分钟。原来盯回复的会话（" + x.owner + "）已经关了，也找不到开它的会话。你可以自己回，或者跟任意一个会话说「接手 " + x.owner + " 盯的消息」。",
  en: (x, where, n) => "⚠️ Nobody has seen " + x.items.length + " message(s) from " + x.name + (x.p2p ? " in your direct chat" : where ? " in the group “" + where + "”" : " in a group") + ". The first came at " + clock(x.items[0]!.at) + ", " + n + " min ago. The session that waited for them (" + x.owner + ") is closed, and so is the one that opened it. Answer yourself, or tell any session “take over what " + x.owner + " watched”.",
  ja: (x, where, n) => "⚠️ " + x.name + " さんから" + (x.p2p ? "個人チャットに" : where ? "グループ「" + where + "」に" : "グループに") + "返信が " + x.items.length + " 件あり、まだ誰も見ていません。最初は " + clock(x.items[0]!.at) + "（" + n + " 分前）です。待っていたセッション（" + x.owner + "）は閉じていて、それを開いたセッションも見つかりません。ご自身で返信するか、どれかのセッションに「" + x.owner + " の監視を引き継いで」と伝えてください。",
  es: (x, where, n) => "⚠️ Nadie ha visto " + x.items.length + " mensaje(s) de " + x.name + (x.p2p ? " en vuestro chat directo" : where ? " en el grupo «" + where + "»" : " en un grupo") + ". El primero llegó a las " + clock(x.items[0]!.at) + ", hace " + n + " min. La sesión que los esperaba (" + x.owner + ") está cerrada, y la que la abrió tampoco está. Responde tú, o di a cualquier sesión «encárgate de lo que vigilaba " + x.owner + "».",
};

/** Without an answer from the user's account so far, whether they were told or not. */
export const orphaned = (state: WakeState): { chat: string; owner: string; name: string; ids: string[] }[] =>
  Object.entries(state.orphans ?? {}).flatMap(([chat, x]) => (x.items.length > 0 ? [{ chat, owner: x.owner, name: x.name, ids: x.items.map((i) => i.id) }] : []));

export async function tellOrphans(env: NodeJS.ProcessEnv, lang: Locale, now: number, deps: { tell: (text: string) => Promise<void>; title: (chat: string) => Promise<string | null>; log: (line: string) => void }): Promise<void> {
  const all = Object.entries(readState(env).orphans ?? {}), old = (x: Orphans) => x.items.length === 0 ? now - (x.told ?? 0) >= TELL_MS : x.items.every((i) => i.told === true && now - i.at >= KEEP_MS);
  if (all.some(([, x]) => old(x))) updateState(env, (s) => { for (const [chat, x] of Object.entries(s.orphans ?? {})) if (old(x)) delete s.orphans![chat]; });
  for (const [chat, x] of all) {
    const items = x.items.filter((i) => i.told !== true);
    if (items.length === 0 || now - x.since < GATHER_MS || now - (x.told ?? -Infinity) < TELL_MS) continue;
    const where = x.p2p ? undefined : (await deps.title(chat).catch(() => null)) ?? undefined, ids = new Set(items.map((i) => i.id));
    // Marked first, so that a failure never repeats it in every round.
    updateState(env, (s) => { const y = s.orphans?.[chat]; if (y !== undefined) { for (const i of y.items) if (ids.has(i.id)) i.told = true; y.told = now; y.since = now; } });
    await deps.tell(words[lang]({ ...x, items }, where, Math.max(0, Math.round((now - items[0]!.at) / 60_000)))).catch((e) => deps.log("orphans: " + String(e)));
    deps.log("told the user: " + items.length + " message(s) in " + chat + " were for " + x.owner + ", which is closed");
  }
}
