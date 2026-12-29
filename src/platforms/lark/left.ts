// Who has left the company. Lark tells it only when it is asked for those alone: the ordinary search returns them like everybody
// else. Somebody it does not return is not known to be here either, and a failed question says nothing. Kept is the day it was
// found out, which is not the day they left. Nothing that was noted about them is deleted.
import type { Database } from "bun:sqlite";
import type { Desk } from "./oncall.ts";
import type { Locale } from "../../i18n.ts";
import { ME, traitsIn } from "./card.ts";
import { clean, covers, key, sameText, named, type Duty } from "./duty.ts";
import { escaped, finds, PLAIN, says } from "./names.ts";

export interface Gone { name: string; /** When it was found out. */ at: number }
interface Left { owner: string; /** When each was asked about last. */ asked: Record<string, number>; /** When all direct chats were looked through. */ chatted: number; people: Record<string, Gone> }
const DAY = 86_400_000, PAGE = 30;
const stored = (db: Database): Left | null => { const r = db.query("select v from local where k='left'").get() as { v: string } | null; return r && (JSON.parse(r.v) as Left | null); };
export const leftIn = (db: Database): ReadonlyMap<string, Gone> => new Map(Object.entries(stored(db)?.people ?? {}));
export const dayFound = (g: Gone): string => { const d = new Date(g.at); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };

const json = <T>(db: Database, like: string): T[] => (db.query("select v from local where k like ? and v!='null'").all(like) as { v: string }[]).map((r) => JSON.parse(r.v) as T);
/** Everybody from Lark that something here is about. */
function known(desk: Desk): string[] {
  const db = desk.db, plan = desk.plan(), talk = desk.get<{ people?: Record<string, unknown> } | null>("talk");
  const ids = [...Object.keys(stored(db)?.people ?? {}), ...json<{ peer?: string; state: string }>(db, "follow:%").filter((f) => f.state !== "done").map((f) => f.peer),
    ...[...Object.values(plan?.targets ?? {}), ...Object.values(plan?.exceptions ?? {})].map((t) => t.peer), ...desk.rooms().map((r) => r.target.peer), ...Object.keys(desk.trusted()),
    ...json<{ people?: { id: string }[] }>(db, "delegate:%").flatMap((s) => (s.people ?? []).map((p) => p.id)), ...traitsIn(db).flatMap((t) => [t.who, t.to]), ...json<{ who: string }>(db, "fact:%").map((f) => f.who), ...Object.keys(talk?.people ?? {}), ...json<{ who: string }>(db, "met:%").map((m) => m.who)];
  return [...new Set(ids)].filter((k): k is string => k !== undefined && /^ou_\w+$/.test(k) && k !== plan?.owner);
}
type User = { open_id?: string; localized_name?: string };
/** One step: a page of those not asked about for a day, new ones at once. True: there may be more to do. Throws when Lark does not answer, and then nothing changes. */
export async function checkLeft(desk: Desk, now = Date.now()): Promise<boolean> {
  const owner = desk.plan()?.owner;
  if (!owner || (desk.get("paused") ?? null) !== null) return false;
  const read = (): Left => { const s = stored(desk.db); return s?.owner === owner ? s : { owner, asked: {}, chatted: 0, people: {} }; };
  const before = read(), due = known(desk).filter((k) => now - (before.asked[k] ?? 0) >= DAY).slice(0, PAGE - 1), wide = due.length === 0;
  if (wide && now - before.chatted < DAY) return false;
  const asked = async (...of: string[]): Promise<Map<string, string>> => {
    const r = await desk.api.get("contact", "+search-user", ...of, "--left-organization", "--page-size", String(PAGE));
    if (!Array.isArray(r?.users)) throw Error("Invalid search page");
    return new Map((r.users as User[]).flatMap((u) => (u.open_id ? [[u.open_id, clean(u.localized_name ?? "")] as const] : [])));
  };
  // The user is asked about too: they have not left, so an answer with them in it did not go by the question.
  const found = wide ? await asked("--has-chatted") : await asked("--user-ids", [...due, owner].join(","));
  if (found.has(owner) || (!wide && [...found.keys()].some((k) => !due.includes(k)))) throw Error("The search did not go by who left");
  if (desk.plan()?.owner !== owner) return false;
  const s = read(), people = { ...s.people }, times = { ...s.asked };
  // Not among them any more: back, or it was a mistake. Only for those that were asked about by name.
  for (const k of due) { times[k] = now; if (!found.has(k)) delete people[k]; }
  for (const [k, name] of found) people[k] = { name: name || people[k]?.name || k, at: people[k]?.at ?? now };
  desk.set("left", { owner, asked: times, chatted: wide ? now : s.chatted, people } satisfies Left);
  return true;
}

/** Somebody who left, with the names that can only mean them. */
export interface Absent { who: string; name: string; names: string[] }
export function absent(db: Database, gone: ReadonlyMap<string, Gone> = leftIn(db)): Absent[] {
  if (gone.size === 0) return [];
  const traits = traitsIn(db), talk = (db.query("select v from local where k='talk'").get() as { v: string } | null)?.v;
  const nicks = (list: typeof traits) => list.filter((t) => (t.what === "call" || t.what === "mention" || t.what === "aka") && t.state !== "no" && t.text !== PLAIN && (t.by === "said" || t.seen >= 2)).map((t) => t.text);
  const all = [...traits.map((t) => ({ who: t.who, name: t.name })), ...json<{ who: string; name: string }>(db, "fact:%"), ...json<{ who: string; name: string }>(db, "met:%"), ...Object.entries((talk ? (JSON.parse(talk) as { people?: Record<string, { name?: string }> } | null)?.people : undefined) ?? {}).map(([who, x]) => ({ who, name: x.name ?? "" }))];
  const here = new Set([...all.filter((x) => !gone.has(x.who)).map((x) => x.name), ...nicks(traits.filter((t) => !gone.has(t.who)))].map(key));
  return [...gone].map(([who, g]) => ({ who, name: g.name, names: [...new Set([g.name, ...nicks(traits.filter((t) => t.who === who))])].filter((n) => key(n).length >= 2 && !here.has(key(n))) }));
}
export const comesUp = (text: string, a: Absent): boolean => a.names.some((n) => says(text, n));

