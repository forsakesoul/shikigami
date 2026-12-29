// Which of the user's sessions is at hand: the one they typed in last, and those that know about a subject. On-call opens
// tabs beside the first, and tells the session of a chat whom it can ask (docs/oncall.md). Nothing here leaves this Mac.
import { homedir } from "node:os";
import { redact } from "../report.ts";
import { sessionAddress } from "./address.ts";
import { projectOf, type Past } from "./history.ts";
import { running, Sessions, systemDeps, type Deps } from "./index.ts";

export interface Knower { address: string; title: string; /** Closed: it has to be opened before it can be asked. */ closed?: true }

const DAY = 86_400_000, RECENT_MS = 14 * DAY, CLOSED = 60, ENOUGH = 3, SOME = 2;
/** Words that say nothing about a subject. */
const EMPTY = new Set(("the and for you are was not but can how what why who when with this that have has had from your our out get got all any now new one use its let see did does just like will would could should there here they them then than " +
  "app api web test tests main fix bug code file files https http com www " +
  "这个 那个 什么 怎么 可以 一下 我们 你们 他们 现在 就是 不是 还是 是不 没有 有没 时候 如果 因为 所以 但是 已经 知道 觉得 感觉 问题 能不 不能 不会 会不 今天 明天 昨天 大家 谢谢 自己 一个 这样 那样 这么 那么 多少 哪里 哪个 帮我 看看 看下 问下 请问 需要 应该 可能 直接 的话 支持").split(" "));

/** What a text is about: its words, and for Chinese every two characters beside each other. */
export function terms(text: string): Set<string> {
  const s = text.replace(/https?:\/\/\S+/gi, " ").toLowerCase(), out = new Set<string>();
  for (const [w] of s.matchAll(/[a-z][a-z0-9_.-]*[a-z0-9]/g)) for (const x of [w, ...w.split(/[_.-]+/)]) if (x.length >= 3 && !EMPTY.has(x)) out.add(x);
  for (const [run] of s.matchAll(/\p{Script=Han}{2,}/gu)) for (let i = 0; i + 1 < run.length; i++) { const x = run.slice(i, i + 2); if (!EMPTY.has(x)) out.add(x); }
  for (const [w] of s.matchAll(/[\p{Script=Katakana}ー]{3,}/gu)) out.add(w);
  return out;
}

type One = { p: Past; project: Set<string>; name: Set<string>; work: Set<string> };
const place = (p: Past): string => (p.dir === "" || p.dir === homedir() ? "" : projectOf(p.dir).name);
/** Best first; of two that fit as well, the one used last. `spread`: in how many projects a word is in the name of a
 * session. One that comes up in many of them, such as "reply", tells little about the subject. */
function best(about: Set<string>, list: One[], spread: ReadonlyMap<string, number>): Past[] {
  const weight = (x: string) => { const n = spread.get(x) ?? 0; return n <= 4 ? 1 : n <= 8 ? 0.5 : 0.2; };
  return list.map((o) => ({ p: o.p, score: [...about].reduce((sum, x) => sum + (o.project.has(x) ? 3 : (o.name.has(x) ? 3 : o.work.has(x) ? 1 : 0) * weight(x)), 0) }))
    .filter((x) => x.score >= ENOUGH).sort((a, b) => b.score - a.score || b.p.last - a.p.last).map((x) => x.p);
}

/** Sessions that may know about it, at most two: open ones first, else the closed one that fits best. `skip`: IDs. */
export async function knowers(about: string, skip: readonly string[] = [], deps: Deps = systemDeps(), sessions = new Sessions(deps)): Promise<Knower[]> {
  const words = terms(about);
  if (words.size === 0) return [];
  await sessions.tabs();
  const { history } = sessions, live = running(deps), now = deps.now();
  const one = (p: Past, work: string): One => ({ p, project: terms(place(p)), name: terms(p.title + " " + place(p)), work: terms(work) });
  const say = (p: Past, closed: boolean): Knower => ({ address: sessionAddress(p.agent, p.id), title: redact(p.title).text, ...(closed ? { closed: true as const } : {}) });
  const ok = (p: Past) => (p.worth || p.pinned) && !skip.includes(p.id);
  history.glance();
  const past = history.list().filter((p) => p.worth || p.pinned), where = new Map<string, Set<string>>();
  for (const p of past) for (const x of terms(p.title + " " + place(p))) if (words.has(x)) where.set(x, (where.get(x) ?? new Set()).add(place(p)));
  const spread = new Map([...where].map(([x, s]) => [x, s.size]));
  const open = live.flatMap((l) => { const d = history.doing(l.id, now), p = history.find(l.id)[0]; return p && ok(p) ? [one(p, d?.text ?? "")] : []; });
  const found = best(words, open, spread).slice(0, SOME);
  if (found.length > 0) return found.map((p) => say(p, false));
  const closed = past.filter((p) => ok(p) && now - p.last < RECENT_MS && !live.some((l) => l.id === p.id)).slice(0, CLOSED);
  return best(words, closed.map((p) => one(p, "")), spread).slice(0, 1).map((p) => say(p, true));
}

/** The Rex pane the user typed in last: a tab opened beside it is in the window they look at. Rex itself does not say
 * which of its sessions is in front. */
export function lastTyped(deps: Deps = systemDeps(), sessions = new Sessions(deps)): string | undefined {
  const now = deps.now();
  return running(deps).filter((l) => l.block !== undefined).map((l) => ({ block: l.block!, at: sessions.history.typedAt(l.id, now) }))
    .filter((x) => now - x.at < DAY).sort((a, b) => b.at - a.at)[0]?.block;
}
