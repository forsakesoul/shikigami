// What happened while the user was on leave: who decided what for them, and what the sessions did by themselves. Kept for a
// month after it. What waits for them and what is open has its place on the same page already.
import { atClock, dayKey, spanText } from "./away.ts";
import { localeOf, type Locale } from "../../i18n.ts";
import { toSelf } from "./notify.ts";
import type { Desk } from "./oncall.ts";
import { all, overrule, type Ask } from "./oncall-ask.ts";
import { didBetween } from "./oncall-mandate.ts";
import { ruled } from "./leave-app.ts";
import { backOf, ownLeave, ruleLine, words, type Back } from "./own-leave.ts";

const MOST = 60;
const by = (desk: Desk): string => desk.plan()?.owner ?? "";
/** Theirs, and not begun: the user can still say no. To what nobody had asked them also later: the session then takes it back. */
export const canChange = (a: Ask): boolean => a.by?.who === "delegate" && (a.state === "yes" || a.state === "words") && (!a.begun || a.to?.said !== undefined) && !a.objected;
const shown = (a: Ask) => ({ id: a.id, text: a.what ?? a.text, who: a.by!.name ?? "", /** Of what they said by themselves, when they said it. */ at: a.to?.said?.at ?? a.decided!, answer: a.state, said: a.words ?? a.to?.said?.text ?? "", begun: a.begun !== undefined, ...(a.done ? { done: new Date(a.done.at).toISOString(), result: a.done.text } : {}), change: canChange(a), ...(a.to?.said ? { unasked: true, undo: a.to.said.undo, ...(a.to.said.met ? { met: a.to.said.met } : {}) } : {}) });
const LATELY = 36 * 3_600_000;
/** What others decided for the user since they last looked, while they are not on leave. */
export function lately(desk: Desk, at = Date.now()): ReturnType<typeof shown>[] {
  if (ownLeave(desk, at) || (backOf(desk, at) && !backOf(desk, at)!.seen)) return [];
  const from = Math.max(at - LATELY, desk.get<number>("lately-seen") ?? 0);
  return all(desk).filter((a) => a.by?.who === "delegate" && a.decided !== undefined && a.decided > from).slice(-MOST).reverse().map(shown);
}
const decided = (desk: Desk, b: Back): Ask[] => all(desk).filter((a) => a.by?.who === "delegate" && a.decided !== undefined && a.decided >= b.since && a.decided <= b.ended).slice(-MOST);
/** For the app and the tab: the leave that is set, or the one that is over until the user has seen it. */
export function leaveView(desk: Desk, l: Locale, at = Date.now()) {
  const now = ownLeave(desk, at);
  if (now) return { on: true, days: spanText(now, l), ...ruled(now), rules: now.rules.map((r) => ruleLine(r, l)), decided: [], did: [] };
  const b = backOf(desk, at);
  if (!b || b.seen) return undefined;
  const d = decided(desk, b).map(shown);
  const did = didBetween(desk, b.since, b.ended).slice(-MOST).map((x) => ({ text: x.what, undo: x.undo, by: x.by, at: x.at }));
  return d.length + did.length > 0 ? { on: false, days: spanText(b, l), rules: [], decided: d, did } : undefined;
}
export type LeaveView = NonNullable<ReturnType<typeof leaveView>>;
/** The user takes back what somebody agreed to for them. The session is told, and does not begin. */
export function changeMind(desk: Desk, id: string, at = Date.now()): boolean {
  const a = desk.get<Ask | null>("ask:" + id);
  return !!a && canChange(a) && overrule(desk, id, "no", by(desk), undefined, at, "tab");
}
export function seen(desk: Desk): void { desk.set("lately-seen", Date.now()); const b = desk.get<Back | null>("leave-back"); if (b) desk.set("leave-back", { ...b, seen: true, told: true } satisfies Back); }
/** At nine on the day they are back, once, and without what it was about. Nothing to look at: only that it is over. */
export async function welcome(desk: Desk, at = Date.now(), send: (text: string) => Promise<unknown> = (text) => toSelf(desk, text)): Promise<void> {
  const b = backOf(desk, at), l = localeOf(desk.get("locale"));
  if (!b || b.told || at < atClock(dayKey(b.ended), 9)) return;
  desk.set("leave-back", { ...b, told: true } satisfies Back); // once, also when the answer to the send is lost
  await send(words[l].over + (leaveView(desk, l, at) ? words[l].look : ""));
}
