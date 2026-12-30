// What was brought from another computer (oncall-backup.ts) meets a new sign-in to Lark. Lark calls people by an ID of its own
// for every app, and a new computer mostly gets a new one, so the user has another ID there. Chats keep theirs. Whether it is
// the same user is told by the chat they have with themselves.
import type { Paused } from "./oncall-controls.ts";
import type { Desk } from "./oncall.ts";
import type { Target } from "./oncall-policy.ts";

const KEY = "moved-lark";
type Old = { owner: string; self: string };
export function brought(desk: Desk, owner: string, self: string): void { desk.set(KEY, { owner, self } satisfies Old); }

/** Somebody signed in who has another ID than the one that was brought: is it the same user? */
export async function sameUser(desk: Desk, owner: string): Promise<boolean> {
  const old = desk.get<Old | null>(KEY);
  if (!old) return false;
  return old.owner === owner || (await desk.api.self(owner))[0]?.chat_id === old.self;
}
/** Within the change of the plan. True: it is the same user under a new ID, so the IDs of others are not theirs any more either. Who it is in a direct chat is seen by its messages. */
export function adopt(desk: Desk, owner: string, self: string): boolean {
  const old = desk.get<Old | null>(KEY);
  if (!old) return false;
  desk.set(KEY, null);
  if (old.owner === owner) return false;
  // Somebody else's chats are none of theirs.
  if (old.self !== self) { desk.set("paused", null); return false; }
  desk.db.run("update local set v=replace(v,?1,?2) where instr(v,?1)>0", [old.owner, owner]);
  const paused = desk.get<Paused | null>("paused");
  if (paused) desk.set("paused", { ...paused, targets: Object.fromEntries(Object.entries(paused.targets).map(([c, t]) => [c, unnamed(t)])) } satisfies Paused);
  return true;
}
export function unnamed(t: Target): Target { const { peer: _, ...rest } = t; return rest; }
