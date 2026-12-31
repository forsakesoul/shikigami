// What brings somebody back to the user's mind: one or two sentences on who this is, and any number of single concrete
// things. Taken out of the chats by the question that is asked about them anyway, or noted by the user. For the user's eyes
// on this computer: no session is told any of it and no draft has it.
import { randomUUID } from "node:crypto";
import type { Database } from "bun:sqlite";
import { redact } from "../../report.ts";
import { secretive } from "../../secretive.ts";
import type { Locale } from "../../i18n.ts";
import { clean, key as plain } from "./duty.ts";
import { OWN_FORM, OWN_PART } from "./own.ts";
import { apart, appOf, delicate, hiddenApp, setApart, type AppName, type Met } from "./people.ts";

export interface Quoted { mine: boolean; text: string }
/** from: the messages it rests on. was: how it was put before. first: when the user put it before all others. */
export interface Impression { id: string; key: string; name: string; text: string; at: number; by: "said" | "read"; sure: boolean; weight: number; where?: string; group?: true; quote?: Quoted[]; from?: string[]; was?: string[]; first?: number }
/** by read: written anew with what is read next. */
interface Gist { key: string; name: string; text: string; at: number; by: "said" | "read"; /** How the two met, in the user's words: it stands before what the AI writes. */ met?: string }
const whole = (g: Gist): string => [g.met, g.text].filter(Boolean).join(" · ");
/** One line that was shown to the AI. */
export interface Shown { id: string; at: number; by: string; mine: boolean; /** Not written by the one whose name it has. */ agent?: boolean; /** Spoken, and written down by a program: never quoted. */ voice?: true; text: string }
type Store = { db: Database; set(key: string, value: unknown): void; get<T>(key: string): T | undefined };

const LONG = 60, GIST = 90, MOST = 100, QUOTES = 3, GONE = 400;
const speak: Record<Locale, string> = { zh: "Chinese", en: "English", ja: "Japanese", es: "Spanish" }, you: Record<Locale, string> = { zh: "你", en: "you", ja: "あなた", es: "tú" };
/** What somebody is like is nobody's business here, only what happened. */
const JUDGED = /性格|脾气|脾氣|人品|靠谱|不靠谱|小气|小氣|懒|懶|聪明|聰明|愚蠢|虚伪|自私|(?:人|很)(?:好|坏|差|笨|傻|丑|胖|漂亮|难相处|热情|随和|幽默)|怠け|意地悪|頭がいい|優しい人|\b(?:lazy|stupid|smart|kind person|unreliable|reliable|selfish|ugly|pretty|vago|tonto|egoísta|simpátic[oa])\b/iu;
const MORE = /病|手术|手術|住院|怀孕|懷孕|流产|体检|吃药|妊娠|薬|薪|工资|工資|收入|存款|欠(?:了|债|钱)|借钱|给料|年収|借金|\b(?:ill(?:ness)?|sick|cancer|surgery|hospital|pregnan|salary|income|debt|loan|enferm|cáncer|embaraz|sueldo|salario|deuda)|政治|宗教|信仰|选举|選挙|出轨|不倫|吵架|分手|相亲|\b(?:politic|religio|election|affair|cheat(?:ed|ing) on|broke up)/iu;

