// A rule set by a command: by the user in their own terminal, or by a session.
import { noteOrigin, takenBack, TakenBack, type Change, type Rule, type Value } from "../../origin.ts";
import { ownTerminal } from "./own-terminal.ts";

export type Setter = Pick<Change, "by" | "who">;
export function setter(session?: (explicit?: string) => string): Setter {
  if (ownTerminal(session)) return { by: "user" };
  try { const who = session?.(); return { by: "session", ...(who ? { who } : {}) }; } catch { return { by: "session" }; }
}
/** Sets it and notes who did. A session cannot set again what the user took back from one. */
export function setRule(x: { rule: Rule; chat: string; was: Value; now: Value; by: Setter; set: () => void; /** How much goes out by a value, for telling the user when it gets more. */ effect?: () => Value; more?: (from: Value, to: Value) => boolean }, env: NodeJS.ProcessEnv = process.env): void {
  const { rule, chat, was, now, by } = x;
  if (by.by === "session" && was !== now && takenBack(rule, chat, now, env)) throw new TakenBack();
  const from = x.effect?.();
  x.set();
  const to = x.effect?.(), looser = from !== undefined && to !== undefined && x.more?.(from, to) ? { from, to } : undefined;
  noteOrigin({ rule, chat, was, now, ...by, ...(looser ? { looser } : {}) }, env);
}
/** Messages an hour, null for as many as there are. */
export const moreSent = (from: Value, to: Value): boolean => (to === null ? Infinity : Number(to)) > (from === null ? Infinity : Number(from));
export const lessMarked = (from: Value, to: Value): boolean => from === true && to === false;
