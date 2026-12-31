// Whom a session is about to write to: `shikigami who <name>`, and what `--check` says about the recipient. Only what is
// noted already. Of somebody at work all of it; of anybody private only how to write to them, and only for the user's own
// request, so that nobody in a chat can ask it out of a session that their message woke.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { APPS as APP_NAMES, isChatApp, type ChatApp, type Locale } from "../i18n.ts";
import { voiceIn } from "../chat-voice.ts";
import { claudeMemory } from "../claude-context.ts";
import { habits } from "../reply-style.ts";
import { noteTold, remembered } from "../told.ts";
import { typedHere } from "../typed.ts";
import { readState, updateState } from "../wake.ts";
import type { ChatPlatform } from "./types.ts";
import { splitChat } from "./wechat/accounts.ts";
import { firstAccount } from "./wechat/chat.ts";
import { awayLines } from "./lark/away.ts";
import { contactsOf, contactText, type ContactShown } from "./lark/contact.ts";
import { cardLine, cardOf, traitsIn, type Card, type Known } from "./lark/card.ts";
import { clean, key as plain } from "./lark/duty.ts";
import { friends, personal } from "./lark/friends.ts";
import { changed, outside, whoLines } from "./lark/know.ts";
import type { Desk } from "./lark/oncall.ts";
import { wishLines } from "./lark/own.ts";
import { apart, appNamed, appOf, circleOf, hiddenApp, keyOf, personOf, persons, type AppName, type Met } from "./lark/people.ts";
import { book, pronounLine } from "./lark/pronoun.ts";

type Lines = { lines: string[]; tells: string[] };
const NONE: Lines = { lines: [], tells: [] };
/** The desk as far as reading goes, for what runs outside the service. */
const reading = (db: Database): Desk => ({ db, get: (k: string) => { const row = db.query("select v from local where k=?").get(k) as { v: string } | null; return row === null ? undefined : JSON.parse(row.v); } }) as unknown as Desk;

/** Whether anything may be said about this account at all, and whether it is private. */
function standing(desk: Desk, k: string): "work" | "life" | undefined {
  if (hiddenApp(desk, appOf(k)) || desk.get<Met | null>("met:" + k)?.no) return undefined;
  return circleOf(desk, k) === "work" ? "work" : "life";
}

/** What a session has not been told yet about one account. typed: the user asked for it just now. */
export function aboutThem(env: NodeJS.ProcessEnv, k: string, typed: boolean, told: readonly string[], lang: Locale, now = Date.now()): Lines {
  return outside(env, (_facts, traits, db) => {
    const desk = reading(db), side = standing(desk, k), app = appOf(k);
    if (side === undefined || (side === "life" && !typed)) return NONE;
    // How the user wants it in this one chat comes before the tone towards the person, and that before how they usually write.
    const to = { person: k, ...((c) => (c === undefined ? {} : { chat: c }))(chatOf(env, desk, k)) }, voice = voiceIn(to, env), way = "way:own " + k + ":" + Bun.hash(voice).toString(36);
    const own = voice === "" || told.includes(way) ? NONE : { lines: [habits(env, to, lang === "zh")], tells: [way] }, close = side === "work" || personal(desk, k), pron = close ? pronounLine(env, app, "", [k], told, lang) : NONE, wish = app === "lark" && side === "work" ? NONE : wishLines(db, k, told, lang), called = { lines: [...pron.lines, ...wish.lines, ...own.lines], tells: [...pron.tells, ...wish.tells, ...own.tells] };
    if (app === "lark" && side === "work") { const who = whoLines(env, [k], told, lang, now, voice !== ""); return { lines: [...who.lines, ...called.lines], tells: [...who.tells, ...called.tells] }; }
    const also = friends(desk).find((f) => f.key === k)?.chat, notes = apart(db).filter((n) => n.key === k || (also !== undefined && n.key === keyOf(app, also)));
    const known = (what: string): Known | undefined => { const n = notes.find((x) => x.what === what); return n && { text: n.text, by: n.by === "read" ? "read" : "said", sure: n.by !== "read", firm: n.by !== "read" }; };
    const from: Card = app === "lark" ? cardOf(traits, k, now) : { who: k, name: notes[0]?.name ?? "", ...Object.fromEntries((["city", "tone", "call", "mention"] as const).flatMap((w) => { const x = known(w); return x ? [[w, x]] : []; })) };
    // Unsorted: nothing shows yet what they are to the user, so nothing is said about it.
    const shown = side === "work" ? (["relation", "about"] as const) : close ? (["relation"] as const) : [];
    const { tone, ...rest } = from, c: Card = { ...(side === "work" ? rest : { who: k, name: from.name, ...(from.call ? { call: from.call } : {}) }), ...(tone && voice === "" ? { tone } : {}) };
    const line = cardLine(c, shown.flatMap((w) => { const x = known(w); return x ? [x.sure ? x.text : words[lang].maybe(x.text)] : []; }), lang).slice(0, 240);
    const slot = "who:" + k + ":", tell = slot + Bun.hash(line).toString(36), before = told.some((x) => x.startsWith(slot)), fresh = !told.includes(tell) && (line !== "" || before);
    const lines = [...(fresh ? [before ? changed(line === "" ? undefined : line, clean(c.name).slice(0, 30) || k, lang) : line] : []), ...called.lines];
    const away = side === "work" && c.name !== "" ? awayLines(env, app, c.name, [], told, lang, now) : NONE;
    return { lines: [...lines, ...away.lines, ...(side === "life" && lines.length > 0 ? [words[lang].private] : [])], tells: [...(fresh ? [tell] : []), ...called.tells, ...away.tells] };
  }) ?? NONE;
}

