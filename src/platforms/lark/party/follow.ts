// How a group in Lark is followed by a session, for the app: what wakes the session, whether it stays, and what it is told (#671).
import type { Locale } from "../../../i18n.ts";
import { voiced } from "../../../reply-style.ts";
import { voiceOf } from "../../../voice.ts";
import type { LarkState } from "../chat.ts";
import { isMarked } from "../mark.ts";
import { partyNoteText } from "./cli.ts";
import type { FollowRules } from "../oncall-absent.ts";
import type { Value } from "../../../origin.ts";
import type { Follow } from "../rule-now.ts";
import { guidance, party, setAcks, setHold, setTrusted } from "./party.ts";

export function followRules(state: LarkState, chat: string, lang: Locale, env: NodeJS.ProcessEnv = process.env): FollowRules | undefined {
  const p = party(state), m = p.members.find((x) => x.chat === chat);
  if (!m) return undefined;
  const T = partyNoteText(lang), all = m.all === true || m.direct === true;
  return {
    wakes: all ? "all" : "mine", words: m.words ?? [], bots: m.bots === undefined ? "" : m.bots === "all" ? "all" : String(m.bots.length), keep: m.keep === true,
    acks: p.quietAcks?.includes(chat) === true, results: p.holds?.[chat] ?? 0, trusted: m.trusted !== undefined,
    // The same lines as `party rules` prints.
    told: [...guidance({ ...m, label: isMarked({ chat }, env) }, { ...T, silent: voiced(T.silent, voiceOf(env)) }, "<om_id>", "<om_id>", true), ...(m.all === true && T.quiet !== undefined ? [T.quiet] : [])].join("\n"),
  };
}

/** One of the rules of a group. Undefined: no session follows it. */
export function followRule(state: LarkState, rule: Follow, chat: string): Value | undefined {
  const p = party(state), m = p.members.find((x) => x.chat === chat);
  return !m ? undefined : rule === "trust" ? m.trusted !== undefined : rule === "acks" ? p.quietAcks?.includes(chat) === true : p.holds?.[chat] ?? null;
}
export function setFollowRule(rule: Follow, chat: string, to: Value, env: NodeJS.ProcessEnv): void {
  if (rule === "trust") setTrusted(chat, to === true, env);
  else if (rule === "acks") setAcks(chat, to === true, env);
  else setHold(chat, typeof to === "number" ? to : null, env);
}
