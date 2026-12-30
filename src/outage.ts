// A chat app that cannot be read for a while: the sessions that wrote there lately hear it once, and once more when it works again.
// Those that only wait for an answer are not woken for it: what came meanwhile wakes them as always.
import { detectLang, type Locale } from "./i18n.ts";
import { liveAddresses } from "./wake-cli.ts";
import { deaf, readState, updateState } from "./wake.ts";
import type { ChatPlatform } from "./platforms/types.ts";

/** Nothing could be read since `since`. told: who was told. ok: when a call got through again. */
export interface Outage { since: number; why: string; told: string[]; ok?: number }
/** Shorter ones pass without a word. It has to work for a while before that is said, or it would be said again and again. */
export const CUT_MS = 3 * 60_000, WELL_MS = 60_000;
/** Who sent something so shortly before may be about to write again. */
const LATELY_MS = 60 * 60_000;

const words: Record<Locale, { cut: (app: string, minutes: number, why: string) => string; back: (app: string) => string; hint: (app: string, minutes: number, why: string) => string }> = {
  en: {
    cut: (a, n, why) => "[" + a + "] No messages could be read for " + n + " min (" + why + "). Do not read or send there again and again: you hear once it works. Go on with other work.",
    back: (a) => "[" + a + "] Messages can be read again. Nothing you failed to send went out later by itself. Read what came meanwhile first, then decide whether it still has to be sent.",
    hint: (a, n, why) => a + " could not be read for " + n + " min (" + why + "). Do not try again and again. Read the chat once it works, before you send anything.",
  },
  zh: {
    cut: (a, n, why) => "[" + a + "] 已经 " + n + " 分钟读不到消息（" + why + "）。先别反复读或发，恢复了会通知你。先做别的。",
    back: (a) => "[" + a + "] 又能读到消息了。刚才没发出去的，不会自动补发。先看这段时间来了什么，再决定还要不要发。",
    hint: (a, n, why) => a + "已经 " + n + " 分钟读不到消息（" + why + "）。先别反复重试。恢复以后先看聊天，再决定发不发。",
  },
  ja: {
    cut: (a, n, why) => "[" + a + "] " + n + " 分間メッセージを読めていません（" + why + "）。読み取りや送信を繰り返さないでください。復旧したら知らせます。先にほかの作業を進めてください。",
    back: (a) => "[" + a + "] メッセージをまた読めるようになりました。送信できなかったものは自動では送られません。その間に届いた内容を先に読み、まだ送る必要があるか決めてください。",
    hint: (a, n, why) => a + " のメッセージを " + n + " 分間読めていません（" + why + "）。何度もやり直さないでください。復旧したら、送る前にチャットを読んでください。",
  },
  es: {
    cut: (a, n, why) => "[" + a + "] No se pueden leer mensajes desde hace " + n + " min (" + why + "). No sigas leyendo ni enviando ahí: se te avisa cuando funcione. Sigue con otra cosa.",
    back: (a) => "[" + a + "] Ya se pueden leer mensajes. Lo que no se pudo enviar no sale después por sí solo. Lee primero lo que llegó entretanto y decide si aún hace falta enviarlo.",
    hint: (a, n, why) => "No se puede leer " + a + " desde hace " + n + " min (" + why + "). No lo intentes una y otra vez. Cuando funcione, lee el chat antes de enviar nada.",
  },
};
const minutes = (o: Outage, now: number) => Math.max(1, Math.round((now - o.since) / 60_000));

/** After every round of the poller. failing: since when none of its calls got through. */
export async function outageRound(c: { env: NodeJS.ProcessEnv; P: ChatPlatform; name: string; failing?: number; why?: string; deliver: (owner: string, text: string, later?: boolean) => Promise<unknown>; live?: () => Promise<ReadonlyMap<string, string> | null>; lang?: Locale; now?: number }): Promise<void> {
  const { env, P, failing } = c, now = c.now ?? Date.now(), old = readState(env, P).outage, w = words[c.lang ?? detectLang()];
  if (failing === undefined) {
    if (!old) return;
    if (old.ok === undefined) return updateState(env, P, (s) => { if (s.outage) s.outage.ok = now; });
    if (now - old.ok < WELL_MS) return;
    updateState(env, P, (s) => { delete s.outage; });
    return tell(old.told, w.back(c.name), c.deliver);
  }
  if (old) { if (old.ok !== undefined) updateState(env, P, (s) => { delete s.outage?.ok; }); return; }
  if (now - failing < CUT_MS) return;
  const live = await (c.live ?? (() => liveAddresses(env)))(), told = new Set<string>();
  const state = readState(env, P);
  // Signed out: those who wait there were told so already, with what helps.
  if (state.authNotified < failing) for (const s of Object.values(state.senders ?? {})) if (s.got !== true && now - s.at < LATELY_MS && (live === null || live.has(s.owner.toLowerCase()))) told.add(s.owner);
  const outage: Outage = { since: failing, why: (c.why ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "?", told: [...told] };
  // Noted first: a poller that ends here does not say it twice.
  updateState(env, P, (s) => { s.outage = outage; });
  return tell(outage.told, w.cut(c.name, minutes(outage, now), outage.why), c.deliver);
}
const tell = async (owners: readonly string[], text: string, deliver: (owner: string, text: string, later?: boolean) => Promise<unknown>): Promise<void> => { await Promise.all(owners.map((o) => deliver(o, text, true))); };

/** For a session whose own command there just failed; undefined: that has another reason. */
export function outageHint(env: NodeJS.ProcessEnv, P: ChatPlatform, name: string, lang: Locale = detectLang(), now = Date.now()): string | undefined {
  const o = readState(env, P).outage;
  return o && o.ok === undefined && deaf(env, now, P.id) ? words[lang].hint(name, minutes(o, now), o.why) : undefined;
}
