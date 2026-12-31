// How a group in Lark is followed by a session, for the app: what wakes the session, whether it stays, and what it is told (#671).
import type { Locale } from "../../i18n.ts";
import { voiced } from "../../reply-style.ts";
import { voiceOf } from "../../voice.ts";
import type { LarkState } from "./chat.ts";
import { isMarked } from "./mark.ts";
import { partyNoteText } from "./party/cli.ts";
import { guidance, party } from "./party/party.ts";

export interface FollowRules {
  /** Which messages wake it: all of them, or what is for the user. */
  wakes: "all" | "mine";
  /** Words that wake it too, and bots: any of them, or so many. */
  words: string[]; bots: string;
  /** It stays until it is told to leave, rather than for a week without a message. */
  keep: boolean;
  /** "Got it" wakes nobody. */
  acks: boolean;
  /** For how many minutes mere results are collected; 0: they wake at once. */
  results: number;
  /** The user trusts the group: no limit, and no question before a promise. */
  trusted: boolean;
  /** What the session reads with every message, as it stands. */
  told: string;
}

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
