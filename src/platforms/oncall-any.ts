// `shikigami oncall …` for everybody, whatever chat app they use. Where Lark is not connected, a command goes to the app
// that is. And what somebody needs who has no window to click in: pausing, going on, and answering in a terminal.
import { APPS, type ChatApp, type Locale } from "../i18n.ts";
import type { Desk } from "./lark/oncall.ts";
import { answerIn } from "./own-chat.ts";
import { suggestions } from "./side-deputy.ts";
import { decide, marks, openAsks, toChat, type Ask } from "./lark/oncall-ask.ts";
import { larkCliPath } from "./lark/chat.ts";
import { pausable, perform, type Paused } from "./lark/oncall-controls.ts";
import type { intent, Target } from "./lark/oncall-policy.ts";
import { WORD_MS } from "./lark/unpause.ts";

type Side = Exclude<ChatApp, "lark">;
type Session = (explicit?: string) => string;
type Intent = ReturnType<typeof intent>;
/** The on-call command of each app. */
const COMMAND: Record<Side, () => Promise<(args: string[], session?: Session) => Promise<void>>> = {
  wechat: async () => (await import("./oncall-wechat.ts")).wechatOncall,
  dingtalk: async () => (await import("./oncall-dingtalk.ts")).dingtalkOncall,
  slack: async () => (await import("./oncall-slack.ts")).slackOncall,
  telegram: async () => (await import("./oncall-telegram.ts")).telegramOncall,
  whatsapp: async () => (await import("./oncall-whatsapp.ts")).whatsappOncall,
};
/** What to do for each app, in a few words. Undefined where it does not run. */
const CONNECT: Record<ChatApp, (l: Locale, os: NodeJS.Platform) => string | undefined> = {
  slack: () => "shikigami slack connect",
  telegram: () => "shikigami telegram connect",
  whatsapp: (_, os) => (os === "win32" ? undefined : "shikigami whatsapp connect"),
  dingtalk: (l, os) => (os !== "win32" ? "shikigami dingtalk connect" : ({ en: "install dws (github.com/DingTalk-Real-AI/dingtalk-workspace-cli), then dws auth login", zh: "装好 dws（github.com/DingTalk-Real-AI/dingtalk-workspace-cli），再运行 dws auth login", ja: "dws（github.com/DingTalk-Real-AI/dingtalk-workspace-cli）を入れて dws auth login", es: "instala dws (github.com/DingTalk-Real-AI/dingtalk-workspace-cli) y luego dws auth login" } as Record<Locale, string>)[l]),
  wechat: (l, os) => (os !== "darwin" ? undefined : { en: "install wechat-use and sign in to the WeChat it works with", zh: "装好 wechat-use，登录它用的那个微信", ja: "wechat-use を入れ、専用の WeChat にログイン", es: "instala wechat-use e inicia sesión en su WeChat" }[l]),
  lark: (l) => (larkCliPath() !== null ? "shikigami oncall install" : { en: "install its command line (github.com/larksuite/cli), sign in with shikigami lark login, then shikigami oncall install", zh: "装好飞书命令行（github.com/larksuite/cli），用 shikigami lark login 登录，再运行 shikigami oncall install", ja: "コマンドライン（github.com/larksuite/cli）を入れて shikigami lark login でログインし、shikigami oncall install", es: "instala su línea de comandos (github.com/larksuite/cli), inicia sesión con shikigami lark login y luego shikigami oncall install" }[l]),
};
const words: Record<Locale, { none: string; which: string; several: string; done: (what: "pause" | "resume", apps: string) => string; already: Record<"pause" | "resume", string>; failed: (app: string, why: string) => string; typed: string; idle: string;
  own: string; nothing: string; gone: string; ask: string; yes: string; no: string; said: string; skipped: string; left: string; later: string; person: string }> = {
  en: { none: "No chat app is connected yet. Any one of these is enough:", which: "Several chat apps are connected. Say which one:", several: "More than one app knows that name. Say which one:",
    done: (d, a) => (d === "pause" ? "Paused: " : "On-call goes on: ") + a, already: { pause: "Everything is paused already", resume: "Nothing is paused" }, failed: (a, w) => a + ": not changed, " + w,
    typed: "Not changed: only the user can end a pause. They type it in this session, or run shikigami oncall resume in their own terminal.", idle: "On-call is not running, so nobody is answered. Start it: shikigami oncall prepare",
    own: "Not answered: only the user can do that, in their own terminal and not through a session: shikigami oncall answer", nothing: "Nothing waits for your answer.", gone: "Already answered, or there is no such request", ask: "y = yes, n = no, Enter = later, or write your answer:",
    yes: "Agreed.", no: "Declined.", said: "Your words go to the session.", skipped: "Left open.", left: "still open", later: "On-call is not running. The session hears of it once it runs: shikigami oncall prepare", person: "y = yes, n = no, Enter = later:" },
  zh: { none: "还没有连上聊天软件。下面任选一个就行：", which: "连着几个聊天软件，请写明用哪个：", several: "不止一个软件里有这个名字，请写明用哪个：",
    done: (d, a) => (d === "pause" ? "已暂停：" : "值班继续：") + a, already: { pause: "已经全部暂停了", resume: "没有暂停的" }, failed: (a, w) => a + "没有改成：" + w,
    typed: "没有改：只有用户本人能结束暂停。请用户在这个会话里打字说一声，或者在自己的终端里运行 shikigami oncall resume。", idle: "值班没有在运行，现在不会替你回。启动：shikigami oncall prepare",
    own: "没有答复：只有用户本人能答，要在自己的终端里运行，不能通过会话：shikigami oncall answer", nothing: "没有等你答复的事。", gone: "已经答复过，或者没有这一条", ask: "y 同意，n 不同意，直接回车先放着，或者写下你的话：",
    yes: "已同意。", no: "已拒绝。", said: "你的话会转给会话。", skipped: "先放着。", left: "件还没答", later: "值班没有在运行，启动后会话才会收到：shikigami oncall prepare", person: "y 同意，n 不同意，直接回车先放着：" },
  ja: { none: "チャットアプリがまだ接続されていません。次のどれか 1 つで使えます:", which: "複数のチャットアプリが接続されています。どれか指定してください:", several: "この名前は複数のアプリにあります。どれか指定してください:",
    done: (d, a) => (d === "pause" ? "一時停止しました: " : "当番を再開しました: ") + a, already: { pause: "すでにすべて一時停止中です", resume: "一時停止中のものはありません" }, failed: (a, w) => a + " は変更できませんでした: " + w,
    typed: "変更していません。一時停止を終えられるのは本人だけです。このセッションに本人が入力するか、自分のターミナルで shikigami oncall resume を実行してください。", idle: "当番が動いていないため、返信は行われません。開始: shikigami oncall prepare",
    own: "回答していません。回答できるのは本人だけです。セッションからではなく、自分のターミナルで実行してください: shikigami oncall answer", nothing: "回答待ちはありません。", gone: "すでに回答済みか、その依頼はありません", ask: "y = 承認、n = 却下、Enter = あとで、または返事を入力:",
    yes: "承認しました。", no: "却下しました。", said: "内容をセッションに伝えます。", skipped: "そのままにします。", left: "件が未回答です", later: "当番が動いていません。開始後にセッションへ届きます: shikigami oncall prepare", person: "y = 同意、n = 不要、Enter = あとで:" },
  es: { none: "Aún no hay ninguna app de chat conectada. Basta con una de estas:", which: "Hay varias apps de chat conectadas. Di cuál:", several: "Ese nombre está en más de una app. Di cuál:",
    done: (d, a) => (d === "pause" ? "En pausa: " : "La guardia sigue: ") + a, already: { pause: "Todo está ya en pausa", resume: "No hay nada en pausa" }, failed: (a, w) => a + ": sin cambios, " + w,
    typed: "Sin cambios: solo el usuario puede terminar una pausa. Que lo escriba en esta sesión o ejecute shikigami oncall resume en su propio terminal.", idle: "La guardia no está en marcha, así que no se responde a nadie. Iníciala: shikigami oncall prepare",
    own: "Sin responder: solo puede hacerlo el usuario, en su propio terminal y no a través de una sesión: shikigami oncall answer", nothing: "Nada espera tu respuesta.", gone: "Ya está respondida o no existe", ask: "y = sí, n = no, Intro = luego, o escribe tu respuesta:",
    yes: "Aceptada.", no: "Rechazada.", said: "Tus palabras van a la sesión.", skipped: "Queda pendiente.", left: "sin responder", later: "La guardia no está en marcha. La sesión lo sabrá cuando arranque: shikigami oncall prepare", person: "y = sí, n = no, Intro = luego:" },
};
/** How each app is connected on this computer. */
export const connectHelp = (l: Locale, os: NodeJS.Platform = process.platform): string =>
  words[l].none + "\n" + (Object.keys(CONNECT) as ChatApp[]).flatMap((a) => { const how = CONNECT[a](l, os); return how === undefined ? [] : ["  " + APPS[a][l] + (l === "zh" ? "：" : ": ") + how]; }).join("\n");
