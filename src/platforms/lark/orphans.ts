// Answers for a session that is closed, and nobody took over: the user hears whose they are and since when they wait (#200).
import type { ChatApp, Locale } from "../../i18n.ts";
import type { ChatPlatform } from "../types.ts";
import { LARK_CHAT } from "./chat.ts";
import type { Say } from "./notify.ts";
import { keyOf } from "./people.ts";
import { readState, updateState, type Orphans, type WakeState } from "../../wake.ts";

/** Several messages in a row are told once. */
export const GATHER_MS = 60_000;
/** `lark status` shows one that nobody answered for this long; then it is dropped. */
const KEEP_MS = 86_400_000;

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 5);
const words: Record<Locale, (x: Orphans, where: string | undefined, minutes: number, /** A session can be told to take over what another one watched. */ hand: boolean) => string> = {
  zh: (x, where, n, hand) => "⚠️ " + x.name + (x.p2p ? " 私聊里" : " 在群" + (where ? "「" + where + "」" : "里")) + "回了 " + x.items.length + " 条，还没人看。最早一条 " + clock(x.items[0]!.at) + "，等了 " + n + " 分钟。" + (x.kept ? "等这条回复的 AI 会话开着，但没有收下，因为没人批准" : "等这条回复的 AI 会话已经关了") + "。你可以自己回" + (hand ? "，或者跟任意一个会话说「接手 " + x.name + " 没人看的消息」。" : "。"),
  en: (x, where, n, hand) => "⚠️ Nobody has seen " + x.items.length + " message(s) from " + x.name + (x.p2p ? " in your direct chat" : where ? " in the group “" + where + "”" : " in a group") + ". The first came at " + clock(x.items[0]!.at) + ", " + n + " min ago. The AI session that waited for them " + (x.kept ? "did not let them in: nobody approved them" : "is closed") + ". Answer yourself" + (hand ? ", or tell any session “take over the unseen messages from " + x.name + "”." : "."),
  ja: (x, where, n, hand) => "⚠️ " + x.name + " さんから" + (x.p2p ? "個人チャットに" : where ? "グループ「" + where + "」に" : "グループに") + "返信が " + x.items.length + " 件あり、まだ誰も見ていません。最初は " + clock(x.items[0]!.at) + "（" + n + " 分前）です。" + (x.kept ? "返信を待っていた AI セッションは、承認されなかったため受け取っていません" : "返信を待っていた AI セッションは閉じています") + "。ご自身で返信" + (hand ? "するか、どれかのセッションに「" + x.name + " さんの未確認メッセージを引き継いで」と伝えてください。" : "してください。"),
  es: (x, where, n, hand) => "⚠️ Nadie ha visto " + x.items.length + " mensaje(s) de " + x.name + (x.p2p ? " en vuestro chat directo" : where ? " en el grupo «" + where + "»" : " en un grupo") + ". El primero llegó a las " + clock(x.items[0]!.at) + ", hace " + n + " min. La sesión de IA que los esperaba " + (x.kept ? "no los dejó entrar: nadie los aprobó" : "está cerrada") + ". Responde tú" + (hand ? ", o di a cualquier sesión «encárgate de los mensajes sin ver de " + x.name + "»." : "."),
};

/** Without an answer from the user's account so far. */
export const orphaned = (state: WakeState): { chat: string; owner: string; name: string; ids: string[] }[] =>
  Object.entries(state.orphans ?? {}).flatMap(([chat, x]) => (x.items.length > 0 ? [{ chat, owner: x.owner, name: x.name, ids: x.items.map((i) => i.id) }] : []));

const heads: Record<Locale, (x: Orphans, minutes: number) => { title: string; body: string }> = {
  zh: (x, n) => ({ title: x.name + " 的消息没人看", body: x.items.length + " 条，等了 " + n + " 分钟。" + (x.kept ? "等回复的 AI 会话没有收下" : "等回复的 AI 会话已经关了") }),
  en: (x, n) => ({ title: "Nobody has seen what " + x.name + " wrote", body: x.items.length + " message(s), waiting for " + n + " min. The session that waited for them " + (x.kept ? "did not let them in" : "is closed") }),
  ja: (x, n) => ({ title: x.name + " さんのメッセージが未確認です", body: x.items.length + " 件、" + n + " 分待っています。" + (x.kept ? "返信を待っていたセッションは受け取っていません" : "返信を待っていたセッションは閉じています") }),
  es: (x, n) => ({ title: "Nadie ha visto lo que escribió " + x.name, body: x.items.length + " mensaje(s), hace " + n + " min. La sesión que los esperaba " + (x.kept ? "no los dejó entrar" : "está cerrada") }),
};
/** The notification about a chat. */
export const unseenId = (chat: string): string => "unseen:" + chat;

