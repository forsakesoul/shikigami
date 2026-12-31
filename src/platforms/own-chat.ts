// Away from the Mac without Lark: what waits for the user goes to their own chat in an app they use, and their answer
// there counts. One answer is for one request. Lark has its own way for this (lark/oncall-ask.ts, lark/notify.ts).
import { randomUUID } from "node:crypto";
import { APPS, localeOf, type ChatApp, type Locale } from "../i18n.ts";
import { unmark } from "../mark.ts";
import { canWait } from "../wake.ts";
import { byMessage } from "./lark/followup.ts";
import { language } from "./lark/oncall-view.ts";
import { intent, type Follow } from "./lark/oncall-policy.ts";
import { NotSent } from "./lark/oncall-api.ts";
import { all, decide, marks, noticeText, openAsks, proposeLeave, save, type Ask } from "./lark/oncall-ask.ts";
import { isGrave } from "./lark/oncall-delegate.ts";
import { welcome } from "./lark/leave-back.ts";
import { endOwn, leaveNow, ownSaid, planAlone, setText, ten, words as leaveWords, type Said } from "./lark/own-leave.ts";
import { amend, asleep, awayOn, choice, notices, pastLark, toSelf, type Notice } from "./lark/notify.ts";
import { lostPhone, lostSaid, lostWords } from "./lark/oncall-phone.ts";
import { withoutIds } from "./lark/no-ids.ts";
import type { Desk } from "./lark/oncall.ts";
import { wroteHere } from "./oncall-gate.ts";

export interface OwnWord { id: string; at: number; text: string }
/** The user's chat with themselves in one app. */
export interface OwnChat {
  /** NotSent: it certainly did not go out. After any other error it may have. */
  send(text: string, id: string): Promise<void>;
  /** What the user wrote there since then, without what any program sent there in their name. Missing where that cannot be told apart: then nothing there counts. */
  read?(since: number): Promise<OwnWord[]>;
}
/** A desk that can say where that is; null: the app cannot write to the user. */
export type WithOwn = { own(): Promise<OwnChat | null>; /** Do words there count as the user's? Only where nothing a session can do looks the same. Such an app is taken first. */ readonly hears: boolean };
type Side = Exclude<ChatApp, "lark">;

const MAC_MS = 5 * 60_000, BETWEEN_MS = 10 * 60_000, AGAIN_MS = 60_000, TRIES = 5, AT_ONCE = 5, OLD_MS = 12 * 3_600_000, READ_MS = 15_000, NOTES_MS = 60_000, NOTES_BACK_MS = 60 * 60_000, HEARD = 100;

/** Where the user answers what a reply in a chat cannot settle. The app that can do it is there on a Mac only; the command is everywhere. */
export const answerPlace = (os: NodeJS.Platform): Record<Locale, string> => os === "darwin"
  ? { zh: "在 Mac 或手机的式神 App 里", en: "in the Shikigami app on the Mac or the phone", ja: "Mac かスマホの式神アプリで", es: "en la app Shikigami del Mac o del teléfono" }
  : { zh: "在电脑的终端里运行 shikigami oncall answer 来", en: "in a terminal on your computer, with shikigami oncall answer", ja: "パソコンのターミナルで shikigami oncall answer を実行して", es: "en un terminal de tu ordenador, con shikigami oncall answer" };
const PLACE = answerPlace(process.platform);