export const idleText = (l: Locale): string => words[l].idle;

/** The apps besides Lark that are connected. One that the service has not met yet is asked who is signed in. */
export function connected(main: Desk): Desk[] {
  for (const d of main.others) if (!d.plan()) try { d.ready(); } catch { /* not signed in */ }
  return main.others.filter((d) => d.plan());
}
const quoted = (args: readonly string[]) => args.map((a) => (/^[\p{L}\p{N}_./:@-]+$/u.test(a) ? a : "'" + a.replaceAll("'", "'\\''") + "'")).join(" ");
/** One of two accounts in the same app has to be named. */
const aimed = (main: Desk, d: Desk, args: readonly string[]): string[] => (main.others.some((o) => o !== d && o.app === d.app) && (d.label || d.acct) ? [...args, "--account", d.label || d.acct] : [...args]);
const each = (main: Desk, list: Desk[], args: readonly string[]) => list.map((d) => "  shikigami " + d.app + " oncall " + quoted(aimed(main, d, args))).join("\n");
type Run = (app: Side, args: string[], session?: Session) => Promise<void>;
const runIn: Run = async (app, args, session) => (await COMMAND[app]())(args, session);

/** Without Lark: runs the command in the one app it can mean, or says which commands there are. */
export async function elsewhere(main: Desk, args: string[], l: Locale, session?: Session, about?: Intent, run: Run = runIn): Promise<void> {
  const list = connected(main);
  if (list.length === 0) throw Error(connectHelp(l));
  if (list.length === 1) return run(list[0]!.app as Side, aimed(main, list[0]!, args), session);
  if (about && (about.action === "start" || about.action === "stop") && about.scope !== "all") {
    const { scope, name } = about, found = await Promise.all(list.map(async (d): Promise<Target | undefined> => { try { d.ready(); return await d.api.resolve(scope, name); } catch { return undefined; } }));
    const hits = list.filter((_, i) => found[i] !== undefined);
    if (hits.length === 1) return run(hits[0]!.app as Side, aimed(main, hits[0]!, args), session);
    if (hits.length > 1) throw Error(words[l].several + "\n" + each(main, hits, args));
  }
  throw Error(words[l].which + "\n" + each(main, list, args));
}

