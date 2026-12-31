// The assistant of the app: understands one sentence of the user and presses the same buttons that they could press themselves
// (AppSession of oncall-app.ts), with the same questions before it.
//
// An AI is asked only where the words are not plain, and only what they mean. It sees what the user typed and nothing that anybody
// else wrote, no names of chats either, and answers with entries of a fixed list. So "stop covering me" in a chat does nothing.
// Which chat a name means is found here. Without an AI the plain words, choosing, a yes and taking back work all the same.
// Questions are answered in assistant-answers.ts.
import { draft, keep, type Draft } from "../draft.ts";
import { offer } from "./job.ts";
import { sorter, type Asker, type Refusal } from "../confined.ts";
import { CHAT_APPS, isChatApp, type ChatApp } from "../i18n.ts";
import { systemDeps } from "../sessions/index.ts";
import { Answers, on, sources, thing, type Question, type Sources } from "./assistant-answers.ts";
import { setImpression } from "./lark/impression.ts";
import { AppSession, PROTOCOL, type Deps } from "./lark/oncall-app.ts";
import { touchBar } from "./lark/oncall-bar.ts";
import type { Paused } from "./lark/oncall-controls.ts";
import type { Desk } from "./lark/oncall.ts";
import { readTabs } from "./lark/tabs.ts";
import { bare, like, placed, says } from "./named.ts";
import { switchOf } from "./oncall-any.ts";
import { ANSWER_MS, change, entries, PAGES, pressable, type Act, type Day, type Entry, type Page, type Part, type Press, type Step, type Thing } from "./talk.ts";
import { undropWaiting } from "./waiting.ts";

/** What a sentence asks for. who: as the user wrote it. nth: of the list that shows, from 1. */
export type Want = ({ act: "list" | "undo" | "later" | "date" } | { act: "page"; page?: Page; app?: ChatApp } | Question | { act: "pause" | "resume" } | { act: "hold" | "cover" | "skip"; who: string; nth: number }) & { /** The user's own words for it. */ of?: string };
export interface Understood { do: Want[]; /** Not all of it. */ unclear?: boolean; why?: Refusal }
/** Rows of a list, things in one sentence, the user's words before it, and how long a list can be spoken of. */
const SHOWN = 10, MOST = 5, BEFORE = 3, LATELY_MS = 10 * 60_000, PATIENCE_MS = 45_000, NAMES_MS = 60_000, QUEUED_MS = 1_500;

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
/** To be kept about somebody, if the rest begins with their name. */
const NOTE = /^(?:(?:帮我|请)?(?:记一下|记下来?|记住|记着)|(?:please )?(?:note|remember)(?: that)?(?=[\s,:])|(?:メモして|覚えておいて|メモ)|(?:anota|apunta|recuerda)(?: que)?(?=[\s,:]))[\s,，:：、]*(.+)$/iu;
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