const OVER = /离职|離職|退職|不在(?:公司|了|这)|走了|\bleft\b|no longer (?:here|with|works?)|ya no (?:trabaja|está)|dej[oó] la empresa/iu;
/** Does the text call them in, or send somebody to them? Saying that they left, or what they did, is fine. */
export function pointsTo(text: string, a: Absent): boolean {
  if (text.includes(a.who)) return true;
  if (a.names.length === 0) return false;
  const n = "(?:" + a.names.map((x) => finds(x).source).join("|") + ")", at = "[@＠「“\"]?\\s*" + n;
  const asks = new RegExp([
    "[@＠]\\s*" + n,
    // "找小江", but not "别找小江" and not what the user does or did: "我去问小江".
    "(?<!(?:别|不用|不要|没有?|不必|不能|无法|不需要)(?:再|去)?)(?<!(?<![帮替给跟和叫让])我(?:去|来|再|先|会|已经|刚才?|之前|昨天)?)(?:找|问|咨询|请教|联系|私聊|私信|麻烦|转给|交给|发给|抄送|对接|拉上?|叫上?|喊上?)(?:一?下|问|一声|到)?\\s*" + at + "(?!\\s*(?:之前|以前|留下|写的|做的))",
    "(?<!我(?:去|来|再|先|会|已经|刚才?|之前|昨天)?)(?:跟|和|给|向)\\s*" + at + "\\s*(?:说|讲|确认|对一?下|沟通|聊|核对|提|看|发|打|要)",
    "(?<!(?:之前|以前|原来|原先|过去)(?:都|一直)?是?)" + n + "\\s*(?:那边|这边|来|会|在|现在|可以|能|还)*\\s*(?:负责|处理|跟进|对接|看一?下|帮)",
    "(?<!\\b(?:I|don['’]t|not)(?:['’]ll| will| can)?\\s)\\b(?:ask|contact|ping|message|email|call|reach out to|talk to|check with|speak (?:to|with)|go to|loop in|hand (?:it|this) to)\\s+" + at,
    "(?<!别|不用|不要|不必)(?:让|叫|请)\\s*" + at + "\\s*(?:再|先|直接|尽快)?(?:跟|和|给|来|去|帮|看|联系|处理|跟进|对|加|拉|发)",
    n + "\\s+(?:is (?:responsible|in charge|on it|handling)|handles|owns|will|can|takes care)\\b",
    n + "\\s*(?:さん|君|くん)?\\s*(?:に(?:聞|確認|連絡|相談|頼|お願い)|が担当|まで(?:ご)?連絡)",
    "(?<!\\bno )\\b(?:pregunta(?:le|r)?|habla(?:r)?|contacta(?:r)?|escr[ií]be?(?:le|r)?|consulta(?:r)?|avisa(?:r)?|ll[aá]ma(?:le|r)?)\\s+(?:a|con)\\s+" + at,
    n + "\\s+(?:se encarga|lleva|puede|es responsable)",
  ].join("|"), "iu");
  return text.split(/[。！？!?\n]+|\.(?=\s|$)/u).some((part) => !OVER.test(part) && asks.test(part));
}
/** Those a message must not send anybody to. to: who gets it. */
export const strands = (text: string, list: readonly Absent[], to: readonly (string | undefined)[] = []): Absent[] => list.filter((a) => !to.includes(a.who) && pointsTo(text, a));

export const goneWord: Record<Locale, string> = { zh: "已离职", en: "has left the company", ja: "退職済み", es: "ya no está en la empresa" };
export function strandText(lang: Locale, who: readonly Absent[]): string {
  const n = who.map((a) => a.name).join(", ");
  return {
    zh: "shikigami lark: 没发出去。" + n + " 已离职，别 @，也别让人去找 TA。改成现在负责的人；不知道是谁就问用户，不要猜，再发。不用解释 TA 为什么离开。",
    en: "shikigami lark: not sent. " + n + " left the company: do not mention them with @ or send anybody to them. Name whoever has it now; if you do not know, ask the user and do not guess. Then send again. Do not explain why they left.",
    ja: "shikigami lark: 送信していません。" + n + " は退職しています。@ したり、その人に聞くよう案内したりしないでください。今の担当者に直し、分からなければユーザーに確認してから送ってください。退職の理由には触れないでください。",
    es: "shikigami lark: no enviado. " + n + " ya no está en la empresa: no lo menciones con @ ni mandes a nadie a hablar con esa persona. Nombra a quien lo lleva ahora; si no lo sabes, pregunta al usuario, sin adivinar. No expliques por qué se fue.",
  }[lang];
}

/** What nobody has now: duties of those who left that nobody here has too. */
export function loose<T extends Duty & { who: string }>(use: readonly T[], gone: ReadonlyMap<string, Gone>, not: readonly string[] = []): (T & { id?: string })[] {
  const here = use.filter((f) => !gone.has(f.who));
  return use.filter((f) => gone.has(f.who) && f.who !== ME && !not.includes((f as { id?: string }).id ?? "") && !here.some((x) => (named(f) && named(x) ? covers(x, f) || covers(f, x) : sameText(x, f))));
}