/** What the other apps do, beside the status of the main desk. */
export const othersStatus = (main: Desk): object[] => main.others.filter((d) => d.plan()).map((d) => {
  const s = d.status(), error = d.get<string | null>("error");
  return { app: d.app, ...(d.label ? { account: d.label } : {}), coverage: s.coverage, trial: d.trial(), paused: !!d.get<Paused | null>("paused"), ...(s.drafts ? { drafts: s.drafts } : {}), ...(error ? { error } : {}) };
});

const SWITCH: Record<"pause" | "resume", RegExp> = {
  pause: /^(?:(?:全部)?暂停(?:值班)?|pause(?: all)?|一時停止|pausar)$/i,
  resume: /^(?:恢复(?:值班)?|继续值班|resume(?: all)?|再開|reanudar)$/i,
};
export const switchOf = (line: string): "pause" | "resume" | undefined => (["pause", "resume"] as const).find((k) => SWITCH[k].test(line.trim()));

/** Pauses every app, or goes on with what was paused. What fails in one does not keep the others from it. */
export async function switchAll(main: Desk, act: "pause" | "resume"): Promise<{ done: Desk[]; failed: { desk: Desk; why: unknown }[] }> {
  const done: Desk[] = [], failed: { desk: Desk; why: unknown }[] = [];
  for (const d of [main, ...main.others].filter((x) => x.plan())) {
    // Pausing twice would forget what the first pause stopped.
    if ((act === "resume") !== !!d.get<Paused | null>("paused") || (act === "pause" && !pausable(d, main))) continue;
    try { await perform(d, { do: act }, undefined); done.push(d); } catch (why) { failed.push({ desk: d, why }); }
  }
  return { done, failed };
}
/** `oncall pause` and `oncall resume`. who: the session that runs it, and when the user last typed there. */
export async function switchCommand(main: Desk, act: "pause" | "resume", l: Locale, who: { session?: string; typed?: number }, now = Date.now()): Promise<{ text: string; ok: boolean }> {
  const w = words[l];
  if (!main.plan() && connected(main).length === 0) throw Error(connectHelp(l));
  // Stopping is always right. Answering again in the user's name needs their own word.
  if (act === "resume" && who.session !== undefined && !(who.typed !== undefined && who.typed <= now && now - who.typed <= WORD_MS)) throw Error(w.typed);
  const { done, failed } = await switchAll(main, act), names = (list: Desk[]) => list.map((d) => d.called(l)).join(l === "zh" || l === "ja" ? "、" : ", ");
  const lines = [...(done.length > 0 ? [w.done(act, names(done))] : []), ...failed.map((f) => w.failed(f.desk.called(l), f.why instanceof Error ? f.why.message : String(f.why)))];
  return { text: lines.length > 0 ? lines.join("\n") : w.already[act], ok: failed.length === 0 };
}

