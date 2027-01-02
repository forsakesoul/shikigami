// What comes of a recorded meeting beside the memory: what the user is to do goes to the to-dos, what others said they would do to
// the list of what waits for somebody, and the day's meetings into the daily report. Nobody is written to. It is put together anew
// each time something was read or changed, so what is taken out of a recording goes here as well.
import { dayOf } from "../dates.ts";
import { isMinutes, type Item, type Meeting, type Meetings } from "../meetings.ts";
import { change, jot, look, withdraw } from "../todos.ts";
import { readState } from "../wake.ts";
import { items } from "./lark/board.ts";
import type { Desk } from "./lark/oncall.ts";
import { persons } from "./lark/people.ts";
import { ownNames } from "./lark/routing.ts";
import { promised, unpromised } from "./lark/wait-seen.ts";
import { bare } from "./named.ts";

const WEEK = 7 * 86_400_000, SOURCE = "recording", REF = "meeting:";
/** me: the user. other: somebody else. open: nobody was named, or it may be either. */
export type Whose = "me" | "other" | "open";
/** Names nobody, or somebody else in the next recording. */
const NOBODY = /^(?:(?:说话人|发言人|讲话人|与会者|参会人|speaker|話者|発言者|参加者|hablante|participante|orador)\s*[\da-z一二三四五六七八九十]*|我们?|本人|自己|大家|所有人|全体|全员|各位|双方|团队|你们?|待定|未定|私|自分|全員|みんな|未定|i|me|we|us|you|all|everyone|everybody|team|the team|tbd|yo|nosotros|todos|equipo|el equipo)$/iu;
const named = (who: string): boolean => bare(who) !== "" && !NOBODY.test(who.normalize("NFKC").trim());

/** own: what the user is called, as far as it is known. What the user said about a name or about one of these comes first. */
export function whose(store: Pick<Meetings, "get">, x: Item, own: readonly string[]): Whose {
  const said = store.get("one:" + x.id) ?? (named(x.who) ? store.get("who:" + bare(x.who)) : undefined);
  if (said === "me" || said === "other") return said;
  if (!named(x.who)) return "open";
  const who = bare(x.who), mine = own.map(bare).filter((n) => n !== "");
  if (mine.includes(who)) return "me";
  // Nothing tells yet who the user is, or it is a part of their name.
  return mine.length === 0 || mine.some((n) => n.includes(who) || who.includes(n)) ? "open" : "other";
}
/** The user says that one is theirs, or is not. A name is known from then on. */
export function claim(store: Pick<Meetings, "get" | "set">, x: Item, own: readonly string[]): void {
  const now = whose(store, x, own) === "me" ? "other" : "me";
  store.set("one:" + x.id, now);
  if (named(x.who)) store.set("who:" + bare(x.who), now);
}

export const ownIn = (env: NodeJS.ProcessEnv): string[] => { try { return ownNames(readState(env)); } catch { return []; } };
const dueAt = (day: string): number | undefined => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day); return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!, 18).getTime() : undefined; };
/** The account of the only one under People who is called that. */
function keyOf(desk: Desk, who: string): string | undefined {
  const fits = persons(desk.db).filter((p) => [p.name, ...p.accounts.map((a) => a.name)].some((n) => bare(n) === bare(who)));
  return fits.length === 1 ? fits[0]!.accounts[0]?.key : undefined;
}

/** For the page: who is to do each, and where it stands now. */
export function told(desk: Desk, env: NodeJS.ProcessEnv, store: Meetings, tasks: readonly Item[], own = ownIn(env), now = Date.now()): { by: Whose; in: "todo" | "wait" | "" }[] {
  const todo = new Set(look(env, now).todos.filter((t) => t.source === SOURCE && t.state === "open").map((t) => t.key)), waits = items(desk).flatMap((i) => i.seen?.ref ?? []);
  return tasks.map((x) => ({ by: whose(store, x, own), in: todo.has(SOURCE + ":" + x.id) ? "todo" : waits.some((r) => r.startsWith(REF) && r.endsWith(":" + x.id)) ? "wait" : "" }));
}

export function spread(desk: Desk, env: NodeJS.ProcessEnv, store: Meetings, own = ownIn(env), now = Date.now()): void {
  const all = store.list().filter((m) => !isMinutes(m)).flatMap((m) => m.items.filter((x) => x.kind === "task").map((x) => ({ m, x, by: whose(store, x, own), fresh: m.at >= now - WEEK })));
  const todo = all.filter((t) => t.by !== "other"), keep = new Set(todo.map((t) => SOURCE + ":" + t.x.id));
  if (todo.length > 0 || look(env, now).todos.some((t) => t.source === SOURCE && t.state === "open")) change(env, now, (s) => {
    for (const { m, x, by, fresh } of todo) {
      const asked = store.get("one:" + x.id) === "me";
      // Older ones only when the user says so of that very one.
      jot(s, { source: SOURCE, key: x.id, thread: m.id, who: x.who, where: m.title, title: x.text, ...(x.due ? { due: x.due } : {}), at: m.at, place: { id: m.id, account: m.app }, sure: by === "me", fresh: fresh || asked }, now);
    }
    withdraw(s, SOURCE, keep);
  });
  const waits = new Map(all.filter((t) => t.by === "other").map((t) => [REF + t.m.id + ":" + t.x.id, t]));
  for (const [ref, { m, x, fresh }] of waits) if (fresh) {
    const due = dueAt(x.due), key = keyOf(desk, x.who);
    promised(desk, { ref, who: x.who, ...(key ? { key } : {}), what: x.text, ...(due !== undefined ? { due } : {}), source: m.title || dayOf(m.at), ...(x.quote ? { quote: x.quote } : {}) }, now);
  }
  for (const i of items(desk)) if (i.seen?.ref.startsWith(REF) && !waits.has(i.seen.ref)) unpromised(desk, i.seen.ref);
}

/** For the daily report. */
export const metOn = (all: readonly Meeting[], from: number, to: number): object[] => all.filter((m) => (!isMinutes(m) || m.localDaily) && m.at >= from && m.at < to).sort((a, b) => a.at - b.at).map((m) => ({
  id: m.id, title: m.title, at: new Date(m.at).toISOString(), exact: m.exact, decided: m.items.filter((x) => x.kind === "decided").map((x) => x.text), tasks: m.items.filter((x) => x.kind === "task").length, open: m.items.filter((x) => x.kind === "open").length,
}));
