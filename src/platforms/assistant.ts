// The assistant of the app: understands one sentence of the user and presses the same buttons that they could press themselves
// (AppSession of oncall-app.ts), with the same questions before it.
//
// An AI is asked only where the words are not plain, and only what they mean. It sees what the user typed and nothing that anybody
// else wrote, no names of chats either, and answers with entries of a fixed list. So "stop covering me" in a chat does nothing.
// Which chat a name means is found here. Without an AI the plain words, choosing, a yes and taking back work all the same.
// Questions are answered in assistant-answers.ts.
import { sorter, type Asker, type Refusal } from "../confined.ts";
import { CHAT_APPS, isChatApp, type ChatApp } from "../i18n.ts";
import { systemDeps } from "../sessions/index.ts";
import { Answers, on, sources, thing, type Question, type Sources } from "./assistant-answers.ts";
import { AppSession, PROTOCOL, type Deps } from "./lark/oncall-app.ts";
import { touchBar } from "./lark/oncall-bar.ts";
import type { Paused } from "./lark/oncall-controls.ts";
import type { Desk } from "./lark/oncall.ts";
import { readTabs } from "./lark/tabs.ts";
import { bare, like, placed, says } from "./named.ts";
import { switchOf } from "./oncall-any.ts";
import { ANSWER_MS, change, entries, pressable, type Act, type Day, type Entry, type Part, type Press, type Thing } from "./talk.ts";
import { undropWaiting } from "./waiting.ts";

/** What a sentence asks for. who: as the user wrote it. nth: of the list that shows, from 1. */
export type Want = { act: "list" | "undo" | "page" | "later" } | Question | { act: "pause" | "resume" } | { act: "hold" | "cover" | "skip"; who: string; nth: number };
export interface Understood { do: Want[]; /** Not all of it. */ unclear?: boolean; why?: Refusal }
/** Rows of a list, things in one sentence, the user's words before it, and how long a list can be spoken of. */
const SHOWN = 10, MOST = 5, BEFORE = 3, LATELY_MS = 10 * 60_000, PATIENCE_MS = 45_000, NAMES_MS = 60_000;

