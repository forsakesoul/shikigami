// What holds in a chat now, in the form that ../../origin.ts notes, and the way back to an earlier value.
import type { Rule, Value } from "../../origin.ts";
import { chatMark, setChatMark } from "./mark.ts";
import type { Desk } from "./oncall.ts";
import { setWish } from "./oncall-session.ts";
import { ownLimit, setGroupLimit } from "./wechat-limit.ts";

/** Rules that the app shows and changes for one chat. */
export const HERE = ["wish", "limit", "mark"] as const satisfies readonly Rule[];
export type Here = (typeof HERE)[number];
export const isHere = (x: string): x is Here => (HERE as readonly string[]).includes(x);

/** Undefined: there is no such rule in this chat. A group of Lark that a session follows has its own number. */
export function ruleNow(desk: Desk, rule: Here, chat: string, env: NodeJS.ProcessEnv = process.env): Value | undefined {
  if (rule === "mark") return chatMark(chat, env);
  if (rule === "wish") return desk.get<string | null>("note:" + chat) ?? "";
  const followed = desk.party?.members().some((m) => m.chat === chat) ? desk.party.hourly?.(chat) : null;
  return followed === null ? ownLimit(desk, chat) : followed?.limit;
}
export function putRule(desk: Desk, rule: Here, chat: string, to: Value, env: NodeJS.ProcessEnv = process.env): void {
  if (rule === "mark") setChatMark(chat, typeof to === "boolean" ? to : null, env);
  else if (rule === "wish") setWish(desk, chat, typeof to === "string" ? to : "");
  else {
    const n = typeof to === "number" ? to : null;
    if (desk.party?.members().some((m) => m.chat === chat)) desk.party.allow?.(chat, n); else setGroupLimit(desk, chat, n);
  }
}