const ASKED = ["waiting", "covered", "person", "matter", "day", "due", "help", "session", "work"] as const, DAYS = ["today", "yesterday", "week"] as const;
const ACTS = [...ASKED, "covered_all", "stop", "cover", "pause", "resume", "skip", "undo", "date", "later", "other"] as const;
export const SCHEMA = { type: "object", properties: { do: { type: "array", items: { type: "object", properties: { act: { type: "string", enum: [...ACTS] }, who: { type: "string" }, nth: { type: "integer" }, app: { type: "string", enum: ["", ...CHAT_APPS] }, day: { type: "string", enum: ["", ...DAYS] }, page: { type: "string", enum: ["", ...PAGES] }, words: { type: "string" } }, required: ["act", "who", "nth", "app", "day", "page", "words"], additionalProperties: false } }, unclear: { type: "boolean" } }, required: ["do", "unclear"], additionalProperties: false };
export const question = (said: string, before: readonly string[], shown: number): string =>
  "The user (me) has an app, Shikigami, that answers chats for them (it covers a chat). They typed a sentence to it. Turn that sentence into entries of a fixed list; a program looks them up and does them. Use no tools. " +
  'Return only JSON {"do":[{"act":string,"who":string,"nth":number,"app":string,"day":string,"page":string,"words":string}],"unclear":boolean}, one entry for each thing they want, in their order.\n' +
  "act, for questions:\n- covered: whether one person, group or app is covered, how it stands with it, or who answers there\n- covered_all: which chats are covered, only when they ask that about everything\n- waiting: who waits for an answer from them, or whether somebody does\n- person: who somebody is, what they look after, or who looks after something (that is \"who\" then)\n- matter: how far a piece of work or a matter is, what came of it; \"who\" is what it is about, in their words\n- day: what was done today, yesterday or this week; also with somebody\n- due: what will be asked of whom at which time\n- help: how to do something with the app, or what it can do; \"who\" is what to look up in its manual: a few words that the manual would use, in Chinese if they wrote Chinese (such as 接管, 全部暂停, 试写, 撤销), else in English (such as cover, pause everything, trial, undo)\n" +
  "act, for doing something:\n- session: open or show the AI session that follows one person or group\n- work: now and once, read, look through, sum up or answer what was written in one person's chat or in one group, or write something there; \"who\" is that chat. Reading and then answering is one entry. Not for who waits for them (waiting), nor for answering there from now on (cover)\n- stop: no longer answer one person or group for them\n- cover: answer one person or group for them, also again\n- pause: stop everything, for everybody\n- resume: go on after a pause of everything\n- skip: a message needs no answer; it leaves the list of who waits. Covering does not change\n- undo: take back what was done last\n- date: note something to come in their own calendar, or remind them of it, such as \"dinner with Kit on Friday at seven\"; \"words\" is all they wrote about it, with the time. Not for what is to be done to a chat at that time (later)\n- later: any other of these with a time, a duration, a condition or an exception, such as \"until tomorrow\", \"for an hour\", \"once they answered\" or \"everybody but one\". The program acts at once and for good, so never turn that into stop, cover, pause, resume or skip. \"For now\" or \"先\" alone, without until when, is no time: that is plain stop or cover\n- other: anything else, such as settings, permissions, deleting\n" +
  "A question is never something to do: \"is Lin covered?\" is covered, not cover.\n" +
  "who: the person, group or matter exactly as they wrote it, but only the name: without \"group\", \"那个群\", \"这块\", \"上次说的\", \"さん\", \"the\" and the like, and without the app it is on, else \"\". Never a name that they did not write. app: the chat app that they say it is on, else \"\". A name can have the name of an app in it: \"slack tips 那个群\" is the group \"slack tips\", and no app is named. day: only for day, else \"\". page: only for other, the page of the app where it is done, else \"\": chats (covering, and what is said there), sessions (AI sessions), people, daily (reports), todos, dates (calendar and reminders), memory, tools, mail, douyin, settings; \"\" where it is done in the chat app itself. words: the part of the sentence that asks for this one thing, copied exactly, at most 30 characters, for date at most 60. nth: if they mean a row of the list on their screen by its place, that number from 1, else 0.\n" +
  "What was named earlier in the same sentence goes on: in \"does X on Slack have a session, and who waits in the group\" the second entry is about X on Slack too, so it has the same who and app. " +
  "A short sentence may go on from the one before: \"and WeChat?\" asks the same about WeChat, and \"who is he?\" is about the name typed before. If you cannot tell whom a question is about, still give its entry, with \"who\" empty. " +
  "unclear: true if it cannot be told what they want or whom to do it to; then leave out what is not clear.\n" +
  "On their screen: " + (shown > 0 ? "a list of " + shown + " rows" : "no list") + "\nWhat they typed before, only to understand the sentence:\n" + (before.map((x) => JSON.stringify(x)).join("\n") || "nothing") + "\nThe sentence:\n" + JSON.stringify(said);

