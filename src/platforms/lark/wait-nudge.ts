// Waiting for a colleague: the session is told to ask again only after they had a day at work to answer, in the hours in
// which they work, and not while they are on leave. The third time it is for the user what becomes of it. Nothing is sent to anybody here.
import { promptLocale, localeOf } from "../../i18n.ts";
import { selfTyped } from "../../idle.ts";
import { dm } from "../../deliver.ts";
import { reaches } from "../../sessions/put-state.ts";
import { awayAt, type Leave } from "./away.ts";
import { items, put, waits, type Item } from "./board.ts";
import type { Desk } from "./oncall.ts";
import { keyOf, persons, personOf } from "./people.ts";
import { thereIn } from "./there.ts";

const STEP = 30 * 60_000, LOOK_MS = 10 * 60_000, FROM = 9, TO = 18, LONG = 30 * 86_400_000;
/** One day at work. Public holidays are not known. */
export const WORKDAY = (TO - FROM) * 3_600_000;
/** After one day at work, and then after two more each time. The third one goes to the user. */
export const TIMES = 3;

const clocks = new Map<string, Intl.DateTimeFormat>();
/** Are they at work at that moment? Without a zone it is the time here. */
export function atWork(at: number, zone?: string): boolean {
  if (zone === undefined) { const d = new Date(at); return ![0, 6].includes(d.getDay()) && d.getHours() >= FROM && d.getHours() < TO; }
  if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", hour: "2-digit", hourCycle: "h23" }));
  const parts = clocks.get(zone)!.formatToParts(at), of = (t: string) => parts.find((p) => p.type === t)?.value ?? "", h = Number(of("hour"));
  return !["Sat", "Sun"].includes(of("weekday")) && h >= FROM && h < TO;
}
/** How long they were at work between the two, to half an hour. */
export function worked(from: number, to: number, zone?: string): number {
  let sum = 0;
  for (let at = Math.max(from, to - LONG); at < to; at += STEP) if (atWork(at, zone)) sum += Math.min(STEP, to - at);
  return sum;
}

/** The accounts of whoever an item waits for: by the direct chat, else by a name that only one person has. */
function keysOf(desk: Desk, x: Item): string[] {
  const all = persons(desk.db);
  if (x.chat) for (const d of [desk, ...desk.others]) {
    const peer = d.plan()?.targets[x.chat]?.peer;
    if (peer) { const k = keyOf(d.app, peer); return personOf(all, k)?.accounts.map((a) => a.key) ?? [k]; }
  }
  const named = all.filter((p) => p.name === x.waits);
  return named.length === 1 ? named[0]!.accounts.map((a) => a.key) : [];
}
const onLeave = (off: ReadonlyMap<string, Leave>, x: Item, keys: readonly string[]): boolean => keys.some((k) => off.has(k)) || [...off.values()].some((l) => l.name === x.waits);

const looked = new WeakMap<Desk, number>();
export async function nudge(desk: Desk, at = Date.now()): Promise<void> {
  if (at - (looked.get(desk) ?? 0) < LOOK_MS) return;
  looked.set(desk, at);
  // Only what was noted with `wait`: what stood on the board before that would come up all at once.
  const list = items(desk).filter((x) => x.dir !== undefined && x.owner && x.waits !== undefined && x.waits !== "me" && !x.back && (x.nudged?.n ?? 0) < TIMES);
  if (list.length === 0) return;
  const off = awayAt(desk.db, at), watches = waits(desk).watches, by = new Map<string, Item[]>();
  for (const x of list) {
    if (x.chat !== undefined && watches.some((w) => w.chat === x.chat && (w.answered ?? 0) > x.since)) continue;
    const keys = keysOf(desk, x), zone = keys.map((k) => thereIn(desk.db, k, at)?.zone).find((z) => z), last = Math.max(x.since, x.nudged?.at ?? 0);
    if (!atWork(at, zone) || onLeave(off, x, keys) || worked(last, at, zone) < (x.nudged ? 2 : 1) * WORKDAY) continue;
    by.set(x.owner, [...(by.get(x.owner) ?? []), x]);
  }
  const zh = promptLocale(localeOf(desk.get("locale"))) === "zh", me = selfTyped();
  for (const [owner, some] of by) {
    const each = some.map((x) => {
      const n = (x.nudged?.n ?? 0) + 1, head = "- " + x.id + " " + x.what + (zh ? "，在等 " : ", waits for ") + x.waits + (x.chat ? " (" + x.chat + ")" : "");
      return head + (n < TIMES ? (zh ? "。可以再问一次" : ". You can ask once more") : zh ? "。已经问过几次了，别再问对方。用 " + me + " oncall wait '…' --for me 让用户定：再等等、换个人，还是不要了" : ". It was asked several times: do not ask them again. Let the user decide with " + me + " oncall wait '…' --for me: wait longer, ask somebody else, or drop it");
    });
    const out = await dm(desk.exec, owner, (zh ? "式神：这几件等了至少一个工作日还没回，现在是对方的上班时间。先看聊天里是不是已经回了，再在原来那条下面问，怎么发按那个聊天平时的规矩：\n" : "Shikigami: no answer to these for a day at work or longer, and it is working time for them now. First look whether they answered in the chat. Then ask under your message, the way messages go out in that chat:\n") + each.join("\n") + (zh ? "\n已经不用等的就划掉：" + me + " oncall wait done <编号>" : "\nTick off what you no longer wait for: " + me + " oncall wait done <id>")).catch(() => null);
    if (reaches(out, owner)) for (const x of some) if (items(desk).some((y) => y.id === x.id)) put(desk, x.id, { nudged: { n: (x.nudged?.n ?? 0) + 1, at } }, x.at);
  }
}