const words: Record<Locale, { title: (n: number) => string; how: (n: number) => string; many: string; app: string; only: string; yes: (n: number) => string; no: (n: number) => string; said: (n: number) => string; which: (n: string) => string; gone: (n: number) => string; there: (n: number) => string }> = {
  zh: { title: (n) => (n === 1 ? "🙋 有件事等你决定" : "🙋 有 " + n + " 件事等你决定"), how: (n) => "回「同意 #" + n + "」或「不同意 #" + n + "」。想说别的，就回「#" + n + " 你的话」。", many: "一次答一件，带上编号，比如「同意 #1」。想说别的，就回「#1 你的话」。", app: "这件要" + PLACE.zh + "答，在这里回不算。", only: "请" + PLACE.zh + "答，在这里回不算。",
    yes: (n) => "好，#" + n + " 同意了。", no: (n) => "好，#" + n + " 不做。", said: (n) => "好，#" + n + " 你的话已经转给会话。", which: (n) => "有几件在等你，说的是哪一件？请带上编号：" + n, gone: (n) => "#" + n + " 已经有结果了，或者没有这个编号。", there: (n) => "#" + n + " 要" + PLACE.zh + "答，在这里回不算。" },
  en: { title: (n) => (n === 1 ? "🙋 One thing waits for your decision" : "🙋 " + n + " things wait for your decision"), how: (n) => "Reply “yes #" + n + "” or “no #" + n + "”. To say something else: “#" + n + " your words”.", many: "Answer one at a time, with its number, such as “yes #1”. To say something else: “#1 your words”.", app: "Decide this one " + PLACE.en + ". A reply here does not count.", only: "Please answer " + PLACE.en + ". Replies here do not count.",
    yes: (n) => "OK, #" + n + " is agreed.", no: (n) => "OK, #" + n + " will not be done.", said: (n) => "OK, the session gets your words on #" + n + ".", which: (n) => "Several things wait for you. Which one is it? Please add the number: " + n, gone: (n) => "#" + n + " is already settled, or there is no such number.", there: (n) => "Decide #" + n + " " + PLACE.en + ". A reply here does not count." },
  ja: { title: (n) => "🙋 判断待ちが " + n + " 件あります", how: (n) => "「承認 #" + n + "」か「却下 #" + n + "」と返信してください。ほかに伝えたいことは「#" + n + " 内容」で返信できます。", many: "1 件ずつ番号を付けて答えてください（例:「承認 #1」）。ほかに伝えたいことは「#1 内容」で返信できます。", app: "この件は " + PLACE.ja + "答えてください。ここへの返信は無効です。", only: PLACE.ja + "答えてください。ここへの返信は無効です。",
    yes: (n) => "#" + n + " を承認しました。", no: (n) => "#" + n + " は実行しません。", said: (n) => "#" + n + " の内容をセッションに伝えます。", which: (n) => "判断待ちが複数あります。どの件か、番号を付けてください: " + n, gone: (n) => "#" + n + " はすでに決まったか、その番号はありません。", there: (n) => "#" + n + " は " + PLACE.ja + "答えてください。ここへの返信は無効です。" },
  es: { title: (n) => (n === 1 ? "🙋 Una cosa espera tu decisión" : "🙋 " + n + " cosas esperan tu decisión"), how: (n) => "Responde «sí #" + n + "» o «no #" + n + "». Para decir otra cosa: «#" + n + " tus palabras».", many: "Responde de una en una, con su número, por ejemplo «sí #1». Para decir otra cosa: «#1 tus palabras».", app: "Esta se decide " + PLACE.es + ". Una respuesta aquí no cuenta.", only: "Responde " + PLACE.es + ". Aquí no cuentan tus respuestas.",
    yes: (n) => "Vale, #" + n + " aceptada.", no: (n) => "Vale, #" + n + " no se hará.", said: (n) => "Vale, la sesión recibe lo que dices de #" + n + ".", which: (n) => "Hay varias cosas esperando. ¿Cuál es? Añade el número: " + n, gone: (n) => "#" + n + " ya está decidida o no existe.", there: (n) => "#" + n + " se decide " + PLACE.es + ". Una respuesta aquí no cuenta." },
};

const YES = "同意|批准|可以|yes|ok|agree|承認|sí|si|acepto", NO = "不同意|不批准|不可以|不行|拒绝|no|refuse|却下|rechazo";
const FRONT = new RegExp("^(?:(" + YES + ")|(" + NO + "))(?:\\s*#\\s*(\\d{1,4})|\\s+(\\d{1,4}))?$", "iu"), BACK = new RegExp("^#\\s*(\\d{1,4})\\s*(?:(" + YES + ")|(" + NO + "))$", "iu");
/** An answer, or undefined for whatever else the user notes there. A number alone is none. */
export function answerIn(text: string): { state: "yes" | "no" | "words"; n?: number; said?: string } | undefined {
  const t = text.normalize("NFKC").trim().replace(/[。.!！~]+$/u, "").trim(), a = FRONT.exec(t), b = BACK.exec(t);
  if (a) { const n = a[3] ?? a[4]; return { state: a[1] ? "yes" : "no", ...(n === undefined ? {} : { n: Number(n) }) }; }
  if (b) return { state: b[2] ? "yes" : "no", n: Number(b[1]) };
  const c = /^#\s*(\d{1,4})[\s:,，：]+(\S[\s\S]*)$/u.exec(text.normalize("NFKC").trim());
  return c ? { state: "words", n: Number(c[1]), said: c[2]!.trim().slice(0, 1000) } : undefined;
}
/** May a few words in a chat settle it? Not what is risky or cannot be undone, not what changes a setting, and not
 * the start of a program: the chat does not show all of its task. */
