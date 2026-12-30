// `party resume` for a group that "pause everything" stopped (#197); one that the user switched off is not a session's to open. Only their own word ends that: they typed something in the session
// that runs the command, after the pause and not long ago. What they typed is for the session to judge, so they are told.
import type { Locale } from "../../i18n.ts";
import type { Say } from "./notify.ts";
import type { Desk } from "./oncall.ts";

export const WORD_MS = 30 * 60_000;
const told: Record<Locale, (group: string, session: string) => string> = {
  zh: (g, s) => "▶️ 群「" + g + "」恢复了：会话 " + s + " 说是你让它继续的。不是的话，在值班标签里把它关掉。",
  en: (g, s) => "▶️ The group “" + g + "” goes on: session " + s + " says that you told it to. If not, switch it off on the on-call tab.",
  ja: (g, s) => "▶️ グループ「" + g + "」を再開しました。セッション " + s + " によると、あなたの指示です。違う場合は当番タブでオフにしてください。",
  es: (g, s) => "▶️ El grupo «" + g + "» sigue: la sesión " + s + " dice que se lo pediste. Si no es así, apágalo en la pestaña de guardia.",
};
const heads: Record<Locale, string> = {
  zh: "群恢复了，会话说是你让它继续的。不是的话，把它关掉", en: "The group goes on: a session says you told it to. If not, switch it off",
  ja: "グループを再開しました。セッションによると、あなたの指示です。違う場合はオフにしてください", es: "El grupo sigue: una sesión dice que se lo pediste. Si no, apágalo",
};
/** When the user last typed in a session, from `ocs peek --last-human --json`. */
export function lastWord(out: string | null): number | undefined {
  try {
    const x = (JSON.parse(out ?? "") as { lastHuman?: { known?: unknown; at?: unknown } }).lastHuman, at = x?.known === true ? new Date(x.at as string).getTime() : NaN;
    return Number.isFinite(at) ? at : undefined;
  } catch { return undefined; }
}
/** False: nothing shows that the user wants it, and nothing changed. `session` undefined: the user's own terminal. */
export async function unpause(desk: Desk, chat: string, lang: Locale, who: { session?: string; typed?: number }, tell: (text: string, about: Say) => Promise<void>, now = Date.now()): Promise<boolean> {
  const p = desk.plan();
  if (p?.excluded.includes(chat)) {
    const x = p.exceptions?.[chat], since = x?.since ?? 0;
    if (who.session !== undefined && !(who.typed !== undefined && who.typed > since && who.typed <= now && now - who.typed <= WORD_MS)) return false;
    if (who.session !== undefined && desk.isShut(chat)) return false;
    desk.admit(chat);
    if (who.session !== undefined) await tell(told[lang](x?.name ?? chat, who.session), { tier: "fyi", title: x?.name ?? chat, body: heads[lang], group: "chat:" + chat, open: { page: "chats" } }).catch(() => {});
  }
  return true;
}
