// On-call goes from one Mac of the user to another (docs/oncall.md, "Your other Macs"). The app talks to both, step by step:
// the one stops (give), and only when nothing is on its way out any more the other begins (take). Every step has the ID of the
// change and may come twice, from either app. A Mac that called it off (void) never begins under that ID, so that the first
// may go on (back). Late is better than twice: whoever is not sure stays quiet.
import { randomUUID } from "node:crypto";
import type { Paused } from "./oncall-controls.ts";
import type { Plan, Target } from "./oncall-policy.ts";
import { outOfQuota, type Reason } from "./oncall-view.ts";
import type { Desk } from "./oncall.ts";
import { textHash } from "./sent-log.ts";

/** Two changes at once, one each way: neither Mac begins while its own may still be under way. The app gives up before. */
const UNDER_WAY_MS = 4 * 60_000;
/** What waits longer is not answered out of the blue. */
const BACK_MS = 10 * 60_000;
/** An answer is out by then, or the service that sent it is gone. */
const FLYING_MS = 120_000;
/** For the ID of the other person in a direct chat. */
const PEER_MS = 30 * 86_400_000;
const OPEN = ["discovered", "queued", "drafting", "waiting", "changed", "sending", "unread", "handoff"], ROOMS = 60, IDS = 20;
const open = (r: { status: string; why?: Reason }): boolean => OPEN.includes(r.status) || outOfQuota(r);

type Chat = Pick<Target, "chat" | "name" | "scope" | "in" | "peer">;
type Room = Chat & { since: number; said: string[] };
/** Which chats are looked after, and which are switched off. */
export type Reach = { all: boolean; targets: Chat[]; off: (Chat & { never?: true })[] };
/** And from when each of them is to be read. */
export type Cover = Reach & { from: number; rooms: Room[]; /** What that Mac had begun with before. */ took: string[] };
export type Mac = { id: string; name: string };
type Handed = { id: string; to: Mac; at: number; groups: Paused["groups"]; cover: Cover; /** For this Mac alone. */ peers: Record<string, string>; /** The other one has begun. */ done?: true };
export class NoShift extends Error {}

const answers = (p: Plan | undefined): boolean => !!p && (p.allSince > 0 || Object.keys(p.targets).length > 0);
const covers = (desk: Desk): boolean => answers(desk.plan());
/** It was given away and nothing was begun here since. */
export const handed = (desk: Desk): Handed | undefined => desk.get<Handed | null>("handed") ?? undefined;
/** For every new plan: once it answers here again, that is over, and groups of sessions that were only held are theirs again. */
export function resumed(desk: Desk, next: Plan): { next: Plan; over: () => void } {
  const h = answers(next) ? handed(desk) : undefined;
  if (!h) return { next, over: () => {} };
  const held = new Set(h.groups.map((g) => g.chat));
  return { next: { ...next, excluded: next.excluded.filter((c) => !held.has(c)), exceptions: Object.fromEntries(Object.entries(next.exceptions ?? {}).filter(([c]) => !held.has(c))) }, over: () => desk.set("handed", null) };
}
/** Groups that sessions follow: they would answer beside the other Mac. */
export const followed = (desk: Desk): Paused["groups"] => desk.status().coverage.separate.filter((x) => x.party && x.priority !== "manual").map((x) => ({ chat: x.chat, name: x.name || x.chat }));
type List = "gave" | "took" | "void";
const ids = (desk: Desk, k: List): string[] => desk.get<string[] | null>("shift-" + k) ?? [];
const note = (desk: Desk, k: List, id: string): void => desk.set("shift-" + k, [id, ...ids(desk, k)].slice(0, IDS));
export const took = (desk: Desk): string[] => ids(desk, "took");

/** Around every answer that goes out. Written before the last look at the plan: whoever ends the plan sees it. */
export function flying(desk: Desk, id: string, chat: string, text: string | undefined): () => void {
  desk.set("flying:" + id, Date.now());
  if (text !== undefined) desk.set("mine:" + chat, [textHash(text), ...(desk.get<string[] | null>("mine:" + chat) ?? [])].slice(0, 10));
  return () => { desk.db.run("delete from local where k=?", ["flying:" + id]); };
}
const busy = (desk: Desk): boolean =>
  (desk.db.query("select v from local where k glob 'flying:*'").all() as { v: string }[]).some((r) => Date.now() - Number(JSON.parse(r.v)) < FLYING_MS);