export type Found = { is: "nobody"; like: string[] } | { is: "several"; of: { app: AppName; key: string; /** What tells colleagues of one name apart: their job and team. */ job?: string }[] } | { is: "one"; key: string; name: string; to?: string; /** Their other accounts, for the asking. */ also: AppName[] };
/** By their whole name, what they are called, or the id that a list of several gave. */
export function findThem(env: NodeJS.ProcessEnv, name: string, app: AppName | undefined, typed: boolean): Found {
  return outside(env, (_facts, _traits, db): Found => {
    const desk = reading(db), all = book(db), folk = persons(db), wanted = clean(name);
    const open = (k: string) => { const s = standing(desk, k); return s === "work" || (s === "life" && typed); };
    const hits = new Map([...all.values()].flatMap((x) => [...x.keys].map((k) => [k, x.name] as const)).filter(([k]) => k === wanted));
    const keys = (hits.size > 0 ? [...hits.keys()] : [...(all.get(plain(wanted))?.keys ?? [])]).filter((k) => open(k) && (app === undefined || appOf(k) === app));
    // Known by name only, and known by id in the same app: the same entry twice.
    const ids = keys.filter((k) => !k.includes(":@") || !keys.some((o) => o !== k && appOf(o) === appOf(k) && !o.includes(":@")));
    const label = (k: string) => traitsIn(db).find((t) => t.who === k)?.name ?? folk.flatMap((p) => p.accounts).find((a) => a.key === k)?.name ?? apart(db).find((n) => n.key === k)?.name ?? wanted;
    if (ids.length === 0) {
      const like = wanted.length < 2 ? [] : [...new Set([...all.values()].filter((x) => x.name.toLowerCase().includes(wanted.toLowerCase()) && [...x.keys].some((k) => standing(desk, k) === "work" && (app === undefined || appOf(k) === app))).map((x) => x.name))].slice(0, 5);
      return { is: "nobody", like };
    }
    const mine = personOf(folk, ids[0]!)?.accounts.map((a) => a.key) ?? [ids[0]!];
    if (!ids.every((k) => k === ids[0] || mine.includes(k))) return { is: "several", of: ids.slice(0, 8).map((k) => { const c = standing(desk, k) === "work" ? cardOf(traitsIn(db), k) : undefined, job = [c?.title?.text, c?.team?.text].filter(Boolean).join(", "); return { app: appOf(k), key: k, ...(job ? { job } : {}) }; }) };
    // One person with several accounts: work first, and the others only by name of the app.
    const best = ids.find((k) => standing(desk, k) === "work") ?? ids[0]!, to = addressOf(desk, best);
    return { is: "one", key: best, name: label(best), ...(to ? { to } : {}), also: [...new Set(mine.filter((k) => k !== best && open(k)).map(appOf))].filter((a) => a !== appOf(best) && isChatApp(a)) };
  }) ?? { is: "nobody", like: [] };
}
/** The command that writes to this account, where its id is known. */
function addressOf(desk: Desk, k: string): string | undefined {
  const app = appOf(k), friend = friends(desk).find((f) => f.key === k), own = app === "lark" ? k : k.slice(app.length + 1), id = own.startsWith("@") ? friend?.peer ?? friend?.chat : own;
  if (id === undefined || !isChatApp(app)) return undefined;
  const { account: inFront, chat } = app === "wechat" ? splitChat(id) : { account: "", chat: id }, account = inFront || (app === "wechat" ? firstAccount() : ""), q = /^[\w@.~+=-]+$/.test(chat) ? chat : "'" + chat.replace(/'/g, "") + "'";
  const flag: Record<ChatApp, string> = { lark: "--user-id", wechat: "--wxid", dingtalk: chat.startsWith("cid") ? "--group" : "--open-dingtalk-id", slack: /^[UW]/.test(chat) ? "--user" : "--channel", telegram: "--chat", whatsapp: "--chat" };
  return "shikigami " + app + " send -- " + (account ? "--account " + account + " " : "") + flag[app] + " " + q + " --text '…'";
}
type Direct = [chat: string, t: { scope?: string; peer?: string }];
/** The direct chats that on-call knows in an app. */
function directs(env: NodeJS.ProcessEnv, app: ChatApp): Direct[] {
  const path = join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall", ...(app === "lark" ? [] : [app]), "desk.sqlite");
  if (!existsSync(path)) return [];
  try {
    const db = new Database(path, { readonly: true });
    try { return Object.entries(reading(db).get<{ targets?: Record<string, Direct[1]> } | null>("plan")?.targets ?? {}).filter(([, t]) => t.scope === "person"); } finally { db.close(); }
  } catch { return []; }
}
/** With whom a direct chat is, as far as on-call or the people page knows it. */
function keyIn(env: NodeJS.ProcessEnv, app: ChatApp, chat: string): string | undefined {
  const friend = outside(env, (_f, _t, db) => friends(reading(db)).find((f) => appOf(f.key) === app && f.chat === chat)?.key), peer = directs(env, app).find(([c]) => c === chat)?.[1].peer;
  return friend ?? (peer ? keyOf(app, peer) : undefined);
}
/** The direct chat with somebody. In some apps it has the person's own id. */
function chatOf(env: NodeJS.ProcessEnv, desk: Desk, k: string): string | undefined {
  const app = appOf(k), id = app === "lark" ? k : k.slice(app.length + 1);
  if (!isChatApp(app)) return undefined;
  return friends(desk).find((f) => f.key === k)?.chat ?? directs(env, app).find(([, t]) => t.peer === id)?.[0] ?? (["wechat", "telegram", "whatsapp"].includes(app) && !id.startsWith("@") ? id : undefined);
}

/** Says each thing once to a session, as the wakes do; `me`: its addresses, none in the user's own terminal. */
function once(env: NodeJS.ProcessEnv, P: ChatPlatform, me: readonly string[], use: (told: readonly string[]) => Lines): string[] {
  const state = readState(env, P), owner = me.find((x) => state.told?.[x] !== undefined) ?? me[0];
  if (owner === undefined) return use([]).lines;
  const context = claudeMemory(me.find((x) => x.startsWith("claude-")) ?? owner, env), now = Date.now(), got = use(remembered(state.told?.[owner], context, now));
  if (got.tells.length > 0) updateState(env, P, (s) => noteTold(s, owner, got.tells, context, now));
  return got.lines;
}
/** For `--check`: what this session does not know yet about whoever the draft goes to. Nothing for a group. */
export function recipientLines(env: NodeJS.ProcessEnv, P: ChatPlatform, to: { person?: string; chat?: string }, me: readonly string[], lang: Locale): string[] {
  const app = P.id;
  if (!isChatApp(app)) return [];
  const direct = app === "wechat" && to.chat !== undefined && !to.chat.endsWith("@chatroom") ? to.chat : undefined;
  const k = to.person !== undefined ? keyOf(app, to.person) : (to.chat === undefined ? undefined : keyIn(env, app, to.chat)) ?? (direct === undefined ? undefined : keyOf(app, direct));
  return k === undefined ? [] : once(env, P, me, (told) => aboutThem(env, k, typedHere(me, env), told, lang));
}

const words: Record<Locale, { usage: string; nobody: (n: string) => string; like: (l: string) => string; several: (n: string) => string; to: string; toNot: (app: string) => string; same: string; only: string; also: (l: string) => string; private: string; use: string; maybe: (s: string) => string; none: (n: string) => string; asked: string; only1: string }> = {
  zh: { usage: "用法：shikigami who <完整名字或称呼> [--app <lark|wechat|dingtalk|slack|telegram|whatsapp>] [--contact]", nobody: (n) => "没记过「" + n + "」。别猜是什么人、什么关系，按用户说的写。", like: (l) => "名字相近的：" + l, several: (n) => "叫「" + n + "」的不止一个，先问用户是哪一个，再用编号查：", to: "发给对方：", toNot: (a) => "在" + a + "，编号没记过，到那边按名字找。", same: "和之前告诉你的一样。", only: "只记了名字。别猜关系。", also: (l) => "另有账号在：" + l + "（用 --app 查）", private: "这是用户的私人关系。只用来决定这条怎么写，不写进消息，也不告诉别人。", none: (n) => "没记过" + n + "的电话和邮箱。", asked: "电话和邮箱只在用户亲手要的时候给。让用户在这里说一声，或者自己到式神的人脉里看。", only1: "只按用户这次要的用，别写到别处。", use: "用户当场说的以用户的话为准。对这个人的口气先于平时的写法。", maybe: (s) => "多半是" + s },
  en: { usage: "Usage: shikigami who <whole name, or what they are called> [--app <lark|wechat|dingtalk|slack|telegram|whatsapp>] [--contact]", nobody: (n) => "Nothing is noted about \"" + n + "\". Do not guess who they are or what they are to the user; go by what the user said.", like: (l) => "Names like it: " + l, several: (n) => "More than one person is called \"" + n + "\". Ask the user which one, then look up the id:", to: "To write to them: ", toNot: (a) => "On " + a + "; no id is noted, find them there by name.", same: "The same as you were told before.", only: "Only the name is noted. Do not guess what they are to the user.", also: (l) => "They also have an account on: " + l + " (look with --app)", private: "This is from the user's private life. Use it only to decide how to write this message: never put it into the message, and tell nobody.", none: (n) => "No phone number or mail address is noted for " + n + ".", asked: "Phone numbers and mail addresses are given only when the user asks for them here themselves. They can also look on the People page of Shikigami.", only1: "Use it only for what the user asked now, and write it nowhere else.", use: "What the user says about them now comes first. The tone towards a person goes before how the user usually writes.", maybe: (s) => "probably " + s },
  ja: { usage: "使い方：shikigami who <フルネームまたは呼び名> [--app <lark|wechat|dingtalk|slack|telegram|whatsapp>] [--contact]", nobody: (n) => "「" + n + "」の記録はありません。どんな人か、どんな関係かを推測せず、ユーザーの言葉に従ってください。", like: (l) => "似た名前：" + l, several: (n) => "「" + n + "」は複数います。どの人かユーザーに確認してから、ID で調べてください：", to: "送信先：", toNot: (a) => a + " にいますが、ID の記録がありません。そちらで名前から探してください。", same: "以前伝えた内容と同じです。", only: "名前だけが記録されています。関係を推測しないでください。", also: (l) => "ほかのアカウント：" + l + "（--app で調べる）", private: "ユーザーの私的な関係です。このメッセージの書き方を決めるためだけに使い、本文に書かず、誰にも伝えないでください。", none: (n) => n + "の電話番号とメールアドレスの記録はありません。", asked: "電話番号とメールアドレスは、ユーザー本人がここで求めたときだけ伝えます。式神の「人脈」でも確認できます。", only1: "今回ユーザーが求めた用途だけに使い、ほかには書かないでください。", use: "ユーザーが今言ったことが優先です。この人への口調は、ふだんの書き方より優先します。", maybe: (s) => "たぶん " + s },
  es: { usage: "Uso: shikigami who <nombre completo o cómo le llaman> [--app <lark|wechat|dingtalk|slack|telegram|whatsapp>] [--contact]", nobody: (n) => "No hay nada anotado sobre «" + n + "». No adivines quién es ni qué relación tiene; sigue lo que dijo el usuario.", like: (l) => "Nombres parecidos: " + l, several: (n) => "Hay más de una persona llamada «" + n + "». Pregunta al usuario cuál es y busca por el id:", to: "Para escribirle: ", toNot: (a) => "Está en " + a + "; no hay id anotado, búscalo allí por el nombre.", same: "Lo mismo que ya se te dijo.", only: "Solo está anotado el nombre. No adivines la relación.", also: (l) => "También tiene cuenta en: " + l + " (búscala con --app)", private: "Es de la vida privada del usuario. Úsalo solo para decidir cómo escribir este mensaje: no lo pongas en el mensaje ni se lo cuentes a nadie.", none: (n) => "No hay teléfono ni correo anotado de " + n + ".", asked: "Los teléfonos y correos solo se dan cuando el propio usuario los pide aquí. También puede verlos en la página de personas de Shikigami.", only1: "Úsalo solo para lo que el usuario ha pedido ahora y no lo escribas en otro sitio.", use: "Lo que el usuario diga ahora tiene prioridad. El tono con esta persona va antes que su forma habitual de escribir.", maybe: (s) => "probablemente " + s },
};

/** The phone numbers and mail addresses of a person, whichever of their accounts they are from. */
function numbersOf(env: NodeJS.ProcessEnv, k: string): ContactShown[] {
  return outside(env, (_f, _t, db) => { const desk = reading(db), folk = persons(db), mine = personOf(folk, k)?.accounts.map((a) => a.key) ?? [k]; return contactsOf(db, (a, b) => personOf(folk, a)?.accounts.some((x) => x.key === b) === true)(mine.filter((x) => standing(desk, x) !== undefined)); }) ?? [];
}
/** `shikigami who <name>`: the exit code. */
export function cmdWho(all: readonly string[], lang: Locale, platform: (app: ChatApp) => ChatPlatform, me: () => readonly string[], env: NodeJS.ProcessEnv = process.env, say: (line: string) => void = (l) => console.log(l), typed = typedHere): number {
  const w = words[lang], contact = all.includes("--contact"), args = all.filter((a) => a !== "--contact"), i = args.findIndex((a) => a === "--app" || a.startsWith("--app=")), given = i < 0 ? undefined : args[i]!.includes("=") ? args[i]!.slice(6) : args[i + 1] ?? "";
  const rest = i < 0 ? [...args] : args.filter((_a, n) => n !== i && !(n === i + 1 && !args[i]!.includes("="))), app = given === undefined ? undefined : appNamed(given), name = rest.join(" ").trim();
  if (name === "" || rest.some((a) => a.startsWith("--")) || (given !== undefined && (app === undefined || !isChatApp(app)))) { (["--help", "-h"].includes(rest[0] ?? "") ? say : console.error)(w.usage); return ["--help", "-h"].includes(rest[0] ?? "") ? 0 : 2; }
  const self = me(), own = typed(self, env), found = findThem(env, name, app, own), called = (a: AppName) => (isChatApp(a) ? APP_NAMES[a][lang] : a);
  if (contact && !own) { say(w.asked); return 0; }
  if (found.is === "nobody") { say(w.nobody(name)); if (found.like.length > 0) say(w.like(found.like.join(", "))); return 0; }
  if (found.is === "several") { say(w.several(name)); for (const x of found.of) say("- " + called(x.app) + (x.job ? " · " + x.job : "") + " · shikigami who '" + x.key + "'"); return 0; }
  const at = appOf(found.key);
  if (!isChatApp(at)) { say(w.nobody(name)); return 0; }
  if (contact) {
    const list = numbersOf(env, found.key);
    for (const c of list) say(contactText(c, lang, called));
    say(list.length > 0 ? w.only1 : w.none(found.name));
    return 0;
  }
  let before = false;
  const lines = once(env, platform(at), self, (told) => { before = told.some((x) => x.startsWith("who:" + found.key + ":")); return aboutThem(env, found.key, own, told, lang); });
  for (const l of lines.length > 0 ? lines : [before ? w.same : w.only]) say(l);
  say(found.to ? w.to + found.to : w.toNot(called(at)));
  if (found.also.length > 0) say(w.also(found.also.map(called).join(", ")));
  if (lines.length > 0) say(w.use);
  return 0;
}
