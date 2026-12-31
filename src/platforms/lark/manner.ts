// How freely a chat is answered. The user picks one of these for a chat, in the app or on a phone, and nobody else can.
import { reviewed, setReview } from "./know.ts";
import type { Desk } from "./oncall.ts";
import { TROUBLE } from "../urgent.ts";
import { REST_MS } from "./routing.ts";

/** careful: the user sees every message before it goes out. casual: in a group, small talk now and then, more messages and a shorter wait.
 * sparing: in a group, only what somebody needs to know, and what can wait comes a few minutes later, so that the group stays calm. */
export const MANNERS = ["careful", "normal", "casual", "sparing"] as const;
export type Manner = (typeof MANNERS)[number];
const listed = (desk: Desk, level: "casual" | "sparing"): string[] => desk.get<string[] | null>(level) ?? [];
export const casuals = (desk: Desk): string[] => listed(desk, "casual");
export const sparings = (desk: Desk): string[] => listed(desk, "sparing");
/** Normal is not noted anywhere, so that such a chat goes by the defaults, also when they change. */
export const mannerOf = (desk: Desk, chat: string): Manner => (reviewed(desk).includes(chat) ? "careful" : casuals(desk).includes(chat) ? "casual" : sparings(desk).includes(chat) ? "sparing" : "normal");
export function setManner(desk: Desk, chat: string, to: Manner): void {
  setReview(desk, chat, to === "careful");
  for (const level of ["casual", "sparing"] as const) {
    const others = listed(desk, level).filter((c) => c !== chat);
    desk.set(level, to === level ? [...others, chat] : others);
  }
}
/** How long on-call keeps quiet after the user's own message. */
export const restMs = (manner: Manner): number => (manner === "casual" ? 2 * 60_000 : REST_MS);
/** Messages an hour, unless the user chose a number. */
export const hourlyMost = (manner: Manner): number => (manner === "casual" ? 20 : 10);

/** How long an answer that can wait is kept back in a group where little is to be said. What is written meanwhile is answered
 * with it, in one go, and the more on-call has said there within the hour, the longer it holds back. */
export const calmMs = (saidLately: number, chance = Math.random()): number => Math.round((1 + Math.min(saidLately, 4)) * (1 + chance) * 60_000);
/** Nobody waits longer than need be for these, whatever the draft makes of them. */
const RUSH = /(?<!不|没那么|不太)急|尽快|赶紧|马上|立刻|立即|至急|今すぐ|\b(?:urgent(?:e|ly)?|asap|right (?:now|away)|immediately)\b/iu;
export const rushes = (text: string): boolean => TROUBLE.test(text) || RUSH.test(text);
const CHEER = /哈|嘿|呵|嘻|笑死|牛[逼批蛙]?|厉害|太?强了?|赞|绝了|6{2,}|w{2,}|草|\b(?:(?:ha|he|ja)+h?|lol|lmao|wow|nice)\b/giu;
/** Only laughter, cheering or emoji. A question mark alone does ask something, and a bare mention mostly points to what was said above it. */
export function onlyNoise(text: string): boolean {
  if (/[?？¿]/u.test(text)) return false;
  const said = text.replace(/@\S+/gu, ""), plain = said.replace(/\[[^\[\]\s]{1,8}\]/gu, "");
  if (said !== text && plain === said && said.search(CHEER) < 0 && !/\p{Extended_Pictographic}/u.test(said)) return false;
  return plain.replace(CHEER, "").replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{P}\p{S}\p{Z}\p{M}\p{Cf}\s]/gu, "") === "";
}
