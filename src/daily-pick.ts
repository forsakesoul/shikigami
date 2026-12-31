// Which of the many things that sessions said and committed on a day the daily report (daily.ts) is made from. Every session gets
// its share. In that, what tells most that is new comes first, so that a thing said ten times does not push out nine others.
import { pieces } from "./pieces.ts";

export interface Line { text: string; at: number; status?: string }
/** What one line costs beside its text. */
const REST = 45;
export function likeliest<T extends Line>(all: readonly T[], room: number, of: (x: T) => string): T[] {
  const groups = new Map<string, T[]>(), size = (x: T) => x.text.length + REST, whole = (l: readonly T[]) => l.reduce((n, x) => n + size(x), 0);
  for (const x of all) groups.set(of(x), [...(groups.get(of(x)) ?? []), x]);
  let left = room, n = groups.size;
  const out = new Set<T>();
  for (const list of [...groups.values()].sort((a, b) => whole(a) - whole(b))) {
    const share = left / n--;
    let used = 0;
    if (whole(list) <= share) { for (const x of list) out.add(x); left -= whole(list); continue; }
    const seen = new Set<string>(), rest = list.map((x) => ({ x, words: new Set(pieces(x.text)) }));
    // How it ended comes first.
    for (let next = rest.at(-1); next !== undefined;) {
      if (used + size(next.x) > share && used > 0) break;
      out.add(next.x);
      used += size(next.x);
      for (const w of next.words) seen.add(w);
      rest.splice(rest.indexOf(next), 1);
      let best = 0;
      next = undefined;
      for (const r of rest) { let fresh = 0; for (const w of r.words) if (!seen.has(w)) fresh++; const worth = fresh / size(r.x) * (r.x.status === "done" ? 2 : 1); if (worth > best) { best = worth; next = r; } }
    }
    left -= used;
  }
  return all.filter((x) => out.has(x));
}