/** What this account wrote there that was not the user. */
const said = (desk: Desk, chat: string): string[] => ["mine:", "said:"].flatMap((k) => (desk.get<string[] | null>(k + chat) ?? []).slice(0, 10));
// In Lark everybody has another ID for every app of the user.
const plain = (desk: Desk) => (t: Chat): Chat => ({ chat: t.chat, name: t.name, scope: t.scope, ...(t.in !== undefined ? { in: t.in } : {}), ...(t.peer !== undefined && desk.app !== "lark" ? { peer: t.peer } : {}) });
function reach(desk: Desk): Reach {
  const p = desk.plan(), chat = plain(desk);
  const off = p.excluded.map((c) => { const x = p.exceptions?.[c]; return { ...chat(x ?? { chat: c, name: c, scope: "person" }), ...(x?.never ? { never: true as const } : {}) }; });
  return { all: p.allSince > 0, targets: Object.values(p.targets).map(chat), off };
}
/** What this Mac looks after, or did until it gave that away and nobody said that it arrived. */
export function reachNow(desk: Desk): Reach | undefined {
  if (covers(desk)) return reach(desk);
  const h = handed(desk);
  return h && !h.done ? { all: h.cover.all, targets: h.cover.targets, off: h.cover.off } : undefined;
}
function cover(desk: Desk, now: number): Cover {
  const chat = plain(desk), floor = now - BACK_MS;
  // One that is not open was seen to at that time: nothing older in it is answered again.
  const rooms = desk.rooms().filter((r) => !r.target.assignment && (open(r) || r.at > floor)).sort((a, b) => b.at - a.at).slice(0, ROOMS)
    .map((r) => ({ ...chat(r.target), since: open(r) ? floor : r.at, said: said(desk, r.target.chat) }));
  return { ...reach(desk), from: floor, rooms, took: took(desk) };
}

/** Stops here. `busy`: something is still going out, ask again. */
export function give(desk: Desk, id: string, to: Mac, now: number): { busy: boolean; cover: Cover } {
  if (!to.id.trim()) throw new NoShift("other");
  let h = handed(desk);
  if (h?.id !== id) {
    // Given before, and begun here anew since: a step that comes late must not stop it again.
    if (ids(desk, "gave").includes(id) || !covers(desk) || desk.trial()) throw new NoShift("idle");
    const groups = followed(desk);
    const p = desk.plan(), peers = Object.fromEntries([...Object.values(p.targets), ...desk.rooms().map((r) => r.target)].flatMap((t) => (t.peer ? [[t.chat, t.peer]] : [])));
    h = { id, to, at: now, groups, cover: cover(desk, now), peers };
    desk.replan((q) => ({
      allSince: 0, targets: {}, excluded: [...new Set([...q.excluded, ...groups.map((g) => g.chat)])],
      exceptions: { ...q.exceptions, ...Object.fromEntries(groups.map((g) => [g.chat, { ...g, scope: "group" as const, since: now }])) },
    }), "stop", () => { desk.set("handed", h); note(desk, "gave", id); });
  }
  if (h.to.id !== to.id) throw new NoShift("other");
  // What went out while it stopped is known only now.
  return { busy: busy(desk), cover: { ...h.cover, rooms: h.cover.rooms.map((r) => ({ ...r, said: said(desk, r.chat) })) } };
}

/** Whose direct chat it is for this Mac, and which chats it cannot read. */
async function look(desk: Desk, c: Pick<Cover, "targets" | "rooms">, now: number): Promise<{ known: Map<string, string>; missing: Chat[] }> {
  const known = new Map(Object.entries(handed(desk)?.peers ?? {})), missing: Chat[] = [], owner = desk.plan().owner;
  if (desk.api.slow) return { known, missing };
  const named = new Set(c.targets.map((t) => t.chat)), queue = [...new Map([...c.rooms, ...c.targets].map((t) => [t.chat, t])).values()].filter((t) => named.has(t.chat) || (t.scope === "person" && t.peer === undefined));
  desk.api.owner = owner;
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let t = queue.shift(); t; t = queue.shift()) try {
      const { messages } = await desk.api.read({ ...t, since: now - PEER_MS });
      const peer = messages.find((m) => m.sender?.sender_type === "user" && m.sender.id !== owner)?.sender?.id;
      if (t.scope === "person" && peer) known.set(t.chat, peer);
    } catch { if (named.has(t.chat)) missing.push(t); }
  }));
  return { known, missing };
}

/** Begins here, with what the other one looked after and from where it left off. Returns the names of the chats that are not here. */
export async function take(desk: Desk, id: string, given: Cover, now: number): Promise<string[]> {
  if (took(desk).includes(id)) return [];
  const may = () => { if (ids(desk, "void").includes(id)) throw new NoShift("void"); if (desk.trial()) throw new NoShift("trial");
    const own = handed(desk);
    if (own && !own.done && !given.took.includes(own.id) && now - own.at < UNDER_WAY_MS) throw new NoShift("busy");
  };
  may();
  const { known, missing } = await look(desk, given, now), lost = new Set(missing.map((t) => t.chat));
  begin(desk, { ...given, targets: given.targets.filter((t) => !lost.has(t.chat)), rooms: given.rooms.filter((t) => !lost.has(t.chat)) }, now, known, may, () => note(desk, "took", id));
  return missing.map((t) => t.name || t.chat);
}