/** Text from a session must not steer the terminal it is shown in. */
const plain = (s: string): string => s.replace(/(?![\n\t])\p{Cc}|\p{Bidi_Control}/gu, "");
const whole = (a: Ask, l: Locale): string => [a.owner, "", (a.message_for ? toChat(a.message_for.title ?? a.message_for.chat, l) + "\n\n" : "") + a.text, ...marks(a, l)].join("\n");
/** What was typed: a letter, one of the words that count in a chat, or anything else as it is. */
export function typedAnswer(said: string): { state: "yes" | "no" | "words"; said?: string } | undefined {
  const t = said.trim();
  if (t === "") return undefined;
  if (/^[yn]$/i.test(t)) return { state: /y/i.test(t) ? "yes" : "no" };
  const a = answerIn(t);
  return a && a.state !== "words" && a.n === undefined ? { state: a.state } : { state: "words", said: t.slice(0, 1000) };
}
/** `oncall answer [<id>]`: shows each request whole and takes the user's answer. person: this is their own terminal. */
export function answer(main: Desk, args: string[], l: Locale, io: { person: boolean; running: boolean; ask: (question: string) => string | null; say: (text: string) => void }, now: () => number = Date.now): void {
  const w = words[l];
  if (args.length > 1 || args[0]?.startsWith("-")) throw Error("answer [<id>]");
  if (!io.person) throw Error(w.own);
  // A phone is let in where its code shows: in the app.
  const open = openAsks(main).filter((a) => !a.phone).sort((a, b) => Number(!!a.calm) - Number(!!b.calm) || a.at - b.at), list = args[0] === undefined ? open : open.filter((a) => a.id === args[0]);
  // Who may decide instead of the user is for them alone to say, like an answer.
  const people = args[0] === undefined ? suggestions(main, l, now()) : [];
  if (list.length === 0 && people.length === 0) { if (args[0] !== undefined) throw Error(w.gone); return io.say(w.nothing); }
  let left = 0, answered = 0;
  for (const [i, a] of list.entries()) {
    io.say((i > 0 ? "\n" : "") + (i + 1) + "/" + list.length + " · " + a.id + " · " + plain(whole(a, l)) + "\n");
    const got = typedAnswer(io.ask(w.ask) ?? "");
    if (got === undefined) { left++; io.say(w.skipped); continue; }
    if (!decide(main, a.id, got.state, "tab", got.said, now())) { io.say(w.gone); continue; }
    answered++;
    io.say(got.state === "yes" ? w.yes : got.state === "no" ? w.no : w.said);
  }
  for (const x of people) {
    io.say("\n" + plain(x.text) + "\n");
    const got = typedAnswer(io.ask(w.person) ?? "");
    if (got?.state !== "yes" && got?.state !== "no") { io.say(w.skipped); continue; }
    try { x[got.state](); } catch { io.say(w.gone); continue; }
    io.say(got.state === "yes" ? w.yes : w.no);
  }
  if (left > 0) io.say(left + " " + w.left);
  if (answered > 0 && !io.running) io.say(w.later);
}
