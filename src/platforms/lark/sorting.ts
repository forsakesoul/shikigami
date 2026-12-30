// Whose a message of a direct Lark chat is that no rule settles: what src/triage.ts needs to know.
import type { Locale } from "../../i18n.ts";
import type { History } from "../../sessions/history.ts";
import { candidates, gives, levelOf, sortOut, WAIT_MS, worksOn, type Open } from "../../triage.ts";
import type { Judged, Unsettled } from "../../wake.ts";
import type { Asker } from "../../confined.ts";
import { unmark } from "./mark.ts";
import { pickTopic, type Room } from "./topic.ts";

const READ_MS = 3_000;
export interface SortDeps {
  /** The sessions that run, with their folders; null when that cannot be seen. */
  rooms: () => Promise<readonly Room[] | null>;
  typed: (owner: string) => number;
  also: () => Readonly<Record<string, readonly string[]>>;
  work: boolean;
  history: () => Pick<History, "doing" | "statuses">;
  now: number; locale: Locale;
  ask?: Asker; waitMs?: number;
}
/** A private chat is only for sessions that follow it or wrote there, whatever it names. */
export const mayHave = (rooms: readonly Room[], work: boolean, follower: string, wrote: Readonly<Record<string, number>>): Room[] =>
  rooms.filter((r) => work || r.owner.toLowerCase() === follower.toLowerCase() || wrote[r.owner.toLowerCase()] !== undefined);

export async function sortLark(env: NodeJS.ProcessEnv, x: Unsettled, d: SortDeps): Promise<Judged | undefined> {
  const level = levelOf(env);
  if (level === "off") return undefined;
  const began = performance.now(), spent = () => performance.now() - began;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rooms = await Promise.race([d.rooms(), new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), d.waitMs ?? WAIT_MS);
  })]).finally(() => clearTimeout(timer));
  if (rooms === null) return undefined;
  const me = x.follower.toLowerCase(), all = rooms.some((r) => r.owner.toLowerCase() === me) ? rooms : [...rooms, { owner: x.follower, cwd: "" }], not = new Set(x.not.map((o) => o.toLowerCase()));
  const clean = (t: string) => unmark(t), message = { ...x.message, text: clean(x.message.text) }, before = x.before.map((l) => ({ ...l, text: clean(l.text) }));
  const named = new Set(pickTopic([message.text, ...before.map((l) => l.text).reverse()], x.follower, all, d.typed, d.also()).others.map((o) => o.owner));
  const open: Open[] = all.filter((r) => !not.has(r.owner.toLowerCase()) || r.owner.toLowerCase() === me).map((r) => {
    const o = r.owner.toLowerCase(), typed = d.typed(r.owner);
    return { ...r, ...(o === me ? { follows: true as const } : {}), ...(x.wrote[o] !== undefined ? { wrote: x.wrote[o] } : {}), ...(x.read[o] !== undefined ? { read: x.read[o] } : {}), ...(named.has(r.owner) ? { named: true as const } : {}), ...(typed > 0 ? { typed } : {}) };
  });
  const few = candidates(open, d.work, d.now);
  if (few.length < 2) return undefined;
  // What they work on decides most of it, so it is read now and only of these, the likeliest first. The message waits for this
  // too, and a transcript that was never looked at can take a second: whoever is left then is known by the folder.
  const some = few.map((s) => { if (spent() > READ_MS) return s; try { return { ...s, ...worksOn(d.history(), s.owner, d.now) }; } catch { return s; } });
  const got = await sortOut({ message, before, work: d.work, locale: d.locale }, some, new AbortController().signal, { now: d.now, ...(d.ask ? { ask: d.ask } : {}), waitMs: Math.max(0, (d.waitMs ?? WAIT_MS) - spent()) });
  return got && { ...got, auto: (v) => gives(level, v) };
}
