// Which of the user's sessions is at hand: the one they typed in last, and those that know about a subject. On-call opens
// tabs beside the first, and tells the session of a chat whom it can ask (docs/oncall.md). Nothing here leaves this Mac.
import { homedir } from "node:os";
import { redact } from "../report.ts";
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

type One = { p: Past; name: Set<string>; work: Set<string> };
/** Best first; of two that fit as well, the one used last. A word that many sessions share tells nothing. */
function best(about: Set<string>, list: One[]): Past[] {
  const count = new Map<string, number>();
  for (const o of list) for (const x of about) if (o.name.has(x) || o.work.has(x)) count.set(x, (count.get(x) ?? 0) + 1);
  const many = Math.max(2, list.length / 3);
  return list.map((o) => {
    let score = 0;
    for (const x of about) {
      const n = count.get(x) ?? 0;
      if (n === 0 || n > many) continue;
      if (o.name.has(x)) score += n === 1 || !/^\p{Script=Han}/u.test(x) ? 3 : 2;
      else if (o.work.has(x)) score += 1;
    }
    return { p: o.p, score };
  }).filter((x) => x.score >= ENOUGH).sort((a, b) => b.score - a.score || b.p.last - a.p.last).map((x) => x.p);
}

/** Sessions that may know about it, at most two: open ones first, else the closed one that fits best. `skip`: IDs. */
export async function knowers(about: string, skip: readonly string[] = [], deps: Deps = systemDeps(), sessions = new Sessions(deps)): Promise<Knower[]> {
  const words = terms(about);
  if (words.size === 0) return [];
  await sessions.tabs();
  const { history } = sessions, live = running(deps), now = deps.now(), home = homedir();
  const one = (p: Past, work: string): One => ({ p, name: terms(p.title + " " + (p.dir === "" || p.dir === home ? "" : projectOf(p.dir).name)), work: terms(work) });
  const say = (p: Past, closed: boolean): Knower => ({ address: p.agent + "-" + p.id.slice(0, 8), title: redact(p.title).text, ...(closed ? { closed: true as const } : {}) });
  const ok = (p: Past) => (p.worth || p.pinned) && !skip.includes(p.id);
  const open = live.flatMap((l) => { const d = history.doing(l.id, now), p = history.find(l.id)[0]; return p && ok(p) ? [one(p, d?.text ?? "")] : []; });
  const found = best(words, open).slice(0, SOME);
  if (found.length > 0) return found.map((p) => say(p, false));
  history.glance();
  const closed = history.list().filter((p) => ok(p) && now - p.last < RECENT_MS && !live.some((l) => l.id === p.id)).slice(0, CLOSED);
  return best(words, closed.map((p) => one(p, ""))).slice(0, 1).map((p) => say(p, true));
}

/** The Rex pane the user typed in last: a tab opened beside it is in the window they look at. Rex itself does not say
 * which of its sessions is in front. */
export function lastTyped(deps: Deps = systemDeps(), sessions = new Sessions(deps)): string | undefined {
  const now = deps.now();
  return running(deps).filter((l) => l.block !== undefined).map((l) => ({ block: l.block!, at: sessions.history.typedAt(l.id, now) }))
    .filter((x) => now - x.at < DAY).sort((a, b) => b.at - a.at)[0]?.block;
}
