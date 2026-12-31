// Who somebody is: title, team, whom they report to, where they work and whether that is where the user works. One
// entry per value, with where it is from. What the user said counts most, then Lark's contacts, then what was read in chats:
// used once two readings agree and nothing newer speaks against it. Kept on this Mac. It gives nobody any trust.
import { randomUUID } from "node:crypto";
import type { Database } from "bun:sqlite";
import type { Locale } from "../../i18n.ts";
import { redact } from "../../report.ts";
import { areasIn, clean, key } from "./duty.ts";
import { fits, meant, nickname, PLAIN, says } from "./names.ts";

export const ME = "me";
export const WHATS = ["title", "team", "boss", "city", "office", "near", "tone", "call", "mention", "care"] as const;
/** How the user writes to somebody. One of these, or words of their own. */
export const TONES = ["brief", "direct", "polite", "casual"] as const;
/** What the user wants to see before it goes to somebody. ask: requests. show: everything. */
export const CARES = ["ask", "show"] as const;
/** aka: what others call them. Only to recognise people by, so it is on no card. */
export type What = (typeof WHATS)[number] | "aka";
const NICKS: readonly What[] = ["call", "mention", "aka"];
export type Trait = {
  id: string;
  /** open_id, or "me" for the user. */
  who: string;
  name: string;
  /** near: "yes" when they work in the user's office, "no" when not. tone: one of TONES or free. care: one of CARES.
   * call: what the user calls them to their face. mention: when speaking of them to others. "-": no nickname. */
  what: What;
  text: string;
  /** boss: the open_id behind the name. */
  to?: string;
  /** said: by the user. book: Lark's contacts. mac: the time zone here. read: in a chat. */
  by: "said" | "book" | "mac" | "read";
  /** old: replaced. no: the user took it away, so no reading brings it back. */
  state: "on" | "old" | "no";
  first: number;
  last: number;
  /** A name that is only used in this group. */
  chat?: string;
  /** How many readings found it, and the days of the newest messages they rest on. */
  seen: number;
  days?: string[];
};
export const LONG: Record<What, number> = { title: 24, team: 40, boss: 40, city: 20, office: 20, near: 3, tone: 40, call: 12, mention: 12, aka: 12, care: 4 };
const DAY = 86_400_000, STALE_MS = 180 * DAY, TWICE = 2, FIRM = 3;
type Store = { db: Database; set(key: string, value: unknown): void; get<T>(key: string): T | undefined };