export const answerable = (a: Ask): boolean =>
  !(a.site || a.phone || a.leave || a.inbound || a.mandate || a.final || a.left || a.blocked || a.widen || a.reply || a.to || a.run_for) && !isGrave(a.text) && !(a.short !== undefined && isGrave(a.short));

/** Does the user use this app with on-call? An app that only stands there is left alone. */
const used = (d: Desk): boolean => { const p = d.plan() as ReturnType<Desk["plan"]> | undefined; return !!p && (p.allSince > 0 || Object.keys(p.targets).length > 0 || p.excluded.length > 0 || d.rooms().length > 0); };
const ownOf = async (d: Desk): Promise<OwnChat | null> => {
  const own = d as Desk & Partial<WithOwn>, chat = (await own.own?.().catch(() => null)) ?? null;
  return chat && !own.hears ? { send: chat.send } : chat;
};
/** The apps in use, those first where the user can answer. */
const inUse = (main: Desk): Desk[] => main.others.filter(used).sort((a, b) => Number((b as Desk & Partial<WithOwn>).hears === true) - Number((a as Desk & Partial<WithOwn>).hears === true));
/** The first of them that works and can write to the user. */
async function place(main: Desk): Promise<{ desk: Desk; chat: OwnChat } | undefined> {
  for (const desk of inUse(main)) {
    if (desk.get("error")) continue;
    const chat = await ownOf(desk);
    if (chat) return { desk, chat: { ...chat, send: (text, id) => chat.send(withoutIds(main, text), id) } };
  }
  return undefined;
}
/** Which app that is, for the settings. Asks nothing over the network. */
export const ownApp = (main: Desk): Side | undefined => (main.plan() ? undefined : inUse(main).find((d) => typeof (d as Desk & Partial<WithOwn>).own === "function")?.app as Side | undefined);

/** To the user's own chat, in Lark or else in the app they use. The app it went to; undefined: nowhere to send it. */
export async function toUser(main: Desk, text: string, id: string = randomUUID()): Promise<ChatApp | undefined> {
  if (main.plan()) return (await toSelf(main, text, id)) === undefined ? undefined : "lark";
  const to = await place(main);
  if (!to) return undefined;
  await to.chat.send(text, id);
  return to.desk.app;
}
/** What the user wrote to themselves in the app they use, without what sessions wrote there. Undefined: it cannot be read. */
export async function userWords(main: Desk, since: number): Promise<OwnWord[] | undefined> {
  const to = await place(main);
  return to?.chat.read ? sift(to.desk, await to.chat.read(since)) : undefined;
}
const sift = (d: Desk, said: OwnWord[]): OwnWord[] => said.filter((m) => unmark(m.text) === m.text && !wroteHere(process.env, d.app, m.text)).sort((a, b) => a.at - b.at);

const lang = (main: Desk): Locale => localeOf(main.get("locale"));
/** One look of the service. */
export async function ownRound(main: Desk, at = Date.now()): Promise<void> {
  if (!main.isSetUp() || main.others.length === 0) return;
  // Lark has its own way. Only what broke and did not get through there, perhaps because Lark itself is signed out, goes here.
  if (main.plan()) { if (awayOn(main) && !asleep(at, main)) await faults(main, at, pastLark); return; }
  await hear(main, at).catch(() => {}); // next look
  await leaveTold(main, at).catch(() => {});
  if (!awayOn(main) || asleep(at, main)) return;
  await put(main, at);
  await summed(main, at);
  await faults(main, at);
}
/** The summary of nine and twenty-one (lark/oncall-mandate.ts), unless they are at the Mac, which shows it. */
async function summed(main: Desk, at: number): Promise<void> {
  const x = main.get<{ text: string; at: number } | null>("digest-own");
  if (!x) return;
  main.set("digest-own", null); // before it goes out: never twice
  if (at - x.at > OLD_MS || (await main.present().catch(() => false))) return;
  try { await toUser(main, x.text); } catch (e) { if (e instanceof NotSent) main.set("digest-own", x); }
}

