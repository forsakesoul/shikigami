// Whose a message of a direct Lark chat is that no rule settles: what src/triage.ts needs to know, and `shikigami lark sorted`.
import type { Locale } from "../../i18n.ts";
import type { History } from "../../sessions/history.ts";
import { candidates, gives, LEVELS, levelOf, setLevel, sortOut, WAIT_MS, worksOn, type Level, type Open } from "../../triage.ts";
import { readState, sortedTally, type Judged, type Unsettled } from "../../wake.ts";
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
  const rooms = await d.rooms();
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
  const began = performance.now(), spent = () => performance.now() - began;
  const some = few.map((s) => { if (spent() > READ_MS) return s; try { return { ...s, ...worksOn(d.history(), s.owner, d.now) }; } catch { return s; } });
  const got = await sortOut({ message, before, work: d.work, locale: d.locale }, some, new AbortController().signal, { now: d.now, ...(d.ask ? { ask: d.ask } : {}), waitMs: Math.max(0, (d.waitMs ?? WAIT_MS) - spent()) });
  return got && { ...got, auto: (v) => gives(level, v) };
}

const words: Record<Locale, { level: Record<Level | "usual", string>; counts: (c: ReturnType<typeof sortedTally>) => string }> = {
  zh: { level: { auto: "自动送", hint: "只提示", off: "关", usual: "没有设过：小模型认出来的自动送，别的模型只提示" }, counts: (c) => "7 天内问了 " + c.asked + " 条：送给了别的会话 " + c.gave + "（回了 " + c.right + "，转走 " + c.passedOn + "），归原来的会话 " + c.same + "，只提示 " + c.hinted + "（照着转了 " + c.hintTaken + "），都不是 " + c.none + "，拿不准 " + c.unsure + "，没答上 " + c.failed + "，超时 " + c.late },
  en: { level: { auto: "give it to the session", hint: "only say so", off: "off", usual: "not set: what the small model finds is given, other models only say so" }, counts: (c) => "asked about " + c.asked + " in 7 days: given to another session " + c.gave + " (answered " + c.right + ", passed on " + c.passedOn + "), the chat's own " + c.same + ", only said " + c.hinted + " (followed " + c.hintTaken + "), none " + c.none + ", unsure " + c.unsure + ", no answer " + c.failed + ", too late " + c.late },
  ja: { level: { auto: "自動で渡す", hint: "知らせるだけ", off: "オフ", usual: "未設定: 小さいモデルの判断は自動で渡し、ほかのモデルは知らせるだけ" }, counts: (c) => "7 日間に " + c.asked + " 件を確認: 別のセッションに渡した " + c.gave + "（返信 " + c.right + "、転送 " + c.passedOn + "）、元の担当 " + c.same + "、知らせただけ " + c.hinted + "（そのとおり転送 " + c.hintTaken + "）、該当なし " + c.none + "、不明 " + c.unsure + "、回答なし " + c.failed + "、時間切れ " + c.late },
  es: { level: { auto: "se entrega", hint: "solo se avisa", off: "no", usual: "sin ajustar: lo que halla el modelo pequeño se entrega, los demás solo avisan" }, counts: (c) => c.asked + " consultas en 7 días: entregados a otra sesión " + c.gave + " (respondidos " + c.right + ", pasados " + c.passedOn + "), de la sesión del chat " + c.same + ", solo avisados " + c.hinted + " (seguidos " + c.hintTaken + "), de ninguna " + c.none + ", sin certeza " + c.unsure + ", sin respuesta " + c.failed + ", tarde " + c.late },
};
/** Shows the level and the counts, or sets the level. Undefined: not a level. */
export function sortedCommand(env: NodeJS.ProcessEnv, to: string | undefined, json: boolean, lang: Locale): string | undefined {
  if (to !== undefined) {
    const level = LEVELS.find((l) => l === to);
    if (level === undefined && to !== "default") return undefined;
    setLevel(env, level);
  }
  const level = levelOf(env), counts = sortedTally(readState(env)), W = words[lang];
  return json ? JSON.stringify({ level: level ?? "default", ...counts }) : W.level[level ?? "usual"] + "\n" + W.counts(counts);
}
