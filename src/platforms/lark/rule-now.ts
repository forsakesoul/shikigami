// What holds in a chat now, in the form that ../../origin.ts notes, and the way back to an earlier value.
import type { Rule, Value } from "../../origin.ts";
import { chatMark, setChatMark } from "./mark.ts";
import type { Desk } from "./oncall.ts";
import type { LarkState } from "./chat.ts";
import { setWish } from "./oncall-session.ts";
import { party, setAcks, setHold, setTrusted } from "./party/party.ts";
import { ownLimit, setGroupLimit } from "./wechat-limit.ts";

/** Rules that the app shows and changes for one chat. */
export const HERE = ["wish", "limit", "mark", "trust", "acks", "results"] as const satisfies readonly Rule[];
export type Here = (typeof HERE)[number];
export const isHere = (x: string): x is Here => (HERE as readonly string[]).includes(x);

/** What holds where nobody set anything. */
export const usualOf = (rule: Here): Value => (rule === "wish" ? "" : rule === "trust" || rule === "acks" ? false : null);
/** Those of a group in Lark that a session follows. */
export const FOLLOW = ["trust", "acks", "results"] as const;
const follows = (rule: Here): rule is (typeof FOLLOW)[number] => (FOLLOW as readonly string[]).includes(rule);

/** Undefined: there is no such rule in this chat. A group of Lark that a session follows has its own number. */
export function ruleNow(desk: Desk, rule: Here, chat: string, env: NodeJS.ProcessEnv = process.env, /** Read before, for many questions. */ state?: LarkState): Value | undefined {
  if (rule === "mark") return chatMark(chat, env);
  if (rule === "wish") return desk.get<string | null>("note:" + chat) ?? "";
  if (follows(rule)) {
    const p = desk.app === "lark" ? party(state ?? desk.wake()) : undefined, m = p?.members.find((x) => x.chat === chat);
    return !p || !m ? undefined : rule === "trust" ? m.trusted !== undefined : rule === "acks" ? p.quietAcks?.includes(chat) === true : p.holds?.[chat] ?? null;
  }
  const followed = desk.party?.members().some((m) => m.chat === chat) ? desk.party.hourly?.(chat) : null;
  return followed === null ? ownLimit(desk, chat) : followed?.limit;
}
export function putRule(desk: Desk, rule: Here, chat: string, to: Value, env: NodeJS.ProcessEnv = process.env): void {
  if (rule === "mark") setChatMark(chat, typeof to === "boolean" ? to : null, env);
  else if (rule === "wish") setWish(desk, chat, typeof to === "string" ? to : "");
  else if (rule === "trust") setTrusted(chat, to === true, env);
  else if (rule === "acks") setAcks(chat, to === true, env);
  else if (rule === "results") setHold(chat, typeof to === "number" ? to : null, env);
  else {
    const n = typeof to === "number" ? to : null;
    if (desk.party?.members().some((m) => m.chat === chat)) desk.party.allow?.(chat, n); else setGroupLimit(desk, chat, n);
  }
}
