// What on-call does just now, for the top of the Mac's screen: whom it writes to, whom it answered, and how much of it today.
import type { Desk } from "./oncall.ts";

export interface Pulse { writing: { app: Desk["app"]; name: string }[]; /** The newest first, each chat once. */ replied: { app: Desk["app"]; name: string; at: number }[]; today: number }
const SHOWN = 10;

/** Counted are replies that were found in the chat afterwards ("delivered"). One that may not have gone out is not. */
export function pulseOf(desks: readonly Desk[], now: number, name: (desk: Desk, chat: string) => string, rooms: (desk: Desk) => ReturnType<Desk["rooms"]> = (d) => d.rooms()): Pulse {
  const from = new Date(now).setHours(0, 0, 0, 0), on = desks.filter((d) => !!d.plan());
  const sent = on.flatMap((d) => (d.db.query("select chat,count(*) n,max(at) at from events where state='delivered' and at>=? group by chat").all(from) as { chat: string; n: number; at: number }[]).map((x) => ({ ...x, d })));
  return {
    writing: on.filter((d) => !d.trial() && !d.get("paused")).flatMap((d) => rooms(d).filter((r) => r.run && r.status === "drafting" && now <= (r.until || 0)).map((r) => ({ d, r }))).sort((a, b) => b.r.at - a.r.at).slice(0, SHOWN).map(({ d, r }) => ({ app: d.app, name: name(d, r.target.chat) })),
    replied: sent.sort((a, b) => b.at - a.at).slice(0, SHOWN).map((x) => ({ app: x.d.app, name: name(x.d, x.chat), at: x.at })),
    today: sent.reduce((n, x) => n + x.n, 0),
  };
}
