// What the user said no to, so that it is not asked or noted again: that two accounts are two people, who is not to be
// noted, and which question nobody can answer. The page of people lists them, and each can be taken back (#671).
import type { Database } from "bun:sqlite";
import { nickAsks } from "./card.ts";
import type { Met } from "./people.ts";

type Store = { db: Database; get<T>(k: string): T | undefined; set(k: string, v: unknown): void };
/** two: not one person. gone: somebody from a group. heard: somebody the user only hears about. boss: whom they report to. nick: whom a nickname means. */
export interface Declined { id: string; kind: "two" | "gone" | "heard" | "boss" | "nick"; name: string; other?: string }
/** One the user only heard about, by the hashes that keep them away (../heard.ts). */
export interface HeardGone { id: string; name: string; by: string; hashes: string[] }

const NAMES = "no-names", HEARD = "heard-gone", MOST = 500;
const namesIn = (desk: Store) => desk.get<Record<string, string> | null>(NAMES) ?? {};
const heardGone = (desk: Store) => desk.get<HeardGone[] | null>(HEARD) ?? [];
const pairs = (desk: Store) => desk.get<[string, string][] | null>("unlinked") ?? [];
const skipped = (desk: Store) => desk.get<Record<string, string> | null>("doubts-no") ?? {};
const goneKeys = (db: Database): string[] => (db.query("select v from local where k glob 'met:*' and json_extract(v,'$.no')=1 order by rowid").all() as { v: string }[]).map((r) => (JSON.parse(r.v) as Met).who);

/** What was refused is stored by account. The names go with it, or nobody could tell later what it was. */
export function nameThem(desk: Store, who: Record<string, string>): void {
  const all = Object.entries({ ...namesIn(desk), ...who }).filter(([, n]) => n !== "");
  desk.set(NAMES, Object.fromEntries(all.slice(-2 * MOST)));
}
export const heardLeft = (desk: Store, h: HeardGone): void => desk.set(HEARD, [...heardGone(desk).filter((x) => x.id !== h.id), h].slice(-MOST));

/** The latest first. old: those from before names were kept, of which nothing can be shown. */
export function declined(desk: Store, nameOf: (key: string) => string | undefined): { list: Declined[]; old: number } {
  const kept = namesIn(desk), name = (k: string) => nameOf(k) || kept[k] || "", heard = heardGone(desk), known = new Set(heard.flatMap((h) => h.hashes));
  const all: Declined[] = [
    ...pairs(desk).map(([a, b]) => ({ id: "two:" + a + " " + b, kind: "two" as const, name: name(a), other: name(b) })),
    ...goneKeys(desk.db).map((k) => ({ id: "gone:" + k, kind: "gone" as const, name: name(k) })),
    ...heard.map((h) => ({ id: "heard:" + h.id, kind: "heard" as const, name: h.name, ...(h.by ? { other: h.by } : {}) })),
    ...Object.entries(skipped(desk)).map(([k, boss]) => ({ id: "boss:" + k, kind: "boss" as const, name: name(k), other: name(boss) })),
    ...nickAsks(desk).filter((a) => a.no).map((a) => ({ id: "nick:" + a.text, kind: "nick" as const, name: a.text })),
  ];
  const list = all.filter((x) => x.name !== "" && (x.other !== "" || x.kind === "heard"));
  return { list: list.reverse(), old: all.length - list.length + (desk.get<string[] | null>("heard-no") ?? []).filter((h) => !known.has(h)).length };
}

/** It may be asked or noted again. False: it is not there any more. */
export function askAgain(desk: Store, id: string): boolean {
  const at = id.indexOf(":"), kind = id.slice(0, at), what = id.slice(at + 1);
  if (kind === "two") {
    const all = pairs(desk), rest = all.filter(([a, b]) => a + " " + b !== what);
    if (rest.length === all.length) return false;
    desk.set("unlinked", rest);
  } else if (kind === "gone") {
    if (!desk.get<Met | null>("met:" + what)?.no) return false;
    desk.db.run("delete from local where k=?", ["met:" + what]);
  } else if (kind === "heard") {
    const h = heardGone(desk).find((x) => x.id === what);
    if (!h) return false;
    desk.set(HEARD, heardGone(desk).filter((x) => x !== h && x.id !== what));
    desk.set("heard-no", (desk.get<string[] | null>("heard-no") ?? []).filter((x) => !h.hashes.includes(x)));
  } else if (kind === "boss") {
    const { [what]: was, ...rest } = skipped(desk);
    if (was === undefined) return false;
    desk.set("doubts-no", rest);
  } else if (kind === "nick") {
    const all = nickAsks(desk);
    if (!all.some((a) => a.no && a.text === what)) return false;
    desk.set("nickasks", all.map((a) => { if (a.text !== what) return a; const { no: _no, ...rest } = a; return rest; }));
  } else return false;
  return true;
}