/** Only what the list has, with a name that the user wrote. */
export function readWants(reply: string, words: readonly string[]): Understood | undefined {
  let x: { do?: unknown; unclear?: unknown };
  try { x = JSON.parse(reply.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")) as typeof x; } catch { return undefined; }
  if (x === null || typeof x !== "object" || !Array.isArray(x.do) || x.do.length > MOST) return undefined;
  const typed = bare(words.join("\n")), out: Want[] = [];
  const said = words.at(-1) ?? "";
  for (const y of x.do as Record<"act" | "who" | "nth" | "app" | "day" | "page" | "words", unknown>[]) {
    const quoted = typeof y?.words === "string" ? y.words.trim() : "", of = quoted !== "" && quoted.length <= 60 && said.includes(quoted) ? { of: quoted } : {};
    const act = y?.act === "stop" ? "hold" : y?.act, who = typeof y?.who === "string" ? y.who.trim() : "", nth = typeof y?.nth === "number" && Number.isInteger(y.nth) && y.nth > 0 ? y.nth : 0;
    const app = typeof y?.app === "string" && isChatApp(y.app) && says(words.join("\n"), y.app) ? y.app : undefined;
    if (act === "hold" || act === "cover" || act === "skip") {
      if (nth === 0 && (who === "" || !typed.includes(bare(who)))) return undefined;
      out.push({ act, who: nth > 0 ? "" : who, nth, ...of });
    } else if (ASKED.some((a) => a === act)) {
      // A name or an app that they did not write is left out: then it is asked whom they mean.
      const known = who !== "" && (act === "help" || typed.includes(bare(who))), day = DAYS.find((d) => d === y.day);
      out.push({ act: act as Question["act"], ...(known ? { who } : {}), ...(nth > 0 ? { nth } : {}), ...(app ? { app } : {}), ...(act === "day" && day ? { day } : {}), ...of });
    } else if (act === "covered_all") out.push({ act: "list", ...of });
    else if (act === "other") { const page = PAGES.find((p) => p === y.page); out.push({ act: "page", ...(page ? { page } : {}), ...(app ? { app } : {}), ...of }); }
    else if (act === "later") { if (!out.some((w) => w.act === "later")) out.push({ act, ...of }); }
    else if (act === "pause" || act === "resume" || act === "undo" || act === "date") out.push({ act, ...of });
    else return undefined;
  }
  carry(out);
  once(out, said);
  if (out.some(acts) && later(words.at(-1) ?? "", out.map((w) => ("who" in w ? w.who ?? "" : "")))) return { do: [...out.filter((w) => !acts(w) && w.act !== "later"), { act: "later" }] };
  return { do: out, unclear: x.unclear === true };
}

const acts = (w: Want): boolean => ["hold", "cover", "pause", "resume", "skip", "undo"].includes(w.act);
/** "the group", "there" and "they" are whoever was named before in the same sentence; "which groups" is not. */
const THERE = /群|里面|那边|那里|[他她它]|对方|グループ|そこ|彼|それ|(?<!\p{L})(?:there|it|them|he|she|him|her|they|(?:that|the|this) (?:group|chat)|(?:ese|el|este) (?:grupo|chat)|ahí|allí|él|ella)(?!\p{L})/iu, ANY = /哪些|哪几|所有|全部|其他|其它|别的|(?<!\p{L})(?:which|any|all|other|every|cuáles|todos|otros)(?!\p{L})|どの|すべて|ほか/iu;
function carry(all: Want[]): void {
  let last: { who?: string; app?: ChatApp } | undefined;
  for (const w of all) {
    if (w.act === "waiting" || w.act === "covered" || w.act === "person" || w.act === "day" || w.act === "due" || w.act === "session" || w.act === "work") {
      const same = last !== undefined && (w.app === undefined || last.app === undefined || w.app === last.app);
      if (same && !w.who && !w.nth && (w.act === "session" || w.act === "work" || (w.of && THERE.test(w.of) && !ANY.test(w.of)))) Object.assign(w, last, w.app ? { app: w.app } : {});
      else if (same && w.who && w.who === last!.who && last!.app) w.app = last!.app;
    }
    if ("who" in w && w.who && w.act !== "matter" && w.act !== "help") last = { who: w.who, ..."app" in w && w.app ? { app: w.app } : {} };
  }
}

/** Reading a chat and answering there is one piece of work: two would go to a session twice, or to two sessions. */
function once(all: Want[], said: string): void {
  for (let i = 0; i < all.length; i++) {
    const w = all[i]!;
    if (w.act !== "work") continue;
    for (let n = i + 1; n < all.length; n++) {
      const x = all[n]!;
      if (x.act !== "work" || (x.who ?? "") !== (w.who ?? "") || x.app !== w.app || x.nth !== w.nth) continue;
      const from = w.of ? said.indexOf(w.of) : -1, to = x.of ? said.indexOf(x.of) + x.of.length : -1;
      if (from >= 0 && to > from) w.of = said.slice(from, to);
      all.splice(n--, 1);
    }
  }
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
    this.answers = new Answers(desk, s, ask, now, () => (known ??= from()), (s, work, late) => this.step(s, work, late));
  }

  /** What was done so far for the sentence that is under way, and the cards that are ready, in the order of what was asked. */
  private steps: Step[] = [];
  private write: () => void = () => {};
  /** What is being answered was spoken, not typed or pressed. */
  private aloud = false;
  private async step<T>(s: Pick<Step, "do" | "app" | "name">, work: () => Promise<T>, late?: (x: T) => boolean, more?: (x: T) => Partial<Step>): Promise<T> {
    // A second look for the same name in the same app is not a second step.
    let mine = this.steps.find((x) => x.do === s.do && x.app === s.app && x.name === s.name && x.ms !== undefined);
    if (mine) { delete mine.ms; delete mine.late; } else this.steps.push((mine = { ...s, at: this.now() }));
    this.write();
    const end = (x: Partial<Step>) => { Object.assign(mine!, x, { ms: Math.max(0, this.now() - mine!.at) }); this.write(); };
    try { const x = await work(); end({ ...more?.(x), ...(late?.(x) ? { late: true as const } : {}) }); return x; } catch (error) { end({ late: true }); throw error; }
  }

  /** Whatever the user said meanwhile, one after the other. */
  async round(): Promise<void> {
    for (const e of entries(this.desk, this.now())) {
      if (e.state !== "asked" || !change(this.desk, e.id, "asked", this.now(), () => ({ state: "working" }))) continue;
      this.aloud = false;
      const again = e.press?.do === "again", began = this.now();
      this.steps = !e.press && began - e.at >= QUEUED_MS ? [{ do: "queue", at: e.at, ms: began - e.at }] : [];
      this.answers.fresh();
      this.write = !e.press || again ? () => void change(this.desk, e.id, "working", this.now(), () => ({ steps: [...this.steps] })) : () => {};
      let parts: Part[];
      try { parts = e.press ? await this.press(e.parts, e.press, e.said) : await this.answer(e); } catch { parts = [...e.parts, { kind: "failed", why: "failed" }]; }
      this.write = () => {};
      const told = (!e.press || again) && this.steps.length > 0 ? { steps: this.steps, took: this.now() - (again ? began : e.at) } : {};
      change(this.desk, e.id, "working", this.now(), () => ({ state: "done", parts, press: undefined, ...told }));
      this.names();
    }
  }
  /** The service ended while it was at these. They are not done again: part of it may have happened. */
  begin(): void {
    for (const e of entries(this.desk, this.now())) if (e.state === "working") change(this.desk, e.id, "working", this.now(), () => ({ state: e.press ? "done" : "lost", press: undefined }));
  }

  private async answer(e: Entry): Promise<Part[]> {
    const note = NOTE.exec(trim(e.said))?.[1]?.trim();
    if (note && !later(note)) try { const got = this.answers.note(note); if (got) return got; } catch { return [{ kind: "failed", why: "failed" }]; }
    const before = entries(this.desk, this.now()).filter((x) => x.at < e.at && e.at - x.at < LATELY_MS), list = this.list(before);
    const known = plain(e.said);
    // Whoever stands beside the user can say yes too, and so can a video. It counts on the screen only.
    this.aloud = e.aloud === true;
    if (known && "press" in known && known.press.do === "yes" && e.aloud) return [{ kind: before.some((x) => x.state === "done" && x.parts.some((p) => p.state === "open")) ? "tap" : "unclear" }];
    if (known && "press" in known) return this.above(before, known.press);
    let one: Part[] | undefined;
    // "Remind me" with a time and one thing is plain enough.
    const own = draft(e.said, this.now()), sure = own.at !== undefined && !own.doubt && !/[，,;；。\n]/.test(own.title);
    if (!known && sure && own.remind) return [{ kind: "date", draft: own, state: "open" }];
    // A name that nobody has may be more than a name.
    if (known) { one = await this.want(known.do[0]!, list, before, e.said); if (one[0]!.kind !== "nobody" && !(one[0]!.kind === "missing" && ["person", "hold", "cover"].includes(one[0]!.act!))) return one; if (later(e.said)) return [{ kind: "later" }]; }
    const words = [...before.slice(-BEFORE).map((x) => x.said), e.said], read = async () => { const got = await this.ask(question(e.said, words.slice(0, -1), list.length), SCHEMA, AbortSignal.timeout(PATIENCE_MS)); return got.ok ? readWants(got.text, words) : { do: [], why: got.why }; };
    const all = await this.step({ do: "read" }, read, (x) => !x?.do.length, (x) => (x?.do.length ? { n: x.do.length } : {}));
    // Without an AI the rules still read a time.
    if (all?.why && sure && !one) return [{ kind: "date", draft: own, state: "open" }];
    if (!all?.do.length) return one ?? [{ kind: "unclear", ...(all?.why ? { why: all.why } : {}) }];
    // Each card shows as soon as it is there. Questions are looked up side by side; what changes something waits its turn.
    const ready: Part[][] = all.do.map(() => []), several = all.do.length > 1, steps = this.write;
    this.write = () => void change(this.desk, e.id, "working", this.now(), () => ({ steps: [...this.steps], parts: joined(ready.flat()) }));
    const put = async (w: Want, i: number) => {
      const parts = await this.want(w, list, before, e.said).catch((): Part[] => [{ kind: "failed", why: "failed" }]);
      ready[i] = parts.map((p, n) => (n === 0 && several && w.of ? { ...p, of: [w.of] } : p));
      this.write();
    };
    for (let i = 0, to = 0; i < all.do.length; i = to) {
      for (to = i + 1; !acts(all.do[i]!) && to < all.do.length && !acts(all.do[to]!);) to++;
      await Promise.all(all.do.slice(i, to).map((w, n) => put(w, i + n)));
    }
    this.write = steps;
    return joined([...ready.flat(), ...(all.unclear ? [{ kind: "unclear" } as const] : [])]);
  }
  /** Said instead of pressed: the button of the last card that has one. What came of it stands below the new sentence. */
  private async above(before: Entry[], x: Omit<Press, "part">): Promise<Part[]> {
    const fits = (p: Part) => pressable(p, { ...x, part: 0 }), on = before.findLast((e) => e.state === "done" && (x.do === "undo" ? e.parts.some(fits) : e.parts.some((p) => p.state === "open" && (p.kind !== "state" || this.now() - e.at < ANSWER_MS)))), part = x.do === "undo" ? on?.parts.findLastIndex(fits) ?? -1 : on?.parts.findIndex(fits) ?? -1;
    // Taking back "stop" lets it answer again, which is not done by voice.
    if (this.aloud && x.do === "undo" && ["hold", "pause"].includes(on?.parts[part]?.act ?? "")) return [{ kind: "tap" }];
    if (!on || part < 0 || !change(this.desk, on.id, "done", this.now(), () => ({ state: "working" }))) return [{ kind: "unclear" }];
    let parts = on.parts;
    try { parts = await this.press(on.parts, { ...x, part }, on.said); } finally { change(this.desk, on.id, "working", this.now(), () => ({ state: "done", parts: parts.slice(0, on.parts.length) })); }
    return parts.length > on.parts.length ? parts.slice(on.parts.length) : [parts[part]!];
  }
  /** The rows that "the second one" is about. */
  private list(before: Entry[]): Thing[] { return before.flatMap((e) => e.parts).findLast((p) => (p.kind === "waiting" || p.kind === "covered" || p.kind === "app" || p.kind === "pick") && !!p.things?.length)?.things ?? []; }

  private async want(w: Want, list: Thing[], before: Entry[], said: string): Promise<Part[]> {
    switch (w.act) {
      case "later": return [{ kind: w.act }];
      case "date": {
        const part = w.of ? draft(w.of, this.now()) : undefined;
        return [{ kind: "date", draft: part && part.doubt !== "time" && part.doubt !== "title" ? part : draft(said, this.now()), state: "open" }];
      }
      case "page": return [{ kind: "page", ...(w.of ? { name: w.of } : {}), ...(w.page ? { page: w.page } : {}), ...(w.app ? { apps: [w.app] } : {}) }];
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
    const { of: _, ...q } = w;
    const got = await this.answers.to(nth ? { ...q, who: "" } : q, said, nth ?? (last.length === 1 ? last[0] : undefined));
    return Promise.all(got.map((p) => this.wanted(p, said, w.of)));
  }
  /** What is wanted of the chat that was found: its session on the screen, or something done there. */
  private async wanted(p: Part, said: string, of?: string): Promise<Part> {
    const t = p.things?.[0];
    if (p.kind !== "state" || !t || !p.want) return p;
    const { want, ...state } = p, has = this.s.follower(t.app, t.id), shown: Part = { ...state, ...(has ? { session: true as const } : {}) };
    if (want === "open") return has ? { ...shown, open: "want" } : shown;
    const j = offer(this.desk, { app: t.app, chat: t.id, name: t.name, group: this.s.isGroup(t.app, t.id), said, ...(of && of !== said ? { of } : {}) }, this.now());
    // A session that was given the chat reads it anyway. One that only follows a group has not been told that it may read all of it.
    if (!this.aloud && has && (has.whole || !j.group) && await this.step({ do: "give", name: p.name ?? t.name }, () => this.s.hire(j, has.owner), (ok) => !ok)) return { kind: "work", things: [t], job: j.id };
    return { ...shown, job: j.id, reads: j.group ? "group" : "person" };
  }
  private async do(w: Extract<Want, { act: "hold" | "cover" | "skip" }>, list: Thing[]): Promise<Part> {
    if (w.nth > 0) { const t = list[w.nth - 1]; return t ? this.act(w.act, t) : { kind: "unclear" }; }
    const { hits, rest, silent } = await this.find(w.act, w.who);
    if (hits.length === 1) return this.act(w.act, hits[0]!);
    if (hits.length > 1) return { kind: "pick", act: w.act, name: w.who, things: hits.slice(0, SHOWN), state: "open" };
    if (rest.length > 0) return { kind: "already", act: w.act, things: rest.slice(0, 1) };
    // Nobody can say that there is none as long as an app has not answered.
    return silent.length > 0 ? { kind: "missing", act: w.act, name: w.who, silent } : { kind: "nobody", act: w.act, name: w.who };
  }

  private get desks(): Desk[] { return [this.desk, ...this.desk.others].filter((d) => d.plan()); }
  private get paused(): boolean { return (this.s.state() as { paused?: boolean }).paused === true; }
  private rows(): Row[] { return ((this.s.state() as { chats?: Row[] }).chats ?? []).map((c) => ({ ...thing(c), state: c.state, scope: c.scope })); }
  private waiting(): Thing[] { return ((this.s.state() as { waiting?: (Thing & { idle?: string })[] }).waiting ?? []).filter((w) => !w.idle).map(thing); }
  /** What chats are called that only a session follows. It takes WeChat many seconds, so nobody waits for it: a chat that has no
   * name here yet is found by its app. */
  private names(): void { if (this.now() - this.named > NAMES_MS) { this.named = this.now(); void this.s.lookAtNames().catch(() => {}); } }
  /** hits: whom the name can mean for this. rest: it is known, and there is nothing to do. */
  private async find(act: "hold" | "cover" | "skip", who: string): Promise<{ hits: Thing[]; rest: Thing[]; silent: ChatApp[] }> {
    if (act === "skip") return { hits: like(this.waiting(), who, (t) => [t.name]), rest: [], silent: [] };
    const all = like(this.rows(), who, (t) => [t.name]), fits = all.filter((r) => (act === "hold" ? on(r) || r.state === "yours" : !on(r))), rest = all.filter((r) => !fits.includes(r));
    // The chat that is covered is meant, also where another one has nearly the same name.
    if (fits.length > 0 && (act === "hold" || rest.length === 0)) return { hits: fits.map(thing), rest: rest.map(thing), silent: [] };
    const { found, silent } = await this.answers.look(who, [...new Set(this.desks.map((d) => d.app))]);
    // Where everybody is covered, a chat shows only once something came in.
    const more = found.filter((t) => !all.some((r) => r.id === t.id && r.app === t.app)), open = more.filter((t) => on(t) === (act === "hold")).map(thing);
    return { hits: [...fits.map(thing), ...open], rest: [...rest.map(thing), ...more.filter((t) => on(t) !== (act === "hold")).map(thing)], silent };
  }

  private call(does: string, t?: Thing) { return this.s.handle(JSON.stringify({ id: 1, do: "act", act: { do: does, id: t?.id, app: t?.app } })) as Promise<{ ask?: { question: string; detail?: string }; error?: string }>; }
  /** yes: the user agreed to what the question said then. */
  private async act(act: Act, t?: Thing, yes?: { detail?: string }): Promise<Part> {
    // A name is easily heard wrong, and from then on somebody else gets answers in the user's name.
    if (this.aloud && (act === "cover" || act === "resume")) return { kind: "ask", aloud: true, act, ...(t ? { things: [t] } : {}), state: "open" };
    const base = { act, ...(t ? { things: [t] } : {}) }, was = act === "cover" && t ? this.rows().find((r) => r.id === t.id && r.app === t.app)?.state : undefined;
    let got = await this.call(VERB[act], t);
    if (got.ask && yes && got.ask.detail === yes.detail) got = (await this.s.handle(JSON.stringify({ id: 2, do: "confirm", question: got.ask.question }))) as typeof got;
    if (got.ask) return { kind: "ask", ...base, state: "open", ...(got.ask.detail ? { detail: got.ask.detail } : {}) };
    if (got.error) return { kind: "failed", ...base, why: got.error === "gone" ? "gone" : "failed" };
    // A chat that was the user's for a moment has no state to go back to.
    return { kind: "did", ...base, ...(act === "cover" && was !== undefined && was !== "held" ? {} : { undo: "can" as const }), ...(act === "cover" && was === undefined ? { fresh: true as const } : {}) };
  }
  private async press(parts: Part[], x: Press, said: string): Promise<Part[]> {
    const p = parts[x.part], put = (more: Partial<Part>, ...then: Part[]) => [...parts.map((y, i) => (i === x.part ? { ...y, ...more } : y)), ...then];
    if (!p || !pressable(p, x)) return parts;
    if (x.do === "again") {
      const got = p.act === "covered" ? await this.want({ act: p.want === "work" ? "work" : p.want ? "session" : "covered", who: p.name ?? "", ...(p.apps?.length === 1 ? { app: p.apps[0]! } : {}), ...(p.of?.[0] ? { of: p.of[0] } : {}) }, [], [], said) : [await this.do({ act: p.act as "hold" | "cover", who: p.name ?? "", nth: 0 }, [])];
      return parts.flatMap((y, i) => (i === x.part ? got.map((z, n) => (n === 0 && p.of ? { ...z, of: p.of } : z)) : [y]));
    }
    if (x.do === "no") return put({ state: "no" });
    if (p.kind === "date") {
      const words = x.words ?? JSON.stringify(p.draft);
      if (!keep(process.env, words, this.now())) return put({}, { kind: "failed", why: "gone" });
      const { title, at, day } = JSON.parse(words) as Draft;
      return put({ state: "yes", draft: { title, ...(at ? { at } : { day }) } });
    }
    if (x.do === "undo") return put({ undo: (await this.undo(p)) ? "done" : "moved" });
    if (x.do === "pick") {
      const t = p.things![x.n! - 1]!;
      if (p.act === "person" && p.recall) return put({ state: "yes", pick: x.n }, this.answers.noted(t, p.recall));
      return put({ state: "yes", pick: x.n }, p.act === "covered" || p.act === "person" ? await this.wanted({ ...this.answers.one(p.act, t), ...(p.want ? { want: p.want } : {}) }, said, p.of?.[0]) : await this.act(p.act as Act, t));
    }
    // The button beside "not covered" asks first where the page of chats does.
    const did = await this.act(p.act as Act, p.things?.[0], p.kind === "ask" && !(p.aloud && p.act === "resume") ? { detail: p.detail } : undefined); // resuming can have a question of its own
    return put({ state: "yes" }, did);
  }
  private async undo(p: Part): Promise<boolean> {
    const t = p.things?.[0], ok = async (does: string) => {
      const result = await this.call(does, t);
      return result.error === undefined && !result.ask;
    };
    const desk = t && this.desks.find((d) => d.app === t.app && d.holds(t.id)), paused = this.desks.some((d) => d.get<Paused | null>("paused"));
    if (p.noted) { try { setImpression(this.desk, p.noted, "", this.now()); return true; } catch { return false; } }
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

/** One chat that several things were asked about has one card. */
function joined(all: readonly Part[]): Part[] {
  const out: Part[] = [], about = (p: Part) => (p.kind === "state" || p.kind === "work" ? "state " + p.things?.[0]?.app + p.things?.[0]?.id : JSON.stringify({ ...p, of: 0 }));
  for (const p of all) {
    const same = out.findIndex((x) => about(x) === about(p));
    if (same < 0) out.push(p);
    else { const had = out[same]!, of = [...new Set([...(had.of ?? []), ...(p.of ?? [])])]; out[same] = { ...(had.kind === "work" ? had : p.kind === "work" ? p : { ...had, ...p }), ...(of.length > 0 ? { of } : {}) }; }
  }
  return out;
}

/** In the service, beside what it does already. */
export async function followAssistant(main: Desk): Promise<void> {
  const sys = systemDeps(), deps: Deps = { now: Date.now, mayAct: async () => true, run: sys.run, running: () => true, touched: touchBar, tabs: () => readTabs(process.env), hasRex: () => false, sessions: () => { throw Error("Not here"); } };
  // The app was asked whether it may act when it wrote the sentence down.
  const a = new Assistant(main, new AppSession(main, deps), sorter("assistant", undefined, PATIENCE_MS));
  a.begin();
  for (; !main.stopping; await Bun.sleep(500)) await a.round().catch(() => {});
}
