// Learning about people from a chat app beside Lark: only those the user named, only the direct chat with them, and who talks
// in the groups that were handed over.
import { befriended, friends } from "./lark/friends.ts";
import { groupStudied, studying } from "./lark/group-study.ts";
import { countGroup, groupDue, type GroupReader } from "./lark/groups.ts";
import type { Desk } from "./lark/oncall.ts";
import { countPrivate, privateDue } from "./lark/talk.ts";

/** Asked this often whether something is due. */
export const STUDY_MS = 20_000;
/** The app may be closed: not counted again at once. */
const AGAIN_MS = 10 * 60_000;
const tried = new WeakMap<Desk, number>();
/** One look, beside the answers. times: when each chat was last used, where the app has such a list. */
export async function study(desk: Desk & { app: Exclude<Desk["app"], "lark"> }, main: Desk, open: () => GroupReader, times: () => Promise<{ chat: string; at: number }[]> = async () => []): Promise<void> {
  const app = desk.app, count = Date.now() >= (tried.get(desk) ?? 0) && privateDue(main, Date.now(), app, desk.ref), named = friends(main).some((f) => f.key.startsWith(app + ":") && desk.holds(f.chat)), groups = groupDue(main, desk), asked = studying(main);
  // "Pause everything" holds for reading too.
  if ((main.get("paused") ?? null) !== null || (desk.get("paused") ?? null) !== null || (!named && !groups && !asked && !(count && app === "wechat"))) return;
  if (count) tried.set(desk, Date.now() + AGAIN_MS);
  const from = open(), reader: GroupReader = desk.acct || desk.label ? Object.assign(Object.create(from) as GroupReader, { holds: (c: string) => desk.holds(c) }) : from;
  if (asked) groupStudied(main);
  if (groups && !studying(main)) await countGroup(main, desk, reader).catch(() => {});
  if (count && (named || app === "wechat")) await countPrivate(main, reader, times, Date.now(), app, desk.ref).catch(() => {});
  if (named) await befriended(main, reader, Date.now(), app);
}
