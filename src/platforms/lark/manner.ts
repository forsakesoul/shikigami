// How freely a chat is answered. The user picks one of these for a chat, in the app or on a phone, and nobody else can.
import { reviewed, setReview } from "./know.ts";
import type { Desk } from "./oncall.ts";
import { REST_MS } from "./routing.ts";

/** careful: the user sees every message before it goes out. casual: in a group, small talk now and then, more messages and a shorter wait. */
export const MANNERS = ["careful", "normal", "casual"] as const;
export type Manner = (typeof MANNERS)[number];
const CASUAL = "casual";
export const casuals = (desk: Desk): string[] => desk.get<string[] | null>(CASUAL) ?? [];
/** Normal is not noted anywhere, so that such a chat goes by the defaults, also when they change. */
export const mannerOf = (desk: Desk, chat: string): Manner => (reviewed(desk).includes(chat) ? "careful" : casuals(desk).includes(chat) ? "casual" : "normal");
export function setManner(desk: Desk, chat: string, to: Manner): void {
  setReview(desk, chat, to === "careful");
  const others = casuals(desk).filter((c) => c !== chat);
  desk.set(CASUAL, to === "casual" ? [...others, chat] : others);
}
/** How long on-call keeps quiet after the user's own message. */
export const restMs = (manner: Manner): number => (manner === "casual" ? 2 * 60_000 : REST_MS);
/** Messages an hour, unless the user chose a number. */
export const hourlyMost = (manner: Manner): number => (manner === "casual" ? 20 : 10);