export const traitsIn = (db: Database): Trait[] => (db.query("select v from local where k glob 'trait:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Trait);
const keep = (desk: Store, t: Trait) => desk.set("trait:" + t.id, t);

// The cities that are recognised without a model, and the names each one has.
export const CITIES: string[][] = [["东京", "Tokyo", "東京"], ["大阪", "Osaka"], ["名古屋", "Nagoya"], ["福冈", "Fukuoka", "福岡"], ["北京", "Beijing"], ["上海", "Shanghai"], ["广州", "Guangzhou", "広州"], ["深圳", "Shenzhen", "深セン"], ["杭州", "Hangzhou"], ["南京", "Nanjing"], ["苏州", "Suzhou"], ["成都", "Chengdu"], ["重庆", "Chongqing"], ["武汉", "Wuhan"], ["西安", "Xi'an"], ["厦门", "Xiamen"], ["长沙", "Changsha"], ["珠海", "Zhuhai"], ["合肥", "Hefei"], ["郑州", "Zhengzhou"], ["天津", "Tianjin"], ["青岛", "Qingdao"], ["大连", "Dalian"], ["香港", "Hong Kong"], ["台北", "Taipei"], ["新加坡", "Singapore", "シンガポール"], ["首尔", "Seoul", "ソウル"], ["曼谷", "Bangkok"], ["伦敦", "London"], ["巴黎", "Paris"], ["柏林", "Berlin"], ["马德里", "Madrid"], ["纽约", "New York"], ["旧金山", "San Francisco"]];
const cityKey = (s: string) => { const k = key(s).replace(/(?:市|city)$/u, ""); return key(CITIES.find((c) => c.some((n) => key(n) === k))?.[0] ?? k); };
/** Only where nearly everybody in a time zone works in one city. All of China has one, so there it says nothing. */
const ZONES: Record<string, string> = { "Asia/Tokyo": "Tokyo", "Asia/Hong_Kong": "Hong Kong", "Asia/Singapore": "Singapore", "Asia/Seoul": "Seoul", "Asia/Taipei": "Taipei" };

const sameValue = (a: Pick<Trait, "what" | "text" | "to">, b: Pick<Trait, "what" | "text" | "to">) =>
  a.what === b.what && (a.what === "city" ? cityKey(a.text) === cityKey(b.text) : a.what === "boss" && a.to && b.to ? a.to === b.to : key(a.text) === key(b.text));

export type Known = { text: string; to?: string; by: Trait["by"]; /** Said by the user or in Lark's contacts, not guessed. */ sure: boolean; /** Sure enough to stop a message over. */ firm: boolean; id?: string };
export type Card = { who: string; name: string } & Partial<Record<What, Known>>;
const known = (t: Trait): Known => ({ text: t.text, ...(t.to ? { to: t.to } : {}), by: t.by, sure: t.by === "said" || t.by === "book", firm: t.by !== "read" || t.seen >= FIRM, id: t.id });
/** What holds for one part, if anything does. */
function holds(all: readonly Trait[], who: string, what: What, now: number): Known | undefined {
  const on = all.filter((t) => t.who === who && t.what === what && t.state === "on" && t.chat === undefined).sort((a, b) => b.last - a.last), by = (x: Trait["by"]) => on.find((t) => t.by === x);
  const best = by("said") ?? by("book"), newest = on.find((t) => t.by === "read" && now - t.last < STALE_MS);
  if (best) return known(best);
  if (newest !== undefined && newest.seen >= TWICE) return known(newest);
  const mac = by("mac");
  return mac && known(mac); // read only once: not used, and enough to doubt an older reading
}
export function cardOf(all: readonly Trait[], who: string, now = Date.now()): Card {
  const mine = all.filter((t) => t.who === who), card: Card = { who, name: mine.sort((a, b) => b.last - a.last)[0]?.name ?? "" };
  for (const w of WHATS) { const k = holds(all, who, w, now); if (k) card[w] = k; }
  if (who === ME) { delete card.near; delete card.tone; delete card.care; delete card.call; delete card.mention; }
  else if (card.near === undefined) {
    const mac = (w: What) => holds(all, ME, w, now), city = mac("city"), office = mac("office");
    const from = (a: Known, b: Known, text: "yes" | "no"): Known => ({ text, by: "read", sure: a.sure && b.sure, firm: a.firm && b.firm });
    if (card.city && city && cityKey(card.city.text) !== cityKey(city.text)) card.near = from(card.city, city, "no");
    else if (card.city && city && card.office && office) card.near = from(card.office, office, key(card.office.text) === key(office.text) ? "yes" : "no");
  }
  return card;
}
export const isEmpty = (c: Card): boolean => WHATS.every((w) => c[w] === undefined);
/** Everybody something is noted about. */
export const everybody = (all: readonly Trait[]): string[] => [...new Set(all.filter((t) => t.state === "on").map((t) => t.who))];
export const LEADS = /leader|\blead\b|负责人|主管|组长|总监|老板|\bhead\b|\bC[ETO]O\b|director|(?<!产品|项目|客户|运营|product |project |account )(?:经理|manager)|リーダー|部長|課長|jef[ea]|responsable/iu;

/** Would "who" end up above themselves? */
export function loops(all: readonly Trait[], who: string, boss: string, now = Date.now()): boolean {
  const seen = new Set([who]);
  for (let at: string | undefined = boss; at !== undefined; at = holds(all, at, "boss", now)?.to) { if (seen.has(at)) return true; seen.add(at); }
  return false;
}
const ADDRESS = /[路街巷弄道]\s*\d|\d+\s*[号弄室]|\d+\s*(?:street|st\.|road|rd\.|avenue|ave)|小区|公寓|住址|家里|丁目|番地|マンション|アパート|自宅|住所|(?<!\p{L})(?:calle|avenida|domicilio)(?!\p{L})/iu;
const usual = (what: What, v: string) => ((what === "call" || what === "mention") && v === PLAIN) || key(v) !== "" && v.length <= LONG[what] && !/^(?:null|none|unknown|n\/a|未知|不详)$/i.test(v) && redact(v).text === v && !((what === "city" || what === "office") && ADDRESS.test(v)) && (what !== "near" || v === "yes" || v === "no") && (what !== "care" || (CARES as readonly string[]).includes(v));

/** The user's word. An empty text takes the part away, and no reading brings the same back. */
export function setTrait(desk: Store, who: string, name: string, what: What, value: string, now = Date.now(), to?: string): Trait | undefined {
  const text = clean(value), all = traitsIn(desk.db), here = all.filter((t) => t.who === who && t.what === what);
  if (text !== "" && !usual(what, text)) throw Error(what === "city" || what === "office" ? "Only a city, and an office or floor. No addresses" : "At most " + LONG[what] + " characters for the " + what);
  if ((what === "call" || what === "mention") && who === ME) throw Error("What the user is called is not noted");
  if ((what === "tone" || what === "care") && who === ME) throw Error("Tone and care are for other people");
  if (what === "near" && who === ME) throw Error("The user's own office is --city and --office");
  if (what === "boss" && text !== "") {
    if (to === undefined || to === who) throw Error("Nobody reports to themselves");
    if (loops(all.filter((t) => t.who !== who || t.what !== "boss"), who, to, now)) throw Error("They already report to each other the other way round");
  }
  let made: Trait | undefined;
  desk.db.transaction(() => {
    const said = { what, text, ...(to ? { to } : {}) }, same = here.find((t) => sameValue(t, said) && t.by !== "book" && t.by !== "mac");
    for (const t of here) if (t !== same && t.state === "on" && t.by !== "book" && t.by !== "mac") keep(desk, { ...t, state: text === "" && t.by === "read" ? "no" : "old" });
    if (text === "") return;
    made = { ...(same ?? { id: randomUUID().slice(0, 8), first: now, seen: 1 }), who, name, ...said, by: "said", state: "on", last: now };
    keep(desk, made);
  })();
  return made;
}
/** The user does not want to call somebody that, neither to them nor to others. */
export function denyNick(desk: Store, who: string, name: string, nick: string, now = Date.now()): void {
  for (const what of ["call", "mention"] as const) {
    const same = traitsIn(desk.db).find((t) => t.who === who && sameValue(t, { what, text: nick }));
    keep(desk, { ...(same ?? { id: randomUUID().slice(0, 8), first: now, seen: 1, by: "said" as const }), who, name, what, text: nick, state: "no", last: now });
  }
}
/** Nicknames that could mean several people: the user is asked. */
export interface NickAsk { text: string; who: string[]; at: number; /** Nobody of these. */ no?: true }
export const nickAsks = (desk: Pick<Store, "get">): NickAsk[] => desk.get<NickAsk[] | null>("nickasks") ?? [];
export function askNick(desk: Store, text: string, who: string[], now: number): void {
  const all = nickAsks(desk);
  if (!all.some((a) => key(a.text) === key(text))) desk.set("nickasks", [...all, { text, who: who.slice(0, 4), at: now }].slice(-50));
}
export function nickAnswered(desk: Store, text: string, nobody: boolean): void {
  desk.set("nickasks", nickAsks(desk).flatMap((a) => (key(a.text) !== key(text) ? [a] : nobody ? [{ ...a, no: true as const }] : [])));
}
/** The user says that somebody does not report there: neither a reading nor a rule brings it back. */
export function denyBoss(desk: Store, who: string, name: string, to: string, called: string, now = Date.now()): void {
  const said = { what: "boss" as const, text: called, to }, same = traitsIn(desk.db).find((t) => t.who === who && t.what === "boss" && t.by !== "book" && sameValue(t, said));
  keep(desk, { ...(same ?? { id: randomUUID().slice(0, 8), first: now, seen: 1, by: "said" as const }), who, name, ...said, state: "no", last: now });
}
/** From Lark's contacts or this Mac: replaces what was from there. */
export function fetched(desk: Store, who: string, name: string, what: What, value: string, by: "book" | "mac", now: number): void {
  const text = clean(value), here = traitsIn(desk.db).filter((t) => t.who === who && t.what === what && t.by === by && t.state === "on"), same = here.find((t) => sameValue(t, { what, text }));
  for (const t of here) if (t !== same) keep(desk, { ...t, state: "old" });
  if (usual(what, text)) keep(desk, { ...(same ?? { id: randomUUID().slice(0, 8), first: now, seen: 1, who, what, by, state: "on" as const }), name, text, last: now });
}

/** Being away for some days says nothing about where somebody works. */
const AWAY = /出差|居家|在家|远程|休假|请假|旅游|旅行|回老家|机场|高铁|这几天|这两天|business trip|working from home|\bwfh\b|remote(?:ly)? today|vacation|holiday|travel|出張|在宅|旅行|休暇|de viaje|vacaciones|desde casa/iu;
type Line = { at: number; text?: string; mine?: boolean; typed?: boolean };
/** Takes in what one reading says about people. Only what its lines show. */
export function applyAbout(desk: Store, people: Record<string, { who: string; name: string; /** Not in this chat. */ elsewhere?: true }>, entries: Record<string, unknown>[], proofOf: (x: unknown) => Line[], past: boolean, names: ReadonlyMap<string, string>): void {
  const done = new Set<string>();
  for (const x of entries.slice(0, 20)) {
    const what = x.what as What, person = typeof x.who === "string" && Object.hasOwn(people, x.who) ? people[x.who]! : undefined;
    // A trip says nothing about where somebody works, and nothing against the other lines.
    const nick = NICKS.includes(what) && typeof x.value === "string" ? nickname(x.value) : undefined;
    const lines = proofOf(x.proof).filter((l) => !NICKS.includes(what) || (nick !== undefined && says(l.text ?? "", nick) && (what === "aka" ? !l.mine : l.mine === true && l.typed === true))).filter((l) => !(what === "city" || what === "office" || what === "near") || !AWAY.test(l.text ?? ""));
    if (!person || lines.length === 0 || !(WHATS.includes(what as (typeof WHATS)[number]) || what === "aka") || (person.elsewhere === true && what !== "mention" && what !== "aka") || typeof x.value !== "string" || done.has(person.who + what)) continue;
    let text = clean(x.value), to: string | undefined;
    if (what === "care") continue; // the user's word only
    if (NICKS.includes(what)) {
      if (nick === undefined || person.who === ME || key(nick) === key(person.name)) continue;
      text = nick;
      // Another one of that name: better to ask than to call the wrong one by it. Said to somebody, only those in the chat can be meant.
      const said = traitsIn(desk.db).some((t) => t.who === person.who && t.by === "said" && t.state === "on" && NICKS.includes(t.what) && key(t.text) === key(nick));
      const others = new Map([...(what === "call" ? [] : names), ...Object.values(people).filter((p) => what !== "call" || !p.elsewhere).map((p) => [p.who, p.name] as const)]);
      const rivals = [...others].filter(([who, name]) => who !== ME && who !== person.who && (fits(nick, name) || meant(traitsIn(desk.db), nick).includes(who))).map(([who]) => who);
      if (!said && rivals.length > 0) { if (what === "mention") askNick(desk, nick, [person.who, ...rivals], Date.now()); continue; }
    }
    // How the user writes to them: seen in lines the user typed, and not in one or two.
    if (what === "tone" && (person.who === ME || !(TONES as readonly string[]).includes(text) || lines.filter((l) => l.mine && l.typed).length < 3)) continue;
    if (what === "near") { text = text === "same" ? "yes" : text === "other" ? "no" : text; if (person.who === ME) continue; }
    if (what === "boss") {
      const boss = Object.hasOwn(people, text) ? people[text]! : [...names].filter(([, n]) => key(n) === key(text)).map(([who, name]) => ({ who, name }))[0];
      if (!boss || boss.who === person.who) continue;
      [text, to] = [boss.name, boss.who];
    }
    if (!usual(what, text)) continue;
    if ((what === "city" || what === "office") && !lines.some((l) => key(l.text).includes(key(text)))) continue;
    const all = traitsIn(desk.db), value = { what, text, ...(to ? { to } : {}) }, here = all.filter((t) => t.who === person.who && t.what === what), last = Math.max(...lines.map((l) => l.at));
    if (here.some((t) => t.state === "no" && sameValue(t, value)) || (to !== undefined && loops(all.filter((t) => t.who !== person.who || t.what !== "boss"), person.who, to))) continue;
    done.add(person.who + what);
    const same = here.find((t) => t.by === "read" && sameValue(t, value)), day = new Date(last).toISOString().slice(0, 10), days = same ? same.days ?? [new Date(same.last).toISOString().slice(0, 10)] : [];
    // What was so back then says nothing against what newer messages show, and the same messages count once.
    if (past && (same?.state === "old" || here.some((t) => t !== same && t.by === "read" && t.state === "on" && t.last > last))) continue;
    // Lines of several days in one reading are worth two readings, never more.
    const worth = same?.state !== "on" && new Set(lines.map((l) => new Date(l.at).toISOString().slice(0, 10))).size >= TWICE ? TWICE : 1;
    const next: Trait = { ...(same ?? { id: randomUUID().slice(0, 8), who: person.who, ...value, by: "read" as const, first: Date.now(), last: 0, seen: 0 }), name: person.name, state: "on", last: Math.max(same?.last ?? 0, last), seen: (same?.state === "on" ? same.seen : 0) + (same?.state === "on" && days.includes(day) ? 0 : worth), days: [...new Set([...days, day])].sort().slice(-20) };
    keep(desk, next);
    // Twice and newer: the earlier guess is history.
    if (next.seen >= TWICE) for (const t of here) if (t !== same && t.by === "read" && t.state === "on" && t.last <= next.last) keep(desk, { ...t, state: "old" });
  }
}

/** What a whole sentence of the user's says about a person, as far as it is plain. */
export function partsIn(sentence: string): { what: What; text: string }[] {
  const out: { what: What; text: string }[] = [], add = (what: What, text: string) => { if (!out.some((x) => x.what === what) && usual(what, text)) out.push({ what, text }); };
  // "Not in one office with Mia" says nothing about the user.
  const other = /(?:和|跟|与)\s*(?!我|你|用户)[^，,。；;]{1,20}?(?:不在|在|同)/u.test(sentence);
  if (other) { /* whose office it is, is left open */ }
  else if (/不(?:和|跟|与)?我?(?:们)?在(?:同)?一(?:个|间|处|起)?(?:办公室|地方|城市)?|not in (?:the same|my|our) office/iu.test(sentence)) add("near", "no");
  else if (/坐(?:在)?我(?:的)?(?:对面|旁边|隔壁|边上|后面|前面)|(?:同|在)一(?:个|间)办公室|same office|next to me/iu.test(sentence)) add("near", "yes");
  for (const raw of sentence.split(/[，,。；;、\n]/u)) {
    const part = clean(raw).replace(/^(?:他|她|ta|人)?(?:现在|目前)?是(?:我们|公司)?的?/iu, "").trim();
    if (AWAY.test(part)) continue;
    const where = CITIES.flat().find((n) => new RegExp("(?:在|常驻|坐标|base[d]?(?: in)?|\\bin)\\s*" + n.replace(/'/g, "['’]?"), "iu").test(part));
    if (where !== undefined) { add("city", where); continue; }
    if (part.length <= LONG.title && !/负责(?!人)/u.test(part) && (LEADS.test(part) || (areasIn(part).length > 0 && /(?:工程师|开发|架构师|经理|设计师|engineer|developer|designer|manager)$/iu.test(part)))) add("title", part);
  }
  return out;
}

/** The time zone of this Mac as the user's city. After a change it waits: that may be a trip. */
export function ownCity(desk: Store, lang: Locale, now: number, zone = Intl.DateTimeFormat().resolvedOptions().timeZone): void {
  const seen = desk.get<{ zone: string; since: number } | null>("zone");
  if (seen?.zone !== zone) desk.set("zone", { zone, since: now });
  if (seen && (seen.zone !== zone || now - seen.since < 14 * DAY) && traitsIn(desk.db).some((t) => t.who === ME && t.by === "mac" && t.state === "on")) return;
  const names = CITIES.find((c) => c.includes(ZONES[zone] ?? ""));
  fetched(desk, ME, "me", "city", names === undefined ? "" : lang === "zh" ? names[0]! : lang === "ja" ? names[2] ?? names[0]! : names[1]!, "mac", now);
}

const say = {
  zh: { maybe: (s: string) => "多半" + s, is: (s: string) => "是" + s, title: (s: string) => s, team: (s: string) => "团队：" + s, boss: (s: string) => "汇报给" + s, city: (s: string) => "在" + s, office: (s: string) => "办公室：" + s, call: (s: string) => "用户当面叫「" + s + "」", mention: (s: string) => "用户跟别人提起时叫「" + s + "」，绝不对本人这么叫", plain: "不用昵称，叫名字", yes: "和用户同一间办公室", no: "和用户不在一处", sep: "，", colon: "：",
    unknown: "不知道和用户是不是在一处：别提打电话、当面说、过来找这类见面方式。", me: "用户本人" },
  en: { maybe: (s: string) => "probably " + s, is: (s: string) => s, title: (s: string) => s, team: (s: string) => "team " + s, boss: (s: string) => "reports to " + s, city: (s: string) => "in " + s, office: (s: string) => "office " + s, call: (s: string) => "the user calls them \"" + s + "\" to their face", mention: (s: string) => "the user calls them \"" + s + "\" when speaking to others, never write that to them", plain: "no nickname, use the name", yes: "in the same office as the user", no: "not where the user works", sep: ", ", colon: ": ",
    unknown: "Not known whether they work where the user does: suggest no call, no visit and no meeting in person.", me: "the user" },
  ja: { maybe: (s: string) => "たぶん" + s, is: (s: string) => s, title: (s: string) => s, team: (s: string) => "チーム " + s, boss: (s: string) => "上司は " + s, city: (s: string) => s + " 勤務", office: (s: string) => "オフィス " + s, call: (s: string) => "ユーザーは本人を「" + s + "」と呼ぶ", mention: (s: string) => "ユーザーは他の人に話すとき「" + s + "」と呼ぶ。本人には絶対に使わない", plain: "あだ名は使わず名前で呼ぶ", yes: "ユーザーと同じオフィス", no: "ユーザーとは別の場所", sep: "、", colon: "：",
    unknown: "ユーザーと同じ場所で働いているか不明です。電話、訪問、対面を提案しないでください。", me: "ユーザー本人" },
  es: { maybe: (s: string) => "probablemente " + s, is: (s: string) => s, title: (s: string) => s, team: (s: string) => "equipo " + s, boss: (s: string) => "depende de " + s, city: (s: string) => "en " + s, office: (s: string) => "oficina " + s, call: (s: string) => "el usuario le llama «" + s + "» a la cara", mention: (s: string) => "el usuario le llama «" + s + "» al hablar con otros, nunca se lo escribas", plain: "sin apodo, usa el nombre", yes: "en la misma oficina que el usuario", no: "no trabaja donde el usuario", sep: ", ", colon: ": ",
    unknown: "No se sabe si trabaja donde el usuario: no propongas llamadas, visitas ni verse en persona.", me: "el usuario" },
} satisfies Record<Locale, object>;
const tones: Record<Locale, { to: (s: string) => string } & Record<(typeof TONES)[number], string>> = {
  zh: { to: (s) => "用户跟对方说话" + s, brief: "先说结论，简短稳重", direct: "直接，不客套", polite: "礼貌，把话说完整", casual: "随口说，不客气" },
  en: { to: (s) => "the user writes to them: " + s, brief: "the conclusion first, short and measured", direct: "straight, without pleasantries", polite: "politely and in full", casual: "casually, as to a friend" },
  ja: { to: (s) => "ユーザーの話し方：" + s, brief: "結論から、短く落ち着いて", direct: "率直に、社交辞令なし", polite: "丁寧に、省略せず", casual: "気軽に" },
  es: { to: (s) => "el usuario le escribe " + s, brief: "primero la conclusión, breve y con mesura", direct: "directo, sin cortesías", polite: "con cortesía y completo", casual: "con confianza" },
};
export const manner = (tone: string, lang: Locale): string => tones[lang].to((TONES as readonly string[]).includes(tone) ? tones[lang][tone as (typeof TONES)[number]] : tone);
/** One line about somebody, for whoever writes to them. */
export function cardLine(c: Card, tags: readonly string[], lang: Locale): string {
  const T = say[lang], parts = [...tags];
  for (const w of ["title", "team", "city", "office", "near", "boss"] as const) {
    const k = c[w];
    if (k === undefined) continue;
    const s = w === "near" ? T[k.text === "yes" ? "yes" : "no"] : T[w](k.text);
    parts.push(k.sure ? s : T.maybe(w === "title" ? T.is(s) : s));
  }
  if (c.tone) parts.push(manner(c.tone.text, lang));
  for (const w of ["call", "mention"] as const) { const k = c[w]; if (k) { const s = k.text === PLAIN ? T.plain : T[w](k.text); if (!parts.includes(s)) parts.push(k.sure || k.text === PLAIN ? s : T.maybe(s)); } }
  return parts.length === 0 ? "" : (c.who === ME ? T.me : clean(c.name).slice(0, 30)) + T.colon + parts.join(T.sep);
}
export const unknownPlace = (lang: Locale): string => say[lang].unknown;

/** The organisation as far as it is known: by team, whoever leads first, everybody under whom they report to. */
export function orgText(cards: readonly Card[], lang: Locale): string {
  const W = { zh: ["没有团队", "放不进去的", "我"], en: ["No team", "Not placed", "me"], ja: ["チーム不明", "位置不明", "自分"], es: ["Sin equipo", "Sin ubicar", "yo"] }[lang];
  const by = new Map(cards.map((c) => [c.who, c])), under = new Map<string, Card[]>(), loose: Card[] = [], roots = new Map<string, Card[]>(), printed = new Set<string>();
  const bosses = new Set(cards.flatMap((c) => (c.boss?.to ? [c.boss.to] : [])));
  for (const c of cards) {
    const boss = c.boss?.to !== undefined ? by.get(c.boss.to) : undefined, team = c.team?.text ?? "";
    if (boss !== undefined) under.set(boss.who, [...(under.get(boss.who) ?? []), c]);
    else if (team !== "" || bosses.has(c.who)) roots.set(team, [...(roots.get(team) ?? []), c]);
    else loose.push(c);
  }
  const rank = (c: Card) => (LEADS.test(c.title?.text ?? "") ? 0 : bosses.has(c.who) ? 1 : 2), sorted = (l: Card[]) => [...l].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const name = (c: Card) => (c.who === ME ? W[2]! : c.name), part = (k: Known | undefined) => (k ? [k.text + (k.sure ? "" : "?")] : []);
  const out: string[] = [], line = (c: Card, depth: number, team: string) => {
    if (printed.has(c.who)) return;
    printed.add(c.who);
    out.push("  ".repeat(depth) + [name(c) + (c.boss && !c.boss.sure ? "?" : ""), ...part(c.title), ...(c.team && c.team.text !== team ? part(c.team) : []), ...part(c.city)].join(" · "));
    for (const x of sorted(under.get(c.who) ?? [])) line(x, depth + 1, c.team?.text ?? team);
  };
  for (const [team, list] of [...roots].sort(([a], [b]) => Number(a === "") - Number(b === "") || a.localeCompare(b))) { out.push(team || W[0]!); for (const c of sorted(list)) line(c, 1, team); }
  if (loose.length > 0) out.push(W[1] + ": " + loose.map((c) => [name(c), ...part(c.title), ...part(c.city)].join(" · ")).join(", "));
  return out.join("\n");
}
