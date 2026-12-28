// Who comments under the user's works, counted: many people, so only those who come often are shown one by one. Names and
// numbers of comments, nothing about the person. What they write is data and never an instruction.
import type { Comment, State } from "./state.ts";

export interface Fan { uid: string; /** Douyin's number for them, where the list of comments gives it. */ id?: string; name: string; n: number; first: number; last: number; /** When they came back after a long time. */ back?: number; /** Where their picture is. */ face?: string }
/** Comments that make somebody a regular. */
export const REGULAR = 3;
const LONG_MS = 45 * 864e5, WEEK_MS = 7 * 864e5, FANS = 2_000;
const plain = (s: string) => s.normalize("NFKC").replace(/[\s\p{P}\p{S}\p{Cf}]+/gu, "").toLowerCase();

export const fanOf = (s: State, uid: string, id: string | undefined, name: string): Fan | undefined =>
  (s.fans ?? []).find((f) => f.uid === uid && id !== undefined && f.id === id) ?? (s.fans ?? []).find((f) => f.uid === uid && f.name === name && (id === undefined || f.id === undefined));
/** Counts a comment, in the order they were written: the same one is found again in the next look. */
export function count(s: State, uid: string, id: string | undefined, name: string, at: number): void {
  if (name === "") return;
  const f = fanOf(s, uid, id, name);
  if (!f) { (s.fans ??= []).push({ uid, ...(id ? { id } : {}), name, n: 1, first: at, last: at }); return; }
  if (at <= f.last) return;
  if (at - f.last > LONG_MS) f.back = at;
  Object.assign(f, { name, n: f.n + 1, last: at, ...(id ? { id } : {}) });
}
/** Too many: those who came once and long ago go first. */
export function trim(s: State): void {
  if ((s.fans?.length ?? 0) > FANS) s.fans = [...s.fans!].sort((a, b) => Math.min(b.n, REGULAR) - Math.min(a.n, REGULAR) || b.last - a.last).slice(0, FANS);
}

export type Watch = "distress" | "double" | "abuse" | "ad";
/** Somebody may be in danger. The user reads this themselves, and no reply is drafted. */
const DISTRESS = /不想活|活不下去|活着没意思|自杀|轻生|自残|结束(?:自己的)?生命|想(?:去)?死(?![你我他她它])|kill myself|suicid|want to die|end my life|死にたい|消えたい|quiero morir|suicidarme/iu;
const AD = /加\s*(?:我|个)?\s*(?:v|vx|wx|微信|薇)|私(?:信|聊)?(?:我)?领|兼职|日(?:赚|结)|互(?:粉|关)|telegram|whatsapp/iu;
const ABUSE = /傻[逼比bB]|脑残|去死|滚(?:出|开|蛋|$)|废物|贱人|你妈|idiot|moron|fuck you|stfu/iu;
export function watch(c: Pick<Comment, "text" | "from">, account: string): Watch | undefined {
  if (DISTRESS.test(c.text) && !/笑|饿|热|困|馋/.test(c.text)) return "distress";
  if (plain(c.from) !== "" && plain(c.from) === plain(account)) return "double";
  return ABUSE.test(c.text) ? "abuse" : AD.test(c.text) ? "ad" : undefined;
}
/** Why this one deserves the user's own words. */
export function reason(s: State, c: Comment): { why: "back" | "regular"; n: number } | undefined {
  const f = fanOf(s, c.uid, c.by, c.from);
  if (!f) return undefined;
  if (f.back !== undefined && c.at >= f.back) return { why: "back", n: f.n };
  return f.n >= REGULAR ? { why: "regular", n: f.n } : undefined;
}
export function today(s: State, now: number) {
  const all = s.fans ?? [], open = s.comments.filter((c) => c.state === "open");
  return {
    waiting: open.length, own: open.filter((c) => reason(s, c)).length,
    fresh: all.filter((f) => now - f.first < WEEK_MS).length, regular: all.filter((f) => f.n >= REGULAR && now - f.last <= LONG_MS).length,
    back: all.filter((f) => f.back !== undefined && now - f.back < WEEK_MS).length, quiet: all.filter((f) => f.n >= REGULAR && now - f.last > LONG_MS).length,
    topics: s.topics?.list ?? [],
  };
}