const hash = (id: string) => Bun.hash(id).toString(36);
export const impressions = (db: Database): Impression[] => (db.query("select v from local where k glob 'impress:*' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Impression);
const gists = (db: Database): Gist[] => (db.query("select v from local where k glob 'gist:*' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Gist);
/** The user's own first, then what they put first, then what tells most, then the newest. */
const order = (a: Impression, b: Impression) => (b.first ?? 0) - (a.first ?? 0) || Number(b.by === "said") - Number(a.by === "said") || Number(b.sure) - Number(a.sure) || b.weight - a.weight || b.at - a.at;
const put = (desk: Store, i: Impression) => desk.set("impress:" + i.id, i);
const wanted = (desk: Store, k: string) => !hiddenApp(desk, appOf(k)) && !desk.get<Met | null>("met:" + k)?.no;

/** What the question about a chat asks for as well. who: several people are asked about, each by a key. */
export const MOMENTS_FORM = (who: boolean): string => '"moments":[{' + (who ? '"who":string,' : "") + '"text":string,"proof":[number],"sure":boolean,"weight":1|2|3,"same":string|null}],' + OWN_FORM(who);
export function momentsPart(desk: Store, lang: Locale, people: readonly { alias?: string; key: string }[], gist: boolean): string {
  const all = impressions(desk.db), known = people.flatMap((p) => all.filter((i) => i.key === p.key).sort(order).slice(0, 12).map((i) => ({ id: i.id, ...(p.alias ? { who: p.alias } : {}), text: i.text, ...(i.by === "said" ? { fixed: true } : {}) })));
  const was = gist && people[0] ? desk.get<Gist | null>("gist:" + people[0].key) : undefined, old = was?.by === "read" ? was.text : undefined, met = was?.met, them = people[0]?.alias ? "that person" : '"them"';
  return 'moments: "me" may not remember who somebody is. Give what would bring them back to mind at once: single concrete things, at most 6, such as what the two did together, something ' + them + " told about their own life, a place they went to, a favour asked or done, a sentence of theirs that is hard to forget. " +
    "Each is one plain statement of at most 40 characters in " + speak[lang] + ", with the detail that nobody else would share: the place, the thing, the occasion. It is read months later without the chat, so no \"yesterday\" and nothing that needs the lines. Begin with what happened: no name and no pronoun for the person; \"me\" is \"" + you[lang] + "\". " +
    "Not a moment: an interest or a trait in general (likes travelling, is into food), greetings, fixing a time, how work stands, links and news passed on. Exact words of theirs go in quotation marks, only if copied from a line. " +
    'proof: the 1 to 3 lines that say it, not lines with "agent":true. sure: false if the lines leave room for doubt, such as a joke, or whose story it is. weight: 3 if it could only be this person, 1 if it could be many. ' +
    "same: the id under Known moments that is about the same thing, then text puts both into one statement; else null. Do not give a known one again without anything new. " +
    (gist ? 'gist: who this is, for "me" who has forgotten: in at most 60 characters in ' + speak[lang] + ", one or two sentences, what they are to \"" + you[lang] + "\", how the two know each other, and what they talked about last. Only what the lines or Known gist say; leave out what is not known, do not say that it is not known, and give null if nothing is. " : "") +
    "For " + (gist ? "both" : "moments") + ": never health, money, pay, addresses, papers, numbers, beliefs, politics, quarrels, love affairs, what they confided about somebody else, or any judgement of a person, good or bad. Invent nothing and combine nothing that the lines do not combine. Few or none is a good answer. " +
    OWN_PART +
    (known.length ? "Known moments: " + JSON.stringify(known) + " " : "") + (old ? "Known gist: " + JSON.stringify(old) + " " : "") + (met ? "How they met is noted already, do not say it again: " + JSON.stringify(met) + " " : "") + "\n";
}
export const GIST_FORM = '"gist":string|null';

/** Fit to be kept, whatever the AI thought of it: nothing private, no judgement, and no number or quotation that the lines do not have. */
function fit(value: unknown, proof: readonly Shown[], most: number): string | undefined {
  const text = typeof value === "string" ? clean(value).replace(/[。.]$/u, "") : "", said = proof.map((l) => l.text).join("\n");
  if ([...text].length < 4 || [...text].length > most || delicate(text) || secretive(text) || redact(text).text !== text || JUDGED.test(text) || MORE.test(text) || /(?<![a-z])TA(?![a-z])/iu.test(text)) return undefined;
  if ((text.match(/\d+/g) ?? []).some((n) => !said.includes(n))) return undefined;
  const bare = (s: string) => s.replace(/[\s\p{P}]/gu, "").toLowerCase();
  if ([...text.matchAll(/[「“"『]([^」”"』]{2,})[」”"』]/gu)].some((m) => !bare(proof.flatMap((l) => (l.voice ? [] : [l.text])).join("\n")).includes(bare(m[1]!)))) return undefined;
  return text;
}
const quoteOf = (proof: readonly Shown[]): Quoted[] => proof.filter((l) => !l.voice).flatMap((l) => { const t = l.text.replace(/\s+/g, " ").trim(), s = [...t].length > LONG ? [...t].slice(0, LONG - 1).join("") + "…" : t; return s === "" || delicate(t) || secretive(t) ? [] : [{ mine: l.mine, text: s }]; }).slice(0, QUOTES);

/** What the answer has about one person. lines: as they were shown, the first is 1. Returns how many were noted or renewed. */
export function takeMoments(desk: Store, p: { key: string; name: string }, moments: unknown, gist: unknown, lines: readonly Shown[], chat: { name: string; group?: true }, now = Date.now()): number {
  if (!wanted(desk, p.key)) return 0;
  const mine = impressions(desk.db).filter((i) => i.key === p.key), gone = new Set(desk.get<string[] | null>("impress-gone:" + p.key) ?? []);
  let n = 0;
  for (const x of (Array.isArray(moments) ? moments : []).slice(0, 8) as { text?: unknown; proof?: unknown; sure?: unknown; weight?: unknown; same?: unknown }[]) {
    const proof = [...new Set(Array.isArray(x?.proof) ? x.proof : [])].flatMap((i) => { const l = typeof i === "number" ? lines[i - 1] : undefined; return l && !l.agent ? [l] : []; }).sort((a, b) => a.at - b.at).slice(0, 6), text = fit(x?.text, proof, LONG);
    // In a group it has to come from them, not from what others say about them.
    if (proof.length === 0 || text === undefined || (chat.group ? !proof.some((l) => l.by === p.key) : false)) continue;
    const from = proof.map((l) => hash(l.id));
    if (from.some((h) => gone.has(h))) continue;
    const named = mine.find((i) => i.id === x.same), old = named ?? mine.find((i) => plain(i.text) === plain(text) || (i.from !== undefined && from.every((h) => i.from!.includes(h))));
    if (old?.by === "said") continue;
    const at = Math.max(...proof.map((l) => l.at)), sure = x.sure !== false, weight = x.weight === 3 || x.weight === 1 ? x.weight : 2;
    if (old && from.every((h) => old.from?.includes(h)) && old.text === text) continue;
    const next: Impression = { id: old?.id ?? randomUUID().slice(0, 8), key: p.key, name: p.name, text, at: Math.max(at, old?.at ?? 0), by: "read", sure: sure || old?.sure === true, weight: Math.max(weight, old?.weight ?? 0), where: chat.name, ...(chat.group ? { group: true as const } : {}), quote: quoteOf(proof), from: [...new Set([...(old?.from ?? []), ...from])].slice(-20), ...(old && old.text !== text ? { was: [...(old.was ?? []), old.text].slice(-5) } : old?.was ? { was: old.was } : {}), ...(old?.first ? { first: old.first } : {}) };
    put(desk, next);
    if (old) mine[mine.indexOf(old)] = next; else mine.push(next);
    n++;
  }
  for (const i of mine.filter((x) => x.by === "read" && !x.first).sort(order).slice(MOST)) desk.db.run("delete from local where k=?", ["impress:" + i.id]);
  const old = desk.get<Gist | null>("gist:" + p.key), who = gist === undefined || gist === null || old?.by === "said" ? undefined : fit(gist, lines, GIST);
  if (who !== undefined) desk.set("gist:" + p.key, { key: p.key, name: p.name, text: who, at: now, by: "read", ...(old?.met ? { met: old.met } : {}) } satisfies Gist);
  return n;
}

const refuse = (text: string): void => { if (secretive(text) || /\d{12,}/.test(text.replace(/[\s-]/g, ""))) throw Error("Passwords and numbers of papers or cards are not noted"); };
/** The user's own words. The AI does not change them. */
export function addImpression(desk: Store, k: string, name: string, value: string, now = Date.now()): string {
  const text = clean(value);
  if (text === "") throw Error("Nothing to note");
  if ([...text].length > 200) throw Error("At most 200 characters");
  refuse(text);
  const id = randomUUID().slice(0, 8);
  put(desk, { id, key: k, name, text, at: now, by: "said", sure: true, weight: 3 });
  return id;
}
/** Changed, it is the user's. Without text it goes, and does not come again out of the same messages: those are remembered, not what it said. */
export function setImpression(desk: Store, id: string, value: string, now = Date.now()): void {
  const old = desk.get<Impression | null>("impress:" + id), text = clean(value);
  if (!old) throw Error("No such impression");
  if (text === "") {
    if (old.from?.length) desk.set("impress-gone:" + old.key, [...(desk.get<string[] | null>("impress-gone:" + old.key) ?? []), ...old.from].slice(-GONE));
    desk.db.run("delete from local where k=?", ["impress:" + id]);
    return;
  }
  if ([...text].length > 200) throw Error("At most 200 characters");
  refuse(text);
  put(desk, { ...old, text, by: "said", sure: true, ...(text === old.text ? {} : { at: old.at || now, was: undefined }) });
}
export function putFirst(desk: Store, id: string, now = Date.now()): void {
  const old = desk.get<Impression | null>("impress:" + id);
  if (!old) throw Error("No such impression");
  put(desk, { ...old, first: now });
}
/** The sentences on who it is, in the user's words; without any, there are none until the user wants some again. */
export function setGist(desk: Store, k: string, name: string, value: string, now = Date.now()): void {
  const text = clean(value);
  if ([...text].length > 200) throw Error("At most 200 characters");
  refuse(text);
  desk.set("gist:" + k, { key: k, name, text, at: now, by: "said" } satisfies Gist);
}

/** Out of the note there was before: how to talk to them goes where that is kept, so that drafts still follow it. The rest is an impression. */
const MANNERS = /说话|說話|讲话|講話|语气|語氣|口气|口吻|称呼|稱呼|叫(?:他|她|我)|客气|客氣|礼貌|禮貌|(?:别|不要|少|不能|多).{0,6}(?:说|讲|聊|提|发|催|开玩笑|语音|打电话|表情)|(?:回|写|发).{0,4}(?:短|简短|长|正式|随意|快)|正式|敬語|丁寧|話し方|口調|\b(?:tone|formal|polite|write to|speak|talk to|call (?:him|her|them)|emoji|voice messages?|trato|tutear|formalmente|habl[ae]r?le)\b/iu;
export function mergeNotes(desk: Store, now = Date.now()): void {
  const notes = apart(desk.db), old = notes.filter((n) => n.what === "about"), mets = notes.filter((n) => n.what === "met");
  if (old.length + mets.length === 0) return;
  desk.db.transaction(() => {
    for (const n of mets) {
      const g = desk.get<Gist | null>("gist:" + n.key);
      if (n.by !== "read" && g?.by !== "said") desk.set("gist:" + n.key, { key: n.key, name: n.name, text: g?.text ?? "", at: n.at, by: "read", met: n.text } satisfies Gist);
      else if (n.by === "read" && !g) desk.set("gist:" + n.key, { key: n.key, name: n.name, text: n.text, at: n.at, by: "read" } satisfies Gist);
      desk.db.run("delete from local where k=?", ["apart:" + n.key + "|met"]);
    }
    for (const n of old) {
      if (n.by !== "read" && MANNERS.test(n.text)) {
        const tone = notes.find((x) => x.key === n.key && x.what === "tone" && x.by !== "read");
        setApart(desk, n.key, n.name, "tone", tone ? (toned[tone.text] ?? tone.text) + "；" + n.text : n.text, now);
      } else if (n.by === "read") {
        // Who is close to whom, out of a group: it is found again each time, and stays one.
        const mark = hash("note|" + n.key);
        if (!desk.get<string[] | null>("impress-gone:" + n.key)?.includes(mark)) put(desk, { id: "n" + mark, key: n.key, name: n.name, text: n.text, at: n.at, by: "read", sure: false, weight: 1, from: [mark] });
      } else put(desk, { id: randomUUID().slice(0, 8), key: n.key, name: n.name, text: n.text, at: n.at, by: "said", sure: true, weight: 3 });
      desk.db.run("delete from local where k=?", ["apart:" + n.key + "|about"]);
    }
  })();
}
/** The words that stand for a tone are for choosing one; beside a sentence they have to be read. */
const toned: Record<string, string> = { brief: "先说结论，简短稳重", direct: "直接，不客套", polite: "礼貌，把话说完整", casual: "随口说，不客气" };

export interface ImpressionShown { id: string; text: string; at: string; by: "said" | "read"; sure: boolean; app: AppName; where?: string; group?: true; quote?: Quoted[]; first?: true }
/** For the page, by the accounts of one person. */
export function impressionsOf(db: Database): (keys: readonly string[]) => { gist?: { key: string; text: string; by: "said" | "read" }; moments: ImpressionShown[] } {
  const all = Map.groupBy(impressions(db), (i) => i.key), sums = new Map(gists(db).map((g) => [g.key, g]));
  return (keys) => {
    const g = keys.flatMap((k) => sums.get(k) ?? []).sort((a, b) => Number(b.by === "said") - Number(a.by === "said") || b.at - a.at)[0];
    return { ...(g && whole(g) !== "" ? { gist: { key: g.key, text: whole(g), by: g.by } } : {}), moments: keys.flatMap((k) => all.get(k) ?? []).sort(order).map((i) => ({ id: i.id, text: i.text, at: new Date(i.at).toISOString(), by: i.by, sure: i.sure, app: appOf(i.key), ...(i.where ? { where: i.where } : {}), ...(i.group ? { group: true as const } : {}), ...(i.quote?.length ? { quote: i.quote } : {}), ...(i.first ? { first: true as const } : {}) })) };
  };
}
export const hasImpressions = (db: Database): Set<string> => new Set(impressions(db).map((i) => i.key));

const STOP = /那个人|那个|那位|这个人|的人|是谁|谁|哪个|上次|来着|有个|一个|我的|的|是|了|吗|呢|去|在|和|the one|\b(?:who|is|the|one|that|was|a|an|to|in|of|with|and|he|she|they|quien|quién|el|la|que|de|en|un|una)\b|誰|人|の|は|が|に|を|と/giu;
/** The words of a sentence to look for: pairs of characters where words have no space between them. */
export function traces(sentence: string): string[] {
  const out = new Set<string>();
  for (const part of sentence.toLowerCase().replace(STOP, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(part)) { if (part.length > 1) out.add(part); continue; }
    const c = [...part];
    if (c.length === 1) out.add(part);
    for (let i = 0; i + 1 < c.length; i++) out.add(c[i]! + c[i + 1]!);
  }
  return [...out];
}
/** Whom a description fits, the best first, with the line that shows it. */
export function whoIs(desk: Store, sentence: string): { key: string; name: string; line: string; score: number }[] {
  const words = traces(sentence), best = new Map<string, { key: string; name: string; line: string; score: number }>();
  if (words.length === 0) return [];
  const look = (k: string, name: string, line: string, more: string) => {
    const hit = (t: string) => words.filter((w) => t.toLowerCase().includes(w)).length, score = Math.max(hit(line), hit(line + " " + more) - 0.5) / words.length;
    if (score > 0 && score > (best.get(k)?.score ?? 0) && wanted(desk, k)) best.set(k, { key: k, name, line, score });
  };
  for (const i of impressions(desk.db)) look(i.key, i.name, i.text, [...(i.was ?? []), ...(i.quote ?? []).map((q) => q.text)].join(" "));
  for (const g of gists(desk.db)) if (whole(g) !== "") look(g.key, g.name, whole(g), "");
  const list = [...best.values()].sort((a, b) => b.score - a.score), top = list[0]?.score ?? 0;
  // One pair of characters out of many is chance.
  return top < (words.length > 2 ? 0.34 : 0.5) ? [] : list.filter((x) => x.score >= top * 0.6);
}