const trim = (s: string) => s.trim().replace(/^(?:式神|shikigami)[，,:： ]*/i, "").replace(/[\s。.！!]+$/u, "").trim();
const WAITING = /^(?:(?:现在|都)?(?:有)?(?:谁|哪些人|哪几个)(?:还|都)?在?等(?:着)?我(?:回(?:复|消息)?)?|等我回的|who(?:'s| is| are)? (?:waiting|waits)(?: for (?:me|my reply|an answer))?|(?:誰|だれ)が(?:私を|返信を)?(?:待って(?:いる|る|います|ます)|待ち)(?:か|の)?|返信待ち(?:は)?(?:誰|だれ)?|(?:quién|quien|quiénes) (?:me )?esperan?(?: (?:mi )?respuesta)?)[?？]?$/i;
const COVERED = /^(?:(?:你)?(?:现在|目前)?(?:在)?(?:都)?(?:接管|值守|盯着)(?:了|着)?(?:哪些(?:人|群|聊天)?|哪几个|谁)|who (?:are you covering|is covered|do you cover)|what(?:'s| is) covered|(?:今)?(?:誰|だれ)(?:を|に)(?:対応|代わりに返信)して(?:いる|る|います|ます)(?:か|の)?|対応中(?:は)?(?:誰|だれ)?|a quién (?:cubres|respondes)(?: por mí)?)[?？]?$/i;
const UNDO = /^(?:撤回|撤销|取消刚才的|undo(?: (?:it|that))?|take (?:it|that) back|取り消(?:す|して)|元に戻(?:す|して)|deshacer|deshazlo)$/i;
const YES = /^(?:好的?|是的?|对|可以|确认|同意|行|yes|yep|ok(?:ay)?|sure|confirm|はい|お願い(?:します)?|sí|si|vale|confirmar)$/i, NO = /^(?:不(?:用|要|是|行)?(?:了)?|别|算了|取消|no|nope|cancel|いいえ|やめ(?:て|る)|キャンセル|cancelar)$/i;
const NTH = [/^(?:第?[一1](?:个|位|条)?|(?:the )?first(?: one)?|(?:1|一)(?:番目?|つ目|人目)|(?:el |la )?(?:primer[oa]|1))$/i, /^(?:第?[二两2](?:个|位|条)?|(?:the )?second(?: one)?|(?:2|二)(?:番目?|つ目|人目)|(?:el |la )?(?:segund[oa]|2))$/i, /^(?:第?[三3](?:个|位|条)?|(?:the )?third(?: one)?|(?:3|三)(?:番目?|つ目|人目)|(?:el |la )?(?:tercer[oa]|3))$/i,
  /^(?:第?[四4](?:个|位|条)?|(?:the )?fourth(?: one)?|(?:4|四)(?:番目?|つ目|人目)|(?:el |la )?(?:cuart[oa]|4))$/i, /^(?:第?[五5](?:个|位|条)?|(?:the )?fifth(?: one)?|(?:5|五)(?:番目?|つ目|人目)|(?:el |la )?(?:quint[oa]|5))$/i];
const ALL = { pause: /^(?:全部停(?:下|掉|止)?|停止(?:值班|接管)|(?:stop|pause) everything|すべて(?:一時停止|停止|止めて)(?:して)?|para todo|detén todo|pausar todo)$/i, resume: /^(?:全部恢复|(?:一時停止を)?(?:すべて)?再開(?:して)?|reanudar todo)$/i };
/** One person or group and nothing else. What is left over, such as a second matter, makes it a sentence for the AI. */
const PLAIN: ["hold" | "cover", RegExp][] = [
  ["hold", /^(?:请|帮我|先)?(?:把)?(.+?)的(?:接管|接待|值班)(?:给我)?(?:先)?(?:停(?:了|掉|止|一下)?|关(?:了|掉)?|撤了)(?:吧)?$/],
  ["hold", /^(?:请|帮我|先)?(?:停(?:掉|止|了)?|关(?:掉|了)?)(?:接管|接待)\s*(.+?)$/],
  ["hold", /^(?:请|帮我|先)?(?:停(?:掉|止|了)?|关(?:掉|了)?)\s*(.+?)的(?:接管|接待|值班)$/],
  ["cover", /^(?:请|帮我)?(?:恢复|继续)(?:接管|接待)\s*(.+?)$/], ["cover", /^(?:请|帮我)?(?:恢复|继续)\s*(.+?)的(?:接管|接待|值班)$/], ["cover", /^(?:请|帮我|替我)?接管\s*(.+?)$/],
  ["hold", /^(?:please )?(?:stop|quit) (?:covering|answering|replying to) (.+?)$/i], ["cover", /^(?:please )?(?:cover|(?:resume|start|keep|go on) (?:covering|answering|replying to)) (.+?)$/i],
  ["hold", /^(.+?)(?:さん|くん|ちゃん|様)?(?:の|への)(?:対応|返信|代理)を?(?:止めて|とめて|停止(?:して)?|やめて)(?:ください)?$/], ["cover", /^(.+?)(?:さん|くん|ちゃん|様)?(?:の|への)(?:対応|返信|代理)を?(?:再開(?:して)?|始めて)(?:ください)?$/],
  ["hold", /^(?:por favor )?(?:deja|para) de (?:cubrir|responder|contestar) (?:a |al )?(.+?)$/i], ["cover", /^(?:por favor )?(?:cubre|vuelve a (?:cubrir|responder)|sigue (?:cubriendo|respondiendo)) (?:a |al )?(.+?)$/i],
];
/** Whether one is covered, and by whom: the name, and perhaps the app after it. */
const COVERS = [
  /^(.+?)(?:现在|目前|到底|已经|还)*(?:是不是|有没有|是否)(?:在|被)?(?:接管|值守)(?:了|着|中)?$/, /^(.+?)(?:现在|目前|到底|已经|还)*(?:在|被)?(?:接管|值守)(?:了|着|中)?(?:没有|没|吗|么|嘛)$/, /^(?:现在)?(?:有没有|是不是)?(?:在)?接管(?:了|着)?\s*(.+?)(?:没有|没|吗|么|嘛)$/,
  /^(.+?)(?:那边|那里|这边)?(?:现在)?(?:是)?谁(?:在|来)?(?:回|跟|跟进)(?:的|着|复)?$/,
  /^(?:is|are) (.+?) (?:being |still |currently |now )*covered(?: (?:right )?now)?(?: (?:on|in) (.+))?$/i, /^(?:are you|do you|is shikigami) cover(?:ing)? (.+)$/i, /^who(?:'s| is)? (?:answers?|answering|replies|replying)(?: to| in| for)? (.+)$/i,
  /^(.+?)(?:さん|くん|ちゃん|様)?(?:には|に|は|を)(?:今|いま)?対応(?:中|して(?:いる|る|い?ます))(?:か|の|んですか|ですか)?$/,
  /^(?:cubres|respondes|se cubre|estás cubriendo) (?:a |al )?(.+)$/i,
];
const WHO = [/^(.+?)(?:这个人)?是谁$/, /^who(?:'s| is) (.+)$/i, /^(.+?)(?:さん|くん|ちゃん|様)?(?:は|って)(?:誰|だれ|どなた)(?:ですか|なの|だっけ)?$/, /^quién es (.+)$/i];
const DID: [Day, RegExp][] = ([["today", "今天", "today", "今日", "hoy"], ["yesterday", "昨天", "yesterday", "昨日", "ayer"], ["week", "(?:这|本)(?:个?星期|周)", "this week", "今週", "esta semana"]] as const).map(([day, zh, en, ja, es]) =>
  [day, new RegExp("^(?:" + zh + "(?:你|都|帮我|替我|给我|一共)*(?:办|做|干)(?:了|过|成)*(?:些)?(?:什么|啥|哪些)(?:事情?)?(?:了)?|what did you (?:do|get done)(?: for me)? " + en + "|" + ja + "は?(?:何|なに)を?(?:した|しました|やった)(?:か|の)?|qué (?:hiciste|has hecho)(?: por mí)? " + es + ")$", "i")]);
/** Words that point at something said before: the AI finds out what. */
const POINTS = /^(?:现在?|目前|目?|都|全部|整个|这个?|那个?|这边|那边|这里|那里|它们?|[他她你]们?|(?:这|那)(?:个|位)?(?:人|群)|it|he|she|they|them|him|her|that|this|you|everything|彼|彼女|それ|これ|él|ella|eso|esto)$/i;
/** A name, and not the rest of a longer sentence. */
const aName = (s: string) => s.length <= 40 && !/[，,、。;；?？!！\n]|^(?:别|不|没|能|可以|为什么|怎么|是)|把|(?:然后|接管|接待|所有|全部|哪|谁|吗|第[一二三四五\d]|\b(?:and|then|everyone|everybody|all|but|until|except|todos|hasta|excepto)\b)|すべて|全員/i.test(s);

/** A time, a condition or an exception. Nothing here can be done later, for a while, or for all but one: done at once and for good, it
 * would be something else than what the user asked for. The AI is told so too; this holds where it misses it. */
const LATER = new RegExp([
  "直到|到(?:明|后天|今|下|周|星期|礼拜|月底|年|早|晚|中午|时候|为止|\\d|[一二三四五六七八九十]+[点号])|明天|明早|明晚|后天|今天|今早|今晚|早上|上午|中午|下午|晚上|周末|[下这]个?(?:周|月|星期|礼拜)|(?:周|星期|礼拜)[一二三四五六日天]|下班|上班|(?:\\d+|[一二两三四五六七八九十半几]+)\\s*个?(?:半)?(?:小时|钟头|分钟|天|周|星期|月|点|号)|一会儿?再|待会|稍后|过后",
  "如果|要是|假如|的话|除非|除了|除开|以外|之外|只(?:接管|停|留|保留|恢复)|[了完](?:之后|以后|后)?(?:就|再)|(?:之后|以后)再|等.{1,20}(?:再|就)|的时候",
  "まで|明日|あした|今日|今夜|今晩|今週|来週|週末|時間|分間|\\d+\\s*(?:時|分|日)|後で|あとで|以外|除いて|だけ|[たれ]ら|れば|なら|とき",
  "(?<!\\p{L})(?:until|till?|tomorrow|tonight|today|this (?:morning|afternoon|evening|week)|weekends?|(?:next|on|every) (?:week|month|mon|tues|wednes|thurs|fri|satur|sun)(?:day)?|for (?:an?|the|now|\\d+|half|one|two|three|a few|some)|(?:at|in|by) (?:an?|\\d+|half|noon|midnight)|\\d+ ?(?:am|pm|h|hours?|min(?:ute)?s?|days?)|later|after|before|while|if|when|once|unless|except|apart from|other than|but not|only)(?!\\p{L})",
  "(?<!\\p{L})(?:hasta|mañana|hoy|esta (?:mañana|tarde|noche|semana)|la semana|el (?:lunes|martes|miércoles|jueves|viernes|sábado|domingo)|durante|por (?:una?|\\d+)|a las?|\\d+ (?:horas?|minutos?|días?)|luego|después|antes|mientras|si|cuando|salvo|excepto|menos|solo|sólo)(?!\\p{L})",
].join("|"), "iu");
/** The names are taken out first: a group may be called "Friday". */
export const later = (said: string, names: readonly string[] = []): boolean => LATER.test(names.filter(Boolean).reduce((s, n) => s.replaceAll(n, " "), said));

/** What is said so often, or so plainly, that no AI is needed. Undefined: it is. */
export function plain(line: string): { do: Want[] } | { press: Omit<Press, "part"> } | undefined {
  const s = trim(line), turn = switchOf(s) ?? (ALL.pause.test(s) ? "pause" : ALL.resume.test(s) ? "resume" : undefined);
  if (turn) return { do: [{ act: turn }] };
  if (WAITING.test(s)) return { do: [{ act: "waiting" }] };
  if (COVERED.test(s)) return { do: [{ act: "list" }] };
  const q = asks(s.replace(/^[¿¡]+|[?？\s]+$/gu, "").replace(/(?<=[\p{Script=Han}])[啊呀呢哦]+$/u, ""));
  if (q) return { do: [q] };
  if (UNDO.test(s)) return { do: [{ act: "undo" }] };
  if (YES.test(s)) return { press: { do: "yes" } };
  if (NO.test(s)) return { press: { do: "no" } };
  const n = NTH.findIndex((r) => r.test(s));
  if (n >= 0) return { press: { do: "pick", n: n + 1 } };
  for (const [act, how] of PLAIN) { const who = how.exec(s)?.[1]?.trim(); if (who && aName(who)) return { do: [{ act, who, nth: 0 }] }; }
  return undefined;
}

/** Questions that are asked in the same few words. */
function asks(s: string): Question | undefined {
  const day = DID.find(([, how]) => how.test(s))?.[0];
  if (day) return { act: "day", day };
  for (const how of COVERS) {
    const m = how.exec(s), { who, app } = placed((m?.[1] ?? "").replace(/\s*[这那]个?群$/, "") + (m?.[2] ? " on " + m[2] : ""));
    if (m && (who === "" ? app : aName(who) && !POINTS.test(who))) return { act: "covered", ...(who ? { who } : {}), ...(app ? { app } : {}) };
  }
  for (const how of WHO) { const who = how.exec(s)?.[1]?.trim(); if (who && aName(who) && !POINTS.test(who)) return { act: "person", who }; }
  return undefined;
}

const ASKED = ["waiting", "covered", "person", "matter", "day", "due", "help"] as const, DAYS = ["today", "yesterday", "week"] as const;
const ACTS = [...ASKED, "covered_all", "stop", "cover", "pause", "resume", "skip", "undo", "later", "other"] as const;
export const SCHEMA = { type: "object", properties: { do: { type: "array", items: { type: "object", properties: { act: { type: "string", enum: [...ACTS] }, who: { type: "string" }, nth: { type: "integer" }, app: { type: "string", enum: ["", ...CHAT_APPS] }, day: { type: "string", enum: ["", ...DAYS] } }, required: ["act", "who", "nth", "app", "day"], additionalProperties: false } }, unclear: { type: "boolean" } }, required: ["do", "unclear"], additionalProperties: false };
export const question = (said: string, before: readonly string[], shown: number): string =>
  "The user (me) has an app, Shikigami, that answers chats for them (it covers a chat). They typed a sentence to it. Turn that sentence into entries of a fixed list; a program looks them up and does them. Use no tools. " +
  'Return only JSON {"do":[{"act":string,"who":string,"nth":number,"app":string,"day":string}],"unclear":boolean}, one entry for each thing they want, in their order.\n' +
  "act, for questions:\n- covered: whether one person, group or app is covered, how it stands with it, or who answers there\n- covered_all: which chats are covered, only when they ask that about everything\n- waiting: who waits for an answer from them, or whether somebody does\n- person: who somebody is, what they look after, or who looks after something (that is \"who\" then)\n- matter: how far a piece of work or a matter is, what came of it; \"who\" is what it is about, in their words\n- day: what was done today, yesterday or this week; also with somebody\n- due: what will be asked of whom at which time\n- help: how to do something with the app, or what it can do; \"who\" is what to look up in its manual: a few words that the manual would use, in Chinese if they wrote Chinese (such as 接管, 全部暂停, 试写, 撤销), else in English (such as cover, pause everything, trial, undo)\n" +
  "act, for doing something:\n- stop: no longer answer one person or group for them\n- cover: answer one person or group for them, also again\n- pause: stop everything, for everybody\n- resume: go on after a pause of everything\n- skip: a message needs no answer; it leaves the list of who waits. Covering does not change\n- undo: take back what was done last\n- later: any of these with a time, a duration, a condition or an exception, such as \"until tomorrow\", \"for an hour\", \"once they answered\" or \"everybody but one\". The program acts at once and for good, so never turn that into stop, cover, pause, resume or skip. \"For now\" or \"先\" alone, without until when, is no time: that is plain stop or cover\n- other: anything else, such as writing or sending a message, handing over work, settings, permissions, deleting\n" +
  "A question is never something to do: \"is Lin covered?\" is covered, not cover.\n" +
  "who: the person, group or matter exactly as they wrote it, but only the name: without \"group\", \"那个群\", \"这块\", \"上次说的\", \"さん\", \"the\" and the like, and without the app it is on, else \"\". Never a name that they did not write. app: the chat app that they say it is on, else \"\". A name can have the name of an app in it: \"slack tips 那个群\" is the group \"slack tips\", and no app is named. day: only for day, else \"\". nth: if they mean a row of the list on their screen by its place, that number from 1, else 0.\n" +
  "A short sentence may go on from the one before: \"and WeChat?\" asks the same about WeChat, and \"who is he?\" is about the name typed before. If you cannot tell whom a question is about, still give its entry, with \"who\" empty. " +
  "unclear: true if it cannot be told what they want or whom to do it to; then leave out what is not clear.\n" +
  "On their screen: " + (shown > 0 ? "a list of " + shown + " rows" : "no list") + "\nWhat they typed before, only to understand the sentence:\n" + (before.map((x) => JSON.stringify(x)).join("\n") || "nothing") + "\nThe sentence:\n" + JSON.stringify(said);

/** Only what the list has, with a name that the user wrote. */
export function readWants(reply: string, words: readonly string[]): Understood | undefined {
  let x: { do?: unknown; unclear?: unknown };
  try { x = JSON.parse(reply.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")) as typeof x; } catch { return undefined; }
  if (x === null || typeof x !== "object" || !Array.isArray(x.do) || x.do.length > MOST) return undefined;
  const typed = bare(words.join("\n")), out: Want[] = [];
  for (const y of x.do as { act?: unknown; who?: unknown; nth?: unknown; app?: unknown; day?: unknown }[]) {
    const act = y?.act === "stop" ? "hold" : y?.act, who = typeof y?.who === "string" ? y.who.trim() : "", nth = typeof y?.nth === "number" && Number.isInteger(y.nth) && y.nth > 0 ? y.nth : 0;
    if (act === "hold" || act === "cover" || act === "skip") {
      if (nth === 0 && (who === "" || !typed.includes(bare(who)))) return undefined;
      out.push({ act, who: nth > 0 ? "" : who, nth });
    } else if (ASKED.some((a) => a === act)) {
      // A name or an app that they did not write is left out: then it is asked whom they mean.
      const known = who !== "" && (act === "help" || typed.includes(bare(who))), app = typeof y.app === "string" && isChatApp(y.app) && says(words.join("\n"), y.app) ? y.app : undefined, day = DAYS.find((d) => d === y.day);
      out.push({ act: act as Question["act"], ...(known ? { who } : {}), ...(nth > 0 ? { nth } : {}), ...(app ? { app } : {}), ...(act === "day" && day ? { day } : {}) });
    } else if (act === "covered_all") out.push({ act: "list" });
    else if (act === "other") out.push({ act: "page" });
    else if (act === "later") { if (!out.some((w) => w.act === "later")) out.push({ act }); }
    else if (act === "pause" || act === "resume" || act === "undo") out.push({ act });
    else return undefined;
  }
  const acts = (w: Want) => ["hold", "cover", "pause", "resume", "skip", "undo"].includes(w.act);
  if (out.some(acts) && later(words.at(-1) ?? "", out.map((w) => ("who" in w ? w.who ?? "" : "")))) return { do: [...out.filter((w) => !acts(w) && w.act !== "later"), { act: "later" }] };
  return { do: out, unclear: x.unclear === true };
}

type Row = Thing & { state: string; scope: string };
/** The verb of the app for each act. A phone may ask for all of them itself (app/pair/wire.go). */
export const VERB: Record<Act, string> = { hold: "hold", cover: "cover", pause: "pause", resume: "resume", skip: "wt-drop" };
export class Assistant {
  private named = 0;
  private answers: Answers;
  constructor(private desk: Desk, private s: AppSession, private ask: Asker, private now: () => number = Date.now, from: () => Sources = () => sources(desk)) {
    // Without this it only knows the apps that there were first.
    void s.hello(PROTOCOL, undefined, CHAT_APPS);
    let known: Sources | undefined;
    this.answers = new Answers(desk, s, ask, now, () => (known ??= from()));
  }

  /** Whatever the user said meanwhile, one after the other. */
  async round(): Promise<void> {
    for (const e of entries(this.desk, this.now())) {
      if (e.state !== "asked" || !change(this.desk, e.id, "asked", this.now(), () => ({ state: "working" }))) continue;
      let parts: Part[];
      try { parts = e.press ? await this.press(e.parts, e.press) : await this.answer(e); } catch { parts = [...e.parts, { kind: "failed", why: "failed" }]; }
      change(this.desk, e.id, "working", this.now(), () => ({ state: "done", parts, press: undefined }));
    }
  }
  /** The service ended while it was at these. They are not done again: part of it may have happened. */
  begin(): void {
    for (const e of entries(this.desk, this.now())) if (e.state === "working") change(this.desk, e.id, "working", this.now(), () => ({ state: e.press ? "done" : "lost", press: undefined }));
  }

  private async answer(e: Entry): Promise<Part[]> {
    const before = entries(this.desk, this.now()).filter((x) => x.at < e.at && e.at - x.at < LATELY_MS), list = this.list(before);
    const known = plain(e.said);
    if (known && "press" in known) return this.above(before, known.press);
    let one: Part[] | undefined;
    // A name that nobody has may be more than a name.
    if (known) { one = await this.want(known.do[0]!, list, before, e.said); if (one[0]!.kind !== "nobody" && !(one[0]!.kind === "missing" && one[0]!.act === "person")) return one; if (later(e.said)) return [{ kind: "later" }]; }
    const words = [...before.slice(-BEFORE).map((x) => x.said), e.said], got = await this.ask(question(e.said, words.slice(0, -1), list.length), SCHEMA, AbortSignal.timeout(PATIENCE_MS));
    const all = got.ok ? readWants(got.text, words) : { do: [], why: got.why };
    if (!all?.do.length) return one ?? [{ kind: "unclear", ...(all?.why ? { why: all.why } : {}) }];
    const out: Part[] = [];
    for (const w of all.do) out.push(...(await this.want(w, list, before, e.said)));
    return all.unclear ? [...out, { kind: "unclear" }] : out;
  }
  /** Said instead of pressed: the button of the last card that has one. What came of it stands below the new sentence. */
  private async above(before: Entry[], x: Omit<Press, "part">): Promise<Part[]> {
    const fits = (p: Part) => pressable(p, { ...x, part: 0 }), on = before.findLast((e) => e.state === "done" && (x.do === "undo" ? e.parts.some(fits) : e.parts.some((p) => p.state === "open" && (p.kind !== "state" || this.now() - e.at < ANSWER_MS)))), part = x.do === "undo" ? on?.parts.findLastIndex(fits) ?? -1 : on?.parts.findIndex(fits) ?? -1;
    if (!on || part < 0 || !change(this.desk, on.id, "done", this.now(), () => ({ state: "working" }))) return [{ kind: "unclear" }];
    let parts = on.parts;
    try { parts = await this.press(on.parts, { ...x, part }); } finally { change(this.desk, on.id, "working", this.now(), () => ({ state: "done", parts: parts.slice(0, on.parts.length) })); }
    return parts.length > on.parts.length ? parts.slice(on.parts.length) : [parts[part]!];
  }
  /** The rows that "the second one" is about. */
  private list(before: Entry[]): Thing[] { return before.flatMap((e) => e.parts).findLast((p) => (p.kind === "waiting" || p.kind === "covered" || p.kind === "app" || p.kind === "pick") && !!p.things?.length)?.things ?? []; }

  private async want(w: Want, list: Thing[], before: Entry[], said: string): Promise<Part[]> {
    switch (w.act) {
      case "page": case "later": return [{ kind: w.act }];
      case "list": {
        const all = this.rows().filter(on), apps = [...new Set(this.desks.filter((d) => d.plan().allSince > 0).map((d) => d.app))];
        return [{ kind: "covered", things: all.slice(0, SHOWN).map(thing), total: all.length, ...(apps.length > 0 ? { apps } : {}), ...(this.paused ? { paused: true as const } : {}) }];
      }
      case "undo": return [(await this.above(before, { do: "undo" }))[0]!];
      case "pause": return [this.paused ? { kind: "already", act: "pause" } : await this.act("pause")];
      case "resume": return [this.desks.some((d) => d.get<Paused | null>("paused")) ? await this.act("resume") : { kind: "already", act: "resume" }];
      case "hold": case "cover": case "skip": return [await this.do(w, list)];
    }
    const last = [...new Map((before.at(-1)?.parts ?? []).flatMap((p) => p.things ?? []).map((t) => [t.app + t.id, t])).values()], nth = w.nth ? list[w.nth - 1] : undefined;
    if (w.act === "covered" || w.act === "person") await this.names();
    return this.answers.to(nth ? { ...w, who: "" } : w, said, nth ?? (last.length === 1 ? last[0] : undefined));
  }
  private async do(w: Extract<Want, { act: "hold" | "cover" | "skip" }>, list: Thing[]): Promise<Part> {
    if (w.nth > 0) { const t = list[w.nth - 1]; return t ? this.act(w.act, t) : { kind: "unclear" }; }
    const { hits, rest } = await this.find(w.act, w.who);
    if (hits.length === 1) return this.act(w.act, hits[0]!);
    if (hits.length > 1) return { kind: "pick", act: w.act, name: w.who, things: hits.slice(0, SHOWN), state: "open" };
    return rest.length > 0 ? { kind: "already", act: w.act, things: rest.slice(0, 1) } : { kind: "nobody", act: w.act, name: w.who };
  }

  private get desks(): Desk[] { return [this.desk, ...this.desk.others].filter((d) => d.plan()); }
  private get paused(): boolean { return (this.s.state() as { paused?: boolean }).paused === true; }
  private rows(): Row[] { return ((this.s.state() as { chats?: Row[] }).chats ?? []).map((c) => ({ ...thing(c), state: c.state, scope: c.scope })); }
  private waiting(): Thing[] { return ((this.s.state() as { waiting?: (Thing & { idle?: string })[] }).waiting ?? []).filter((w) => !w.idle).map(thing); }
  /** What chats are called that only a session follows. */
  private async names(): Promise<void> { if (this.now() - this.named > NAMES_MS) { this.named = this.now(); await this.s.lookAtNames().catch(() => {}); } }
  /** hits: whom the name can mean for this. rest: it is known, and there is nothing to do. */
  private async find(act: "hold" | "cover" | "skip", who: string): Promise<{ hits: Thing[]; rest: Thing[] }> {
    if (act === "skip") return { hits: like(this.waiting(), who, (t) => [t.name]), rest: [] };
    await this.names();
    const all = like(this.rows(), who, (t) => [t.name]), fits = all.filter((r) => (act === "hold" ? on(r) || r.state === "yours" : !on(r))), rest = all.filter((r) => !fits.includes(r));
    // The chat that is covered is meant, also where another one has nearly the same name.
    if (fits.length > 0 && (act === "hold" || rest.length === 0)) return { hits: fits.map(thing), rest: rest.map(thing) };
    const { found } = await this.answers.look(who, [...new Set(this.desks.map((d) => d.app))]);
    // Where everybody is covered, a chat shows only once something came in.
    const more = found.filter((t) => !all.some((r) => r.id === t.id && r.app === t.app)), open = more.filter((t) => on(t) === (act === "hold")).map(thing);
    return { hits: [...fits.map(thing), ...open], rest: [...rest.map(thing), ...more.filter((t) => on(t) !== (act === "hold")).map(thing)] };
  }

  private call(does: string, t?: Thing) { return this.s.handle(JSON.stringify({ id: 1, do: "act", act: { do: does, id: t?.id, app: t?.app } })) as Promise<{ ask?: { question: string; detail?: string }; error?: string }>; }
  /** yes: the user agreed to what the question said then. */
  private async act(act: Act, t?: Thing, yes?: { detail?: string }): Promise<Part> {
    const base = { act, ...(t ? { things: [t] } : {}) }, was = act === "cover" && t ? this.rows().find((r) => r.id === t.id && r.app === t.app)?.state : undefined;
    let got = await this.call(VERB[act], t);
    if (got.ask && yes && got.ask.detail === yes.detail) got = (await this.s.handle(JSON.stringify({ id: 2, do: "confirm", question: got.ask.question }))) as typeof got;
    if (got.ask) return { kind: "ask", ...base, state: "open", ...(got.ask.detail ? { detail: got.ask.detail } : {}) };
    if (got.error) return { kind: "failed", ...base, why: got.error === "gone" ? "gone" : "failed" };
    // A chat that was the user's for a moment has no state to go back to.
    return { kind: "did", ...base, ...(act === "cover" && was !== undefined && was !== "held" ? {} : { undo: "can" as const }), ...(act === "cover" && was === undefined ? { fresh: true as const } : {}) };
  }
  private async press(parts: Part[], x: Press): Promise<Part[]> {
    const p = parts[x.part], put = (more: Partial<Part>, ...then: Part[]) => [...parts.map((y, i) => (i === x.part ? { ...y, ...more } : y)), ...then];
    if (!p || !pressable(p, x)) return parts;
    if (x.do === "no") return put({ state: "no" });
    if (x.do === "undo") return put({ undo: (await this.undo(p)) ? "done" : "moved" });
    if (x.do === "pick") {
      const t = p.things![x.n! - 1]!;
      return put({ state: "yes", pick: x.n }, p.act === "covered" || p.act === "person" ? this.answers.one(p.act, t) : await this.act(p.act as Act, t));
    }
    // The button beside "not covered" asks first where the page of chats does.
    const did = await this.act(p.act as Act, p.things?.[0], p.kind === "ask" ? { detail: p.detail } : undefined);
    return put({ state: "yes" }, did);
  }
  private async undo(p: Part): Promise<boolean> {
    const t = p.things?.[0], ok = async (does: string) => {
      const result = await this.call(does, t);
      return result.error === undefined && !result.ask;
    };
    const desk = t && this.desks.find((d) => d.app === t.app && d.holds(t.id)), paused = this.desks.some((d) => d.get<Paused | null>("paused"));
    switch (p.act) {
      case "pause": return paused && ok("resume");
      case "resume": return !paused && ok("pause");
      case "hold": return ok("unhold");
      case "skip": return !!desk && undropWaiting(desk, t.id);
      case "cover": {
        const at = this.rows().find((r) => r.id === t?.id && r.app === t.app)?.state;
        return (at === "covered" || at === "stuck") && (await ok("hold")) && (!p.fresh || ok("admit"));
      }
    }
    return false;
  }
}

/** In the service, beside what it does already. */
export async function followAssistant(main: Desk): Promise<void> {
  const sys = systemDeps(), deps: Deps = { now: Date.now, mayAct: async () => true, run: sys.run, running: () => true, touched: touchBar, tabs: () => readTabs(process.env), hasRex: () => false, sessions: () => { throw Error("Not here"); } };
  // The app was asked whether it may act when it wrote the sentence down.
  const a = new Assistant(main, new AppSession(main, deps), sorter("assistant", undefined, PATIENCE_MS));
  a.begin();
  for (; !main.stopping; await Bun.sleep(500)) await a.round().catch(() => {});
}