/** Their own leave: that it holds, and at nine that it is over. */
async function leaveTold(main: Desk, at: number): Promise<void> {
  for (const a of all(main)) if (a.leave && !a.back && (a.state === "yes" || a.state === "no")) {
    save(main, { ...a, back: true });
    if (a.state === "yes") await toUser(main, setText(a.leave, lang(main), false)).catch(() => {});
  }
  await welcome(main, at, (text) => toUser(main, text));
}
/** A sentence about their own leave, as in the Lark chat with oneself: a card to agree to in the app, or that they are back. */
async function leaveSaid(main: Desk, app: Side, said: Said, say: (text: string) => Promise<unknown>, at: number): Promise<void> {
  const l = lang(main), w = leaveWords[l];
  if ("back" in said) { if (endOwn(main, at)) await say(w.back.trim()); return; }
  if ("unclear" in said) { await say(w.unclear(said.unclear)); return; }
  const p = planAlone(said, l);
  if (typeof p === "string") { await say(p); return; }
  let a: Ask;
  try { a = await proposeLeave(main, p, undefined, at); } catch (e) { await say(e instanceof Error ? e.message : String(e)); return; }
  const n = ((main.get<number>("own-n") ?? 0) % 9999) + 1;
  main.set("own-n", n);
  const now = main.get<Ask>("ask:" + a.id)!;
  if (now.state !== "open") return;
  save(main, { ...now, own: { app, n, at, there: true } }); // it is said here, and not once more
  await say(["【#" + n + "】" + a.text, "", words[l].app].join("\n"));
}

/** Puts to them what nobody answered at the Mac. */
async function put(main: Desk, at: number): Promise<void> {
  // On leave they are asked once a day, about all that came since.
  const off = leaveNow(main, at) !== undefined, waits = openAsks(main).filter((a) => !a.own && !a.calm && !a.to && a.later === undefined && (off ? a.leave !== undefined || (at >= ten(at) && a.at < ten(at)) : at - Math.max(a.at, a.again ?? 0) < OLD_MS));
  if (waits.length === 0 || at - (main.get<number>("own-tried") ?? 0) < AGAIN_MS) return;
  // One message for what comes in a short time.
  if (at - (main.get<number>("own-at") ?? 0) < BETWEEN_MS && openAsks(main).some((a) => a.own)) return;
  const here = await main.present().catch(() => false), due = waits.filter((a) => !here || at - Math.max(a.at, a.again ?? 0) >= MAC_MS).slice(0, AT_ONCE);
  if (due.length === 0) return;
  const to = await place(main);
  if (!to) return;
  main.set("own-tried", at);
  const l = lang(main), w = words[l], app = to.desk.app as Side, reads = to.chat.read !== undefined;
  let n = main.get<number>("own-n") ?? 0;
  const list = due.map((a) => ({ a, n: (n = (n % 9999) + 1), here: reads && answerable(a) }));
  main.set("own-n", n);
  const one = ({ a, n, here }: typeof list[number]) => { const t = noticeText(a, a.owner, l); return ["【#" + n + "】" + (a.phone ? t.title + "\n" + t.text : a.owner + "\n" + a.text), ...marks(a, l), ...(reads && !here ? [w.app] : [])].join("\n"); };
  const can = list.filter((x) => x.here), how = !reads ? w.only : can.length === 0 ? "" : list.length === 1 ? w.how(can[0]!.n) : w.many;
  const set = (own: (x: typeof list[number]) => Ask["own"]) => main.db.transaction(() => { for (const x of list) { const now = main.get<Ask | null>("ask:" + x.a.id); if (now) save(main, { ...now, own: own(x) }); } }).immediate();
  // Noted before it goes out: an answer may be there before the send returns, and nothing goes out twice after a restart.
  set((x) => ({ app, n: x.n, at, ...(x.here ? {} : { there: true }) }));
  try { await to.chat.send([w.title(list.length), "", list.map(one).join("\n\n"), ...(how ? ["", how] : [])].join("\n"), randomUUID()); main.set("own-at", at); main.set("own-fails", 0); }
  catch (e) {
    if (!(e instanceof NotSent)) { main.set("own-at", at); return; } // it may be there
    const fails = (main.get<number>("own-fails") ?? 0) + 1;
    main.set("own-fails", fails);
    if (fails < TRIES) set(() => undefined);
    else main.set("own-fails", 0); // the Mac still has it
  }
}