function begin(desk: Desk, given: Cover, now: number, known: Map<string, string>, may: () => void, also: () => void): void {
  const from = Math.max(given.from, now - BACK_MS);
  const target = (c: Chat, since: number): Target => ({ chat: c.chat, name: c.name, scope: c.scope, ...(c.in !== undefined ? { in: c.in } : {}), ...(c.peer ?? known.get(c.chat) ? { peer: c.peer ?? known.get(c.chat)! } : {}), since });
  // On duty here too: what is under way here is begun anew with the rest.
  const own = covers(desk) ? cover(desk, now) : undefined, rooms = new Map<string, Room>();
  for (const r of [...(own?.rooms ?? []), ...given.rooms]) {
    const twin = rooms.get(r.chat);
    // Seen to on one of the two is seen to.
    rooms.set(r.chat, { ...r, since: Math.max(r.since, twin?.since ?? 0, from), said: [...(twin?.said ?? []), ...r.said] });
  }
  const back = new Set((desk.get<Paused | null>("paused")?.groups ?? []).map((g) => g.chat));
  desk.replan((q) => {
    const exceptions = { ...q.exceptions }, targets = { ...q.targets };
    for (const c of back) delete exceptions[c];
    const excluded = new Set(q.excluded.filter((c) => !back.has(c)));
    for (const c of given.targets) targets[c.chat] ??= target(c, from);
    // Off means off, on whichever Mac it was said.
    for (const x of given.off) if (!excluded.has(x.chat)) { excluded.add(x.chat); exceptions[x.chat] = { ...target(x, now), byUser: true, ...(x.never ? { never: true } : {}) }; }
    for (const c of excluded) delete targets[c];
    for (const [c, t] of Object.entries(targets)) targets[c] = { ...t, since: rooms.get(c)?.since ?? from };
    return { allSince: given.all || q.allSince > 0 ? from : 0, targets, excluded: [...excluded], exceptions };
  }, "start", () => {
    may();
    for (const r of rooms.values()) {
      // As after words of the user: they are looked for first, and if there are none lately it goes on after the last answer.
      desk.set("room:" + r.chat, { target: target(r, r.since), since: r.since, own: [], turns: 0, status: "handoff", spoke: { id: "", at: 0 }, at: now });
      desk.set("said:" + r.chat, [...new Set([...r.said, ...(desk.get<string[] | null>("said:" + r.chat) ?? [])])].slice(0, 40));
    }
    desk.set("paused", null);
    also();
  });
}

/** This Mac will not begin under that ID any more. True: it has begun already. */
export function callOff(desk: Desk, id: string): boolean {
  return desk.db.transaction(() => { if (took(desk).includes(id)) return true; if (!ids(desk, "void").includes(id)) note(desk, "void", id); return false; }).immediate();
}

/** The other one said that it has begun. */
export function done(desk: Desk, id: string): void {
  const h = handed(desk);
  if (h?.id === id) desk.set("handed", { ...h, done: true } satisfies Handed);
}

/** The other one did not begin, or cannot be reached and the user wants this one: it goes on where it stopped. */
export function back(desk: Desk, id: string, now: number): boolean {
  const h = handed(desk);
  if (h?.id !== id || h.done) return false;
  begin(desk, h.cover, now, new Map(Object.entries(h.peers)), () => {}, () => {});
  return true;
}

/** The other one cannot be reached and may still answer; the user wants this one, for the chats that they were shown and no others.
 * From now on: what came before may be answered. Returns the names of the chats that are not here. */
export async function alone(desk: Desk, given: Reach, now: number): Promise<string[]> {
  if (covers(desk)) return [];
  if (desk.trial()) throw new NoShift("trial");
  if (!given.all && given.targets.length === 0) throw new NoShift("nothing");
  const { known, missing } = await look(desk, { targets: given.targets, rooms: [] }, now), lost = new Set(missing.map((t) => t.chat));
  const targets = given.targets.filter((t) => !lost.has(t.chat));
  if (covers(desk)) return [];
  if (desk.trial()) throw new NoShift("trial");
  if (given.all || targets.length > 0) begin(desk, { all: given.all, off: given.off, targets, from: now, rooms: [], took: [] }, now, known, () => {}, () => {});
  return missing.map((t) => t.name || t.chat);
}
/** This Mac, for the others: names can be the same. */
export function macId(desk: Desk): string {
  const old = desk.get<string | null>("mac");
  if (old) return old;
  const id = randomUUID();
  desk.set("mac", id);
  return id;
}