/** Tells the user once for each chat, and takes it back when they answered or the session is there again. */
export async function tellOrphans(env: NodeJS.ProcessEnv, lang: Locale, now: number, deps: { /** Where the messages are; Lark unless said. */ at?: { app: ChatApp; P: ChatPlatform }; tell: (text: string, about: Say) => Promise<void>; clear: (id: string) => void; title: (chat: string) => Promise<string | null>; log: (line: string) => void }): Promise<void> {
  const { app, P } = deps.at ?? { app: "lark" as const, P: LARK_CHAT };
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

const holds: Record<Locale, (owner: string) => { title: string; body: string; how: string }> = {
  zh: (o) => ({ title: "会话 " + o + " 没有收下发给它的消息", body: "消息在等你批准。5 分钟内到它的窗口里点批准，不批就作废", how: "想让它以后直接收，可以跟任意一个 AI 会话说「运行 ocs doctor --accept-messages」。这样别的程序发给 Claude 的消息都不再经你批准。" }),
  en: (o) => ({ title: "Session " + o + " did not take in a message", body: "It waits for your approval. Approve it in the session's window within 5 minutes, or it is dropped", how: "To let messages in from now on, tell any AI session “run ocs doctor --accept-messages”. Then nothing that other programs send to Claude needs your approval any more." }),
  ja: (o) => ({ title: "セッション " + o + " がメッセージを受け取っていません", body: "承認待ちです。5 分以内にそのウィンドウで承認しないと破棄されます", how: "今後そのまま受け取るには、どれかの AI セッションに「ocs doctor --accept-messages を実行して」と伝えてください。以後、ほかのプログラムから Claude へのメッセージは承認なしで届きます。" }),
  es: (o) => ({ title: "La sesión " + o + " no dejó entrar un mensaje", body: "Espera tu aprobación. Apruébalo en la ventana de la sesión en 5 minutos o se descarta", how: "Para que entren siempre, di a cualquier sesión de IA «ejecuta ocs doctor --accept-messages». Desde entonces, lo que otros programas envían a Claude no pasará por ti." }),
};
const holdsId = (owner: string): string => "holds:" + owner;
/** A session waits for the user's approval of what is sent to it: they hear so once, until it takes something in (held.ts). */
export async function tellHolds(env: NodeJS.ProcessEnv, lang: Locale, now: number, deps: { P?: ChatPlatform; tell: (text: string, about: Say) => Promise<void>; clear: (id: string) => void; /** Puts the question whether to let messages in; true while it waits (inbound.ts). */ offer?: () => Promise<boolean>; log: (line: string) => void }): Promise<void> {
  const P = deps.P ?? LARK_CHAT, state = readState(env, P), over = (state.holdsTold ?? []).filter((o) => state.holds?.[o] === undefined);
  if (over.length > 0) {
    updateState(env, P, (s) => { s.holdsTold = (s.holdsTold ?? []).filter((o) => !over.includes(o)); });
    for (const o of over) deps.clear(holdsId(o));
  }
  for (const owner of Object.keys(state.holds ?? {})) {
    if (state.holdsTold?.includes(owner)) continue;
    // Marked first, as above.
    updateState(env, P, (s) => { s.holdsTold = [...(s.holdsTold ?? []), owner]; });
    const w = holds[lang](owner);
    const asked = await deps.offer?.().catch((e) => { deps.log("could not ask the user: " + String(e)); return false; }) ?? false;
    await deps.tell("⚠️ " + w.title + "\n" + w.body + (asked ? "" : "\n" + w.how), { id: holdsId(owner), tier: "fault", title: w.title, body: w.body, open: { session: owner } }).catch((e) => deps.log("could not tell the user: " + String(e)));
    deps.log("told the user: " + owner + " holds what is sent to it");
  }
}