/** "Shikigami, ask … tomorrow at nine". Besides answers only this and the user's own leave are taken from there. */
function wanted(text: string): Follow | undefined { try { const x = intent(text); return x.action === "follow" ? x : undefined; } catch { return undefined; } }
/** Reads their answers, and what they ask for there. An answer is for one request; where that is not clear they are asked which. */
async function hear(main: Desk, at: number): Promise<void> {
  const sent = all(main).filter((a) => a.own), open = sent.filter((a) => a.state === "open" && !a.own!.there);
  const last = main.get<number>("own-read") ?? 0, usual = ownApp(main);
  if (at - last < READ_MS || (at - last < NOTES_MS && (open.length === 0 || canWait(at, Math.max(...open.map((a) => a.own!.at)), last)))) return;
  main.set("own-read", at);
  const l = lang(main), w = words[l];
  for (const [app, asks] of new Map([...(usual ? [[usual, []] as [ChatApp, Ask[]]] : []), ...open.map((a) => [a.own!.app, open.filter((b) => b.own!.app === a.own!.app)] as [ChatApp, Ask[]])])) {
    const begun = main.get<number>("own-notes:" + app) ?? at;
    main.set("own-notes:" + app, begun);
    const desk = main.others.find((d) => d.app === app), chat = desk && !desk.get("error") ? await ownOf(desk) : null;
    if (!desk || !chat?.read) continue;
    const mine = sent.filter((a) => a.own!.app === app), from = Math.min(...asks.map((a) => a.own!.at), Math.max(begun, at - NOTES_BACK_MS));
    for (const m of sift(desk, await chat.read(from))) {
      const heard = main.get<string[]>("own-heard") ?? [], key = app + ":" + m.id, x = answerIn(m.text);
      const wish = x === undefined && m.at >= begun && /^(?:式神|shikigami)[\s,，:：]/i.test(m.text) ? wanted(m.text) : undefined;
      const off = x === undefined && !wish && m.at >= begun ? ownSaid(m.text, m.at) : undefined;
      const lost = x === undefined && m.at >= begun && lostSaid(m.text);
      if ((!x && !wish && !off && !lost) || heard.includes(key)) continue;
      main.set("own-heard", [...heard, key].slice(-HEARD)); // before it counts: never twice
      if (wish) { const text = await byMessage(main, wish, language(m.text), at).catch(() => undefined); if (text) await chat.send(text, randomUUID()).catch(() => {}); }
      if (lost) { lostPhone(main, at); await chat.send(lostWords[language(m.text)], randomUUID()).catch(() => {}); continue; }
      if (off) await leaveSaid(main, desk.app as Side, off, (text) => chat.send(text, randomUUID()).catch(() => {}), at);
      if (!x) continue;
      // As it stood when they wrote. Some apps only know whole seconds.
      const asked = mine.filter((a) => Math.floor(a.own!.at / 1000) * 1000 <= m.at), stood = asked.filter((a) => { const now = main.get<Ask>("ask:" + a.id)!; return now.state === "open" || (now.decided ?? 0) > m.at; });
      const say = (text: string) => chat.send(text, randomUUID()).catch(() => {}); // the app shows it too
      const a = x.n === undefined ? (stood.length === 1 ? stood[0] : undefined) : asked.find((y) => y.own!.n === x.n);
      if (!a) {
        if (x.n !== undefined) await say(w.gone(x.n));
        else if (stood.length > 1) await say(w.which(stood.map((y) => "#" + y.own!.n).join(" ")));
        continue; // nothing waited: a note of their own
      }
      const n = a.own!.n;
      if (a.own!.there || !answerable(a)) await say(w.there(n));
      else if (!decide(main, a.id, x.state, "chat", x.said, at)) await say(w.gone(n));
      else await say(w[x.state === "words" ? "said" : x.state](n));
    }
  }
}

/** What broke and nobody saw at the Mac. Once each. */
async function faults(main: Desk, at: number, which: (n: Notice) => boolean = () => true): Promise<void> {
  const some = notices(main).filter((n) => n.tier === "fault" && which(n) && !n.over && !n.seen && !n.larked && at - n.at < OLD_MS && (n.tries ?? 0) < TRIES && at - (n.tried ?? 0) >= AGAIN_MS);
  if (some.length === 0 || choice(main).fault === "off") return;
  const here = await main.present().catch(() => false);
  for (const n of some) {
    if (here && at - (n.shown ?? n.at) < MAC_MS) continue;
    const to = await place(main);
    if (!to) return;
    amend(main, n.id, { tries: (n.tries ?? 0) + 1, tried: at });
    try { await to.chat.send(n.text, randomUUID()); } catch (e) { if (e instanceof NotSent) continue; }
    amend(main, n.id, { larked: at });
  }
}

/** For the settings: where it goes, by the name the user knows. */
export const ownName = (main: Desk): string | undefined => { const a = ownApp(main); return a && APPS[a][lang(main)]; };
