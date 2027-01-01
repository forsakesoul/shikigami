// What each `shikigami lark` command takes, for `<command> --help` and for a wrong flag (#360). The whole usage is in i18n.ts.
import type { Locale } from "../../i18n.ts";

const TITLE: Record<Locale, string> = { en: "usage: ", zh: "用法: ", ja: "使い方: ", es: "uso: " };
/** The placeholders of the forms below, by language. */
const WORD: Record<Locale, Record<string, string>> = {
  en: { address: "address", time: "30m|8h|7d", closed: "closed session", text: "text", file: "file", seconds: "seconds", name: "name", lark: "lark-cli flags", n: "n" },
  zh: { address: "地址", time: "30m|8h|7d", closed: "关掉的会话", text: "说明", file: "文件", seconds: "秒", name: "名字", lark: "lark-cli 的参数", n: "条数" },
  ja: { address: "アドレス", time: "30m|8h|7d", closed: "閉じたセッション", text: "説明", file: "ファイル", seconds: "秒", name: "名前", lark: "lark-cli のオプション", n: "件数" },
  es: { address: "dirección", time: "30m|8h|7d", closed: "sesión cerrada", text: "texto", file: "archivo", seconds: "segundos", name: "nombre", lark: "opciones de lark-cli", n: "n" },
};
type Text = readonly [en: string, zh: string, ja: string, es: string];
const AT: Record<Locale, 0 | 1 | 2 | 3> = { en: 0, zh: 1, ja: 2, es: 3 };
const TO: Text = ["the session to wake; without it the one that runs this", "叫醒哪个会话，不写就是当前这个", "起こすセッション。省くと実行したセッション", "la sesión que se despierta; si falta, la que ejecuta esto"];
const FOR: Text = ["how long to wait for replies, 24h if left out", "等多久，不写是 24 小时", "返信を待つ時間。省くと 24 時間", "cuánto esperar respuestas; si falta, 24 h"];
const WIDE: Text = ["in a group, also wake on later messages that answer nothing", "群里后来的消息，不是回复的也叫醒", "グループで、返信ではない後続のメッセージでも起こす", "en un grupo, despierta también con mensajes posteriores que no responden a nada"];
const ONCE: Text = ["the first reply ends it", "有一条回复就不再等", "最初の返信で終わる", "la primera respuesta lo termina"];
const CHECK: Text = ["only check the draft, send nothing", "只检查草稿，不发", "下書きを調べるだけで送らない", "solo revisa el borrador, no envía nada"];
const NEED: Text = ["when it asks somebody for something: what you looked up, and why them", "向别人要东西时写：自己查过什么，为什么问这个人", "相手に何かを頼むとき: 調べたことと、この人に聞く理由", "si pide algo a alguien: qué miraste y por qué a esa persona"];
const URGENT: Text = ["why it cannot wait until another session's matter in this chat is settled", "别的会话在这个聊天里有事说到一半，为什么等不了", "このチャットでほかのセッションの用件が途中でも待てない理由", "por qué no puede esperar a que se resuelva el asunto de otra sesión en este chat"];
const ANYWAY: Text = ["only when the user told you to send exactly this now", "只在用户明确说现在就原样发这条时用", "今この文面で送るようユーザーが言ったときだけ", "solo si el usuario te dijo que envíes justo esto ahora"];
const JSON_: Text = ["for a program", "给程序读", "プログラム向け", "para un programa"];
const EVERY: Text = ["how often to look, 5 to 3600", "多久看一次，5 到 3600", "確認する間隔。5〜3600", "cada cuánto mira, de 5 a 3600"];

interface Command { forms: readonly string[]; about: Text; flags?: Readonly<Record<string, Text>>; more?: Text }
const COMMANDS: Record<string, Command> = {
  send: {
    forms: ["send [--to <address>] [--for <time>] [--wide] [--once] [--check] [--need '…'] [--urgent '…'] [--anyway] -- --chat-id <oc_chat>|--user-id <ou_id> --text '…'"],
    about: ["Sends a message as the user and wakes a session when somebody answers.", "用用户的账号发一条消息，有人回复就叫醒会话。", "ユーザーのアカウントで送り、返信が来たらセッションを起こします。", "Envía un mensaje como el usuario y despierta una sesión cuando alguien responde."],
    flags: { "--to": TO, "--for": FOR, "--wide": WIDE, "--once": ONCE, "--check": CHECK, "--need": NEED, "--urgent": URGENT, "--anyway": ANYWAY },
    more: ["What follows -- goes to lark-cli im +messages-send.", "-- 后面的原样交给 lark-cli im +messages-send。", "-- の後ろは lark-cli im +messages-send に渡します。", "Lo que sigue a -- pasa a lark-cli im +messages-send."],
  },
  reply: {
    forms: ["reply [--to <address>] [--for <time>] [--once] [--check] [--need '…'] [--urgent '…'] [--anyway] -- --message-id <om_id> --text '…'"],
    about: ["Answers a message as the user and wakes a session when somebody answers that.", "用用户的账号回一条消息，有人再回就叫醒会话。", "ユーザーのアカウントで返信し、さらに返事が来たらセッションを起こします。", "Responde a un mensaje como el usuario y despierta una sesión cuando contestan."],
    flags: { "--to": TO, "--for": FOR, "--once": ONCE, "--check": CHECK, "--need": NEED, "--urgent": URGENT, "--anyway": ANYWAY },
    more: ["What follows -- goes to lark-cli im +messages-reply.", "-- 后面的原样交给 lark-cli im +messages-reply。", "-- の後ろは lark-cli im +messages-reply に渡します。", "Lo que sigue a -- pasa a lark-cli im +messages-reply."],
  },
  watch: {
    forms: ["watch <om_id> [--to <address>] [--for <time>|keep] [--wide] [--once] [--as user]", "watch --from <closed> [--to <address>]"],
    about: ["Waits for replies to a message that was already sent, and wakes a session.", "盯一条已经发出的消息，有人回复就叫醒会话。", "送信済みのメッセージへの返信を待ち、セッションを起こします。", "Espera respuestas a un mensaje ya enviado y despierta una sesión."],
    flags: { "--to": TO, "--for": FOR, "--wide": WIDE, "--once": ONCE, "--as": ["whose account reads it, only the user's", "用谁的账号读，只能是 user", "読むアカウント。user のみ", "con qué cuenta se lee, solo user"], "--from": ["take over everything that a closed session waited for", "接过一个已关掉的会话在盯的全部消息", "閉じたセッションが待っていたものをすべて引き継ぐ", "asume todo lo que esperaba una sesión cerrada"] },
  },
  unwatch: {
    forms: ["unwatch <om_id>|<oc_chat>"],
    about: ["Stops waiting for replies to a message, or to everything in a chat.", "不再盯一条消息，或者一个聊天里的全部消息。", "1 件のメッセージ、またはチャット全体の返信待ちをやめます。", "Deja de esperar respuestas a un mensaje o a todo un chat."],
  },
  list: {
    forms: ["list [<om_id>|<oc_chat>|<address>] [--json]"],
    about: ["Every message that somebody waits for a reply to. With a message, a chat or a session: only those, who follows that group, and which matters of a chat are whose.", "列出在盯的每条消息。写上消息、聊天或会话地址，就只列它的，连同谁在跟这个群、聊天里几件事各归谁。", "返信待ちのメッセージをすべて表示します。メッセージ、チャット、セッションを指定すると、その分とグループの担当、チャット内の用件の担当だけを表示します。", "Todos los mensajes de los que se espera respuesta. Con un mensaje, un chat o una sesión: solo esos, quién sigue ese grupo y de quién es cada asunto de un chat."],
    flags: { "--json": JSON_ },
    more: ["All groups: shikigami lark party list", "全部的群：shikigami lark party list", "グループの一覧: shikigami lark party list", "Todos los grupos: shikigami lark party list"],
  },
  status: {
    forms: ["status [--json]"],
    about: ["Whether replies are being picked up, how many messages and groups are watched, and what is wrong: sessions that are not running, messages nobody answered.", "有没有在收回复，在盯多少条消息、多少个群，以及哪里有问题：会话不在线、消息没人回。", "返信を受け取れているか、監視中のメッセージとグループの数、問題のある点（動いていないセッション、誰も返信していないメッセージ）を表示します。", "Si se recogen las respuestas, cuántos mensajes y grupos se vigilan y qué falla: sesiones que no están en marcha, mensajes sin contestar."],
    flags: { "--json": JSON_ },
    more: ["Every single one: shikigami lark list, shikigami lark party list", "逐条的明细：shikigami lark list，shikigami lark party list", "1 件ずつ見るには: shikigami lark list、shikigami lark party list", "Uno por uno: shikigami lark list, shikigami lark party list"],
  },
  handoff: {
    forms: ["handoff <ou_id>|<oc_chat> --to <address> | --spawn [--brief <file>|-]"],
    about: ["Makes one session the host of a whole direct chat. Others may still ask there what they need.", "把一整个私聊交给一个会话接待。别的会话有自己的事，仍然可以去问。", "個人チャットを丸ごと 1 つのセッションに任せます。ほかのセッションも自分の用件はそこで聞けます。", "Una sesión pasa a llevar un chat directo entero. Las demás aún pueden preguntar allí lo suyo."],
    flags: { "--to": ["a session that is running", "交给一个正在运行的会话", "動作中のセッション", "una sesión en marcha"], "--spawn": ["open a new session for it", "新开一个会话来接", "新しいセッションを開いて任せる", "abre una sesión nueva para ello"], "--brief": ["what it needs to know; - reads standard input", "要交代的话写在文件里，- 从标准输入读", "引き継ぎの内容。- は標準入力", "lo que debe saber; - lee la entrada estándar"] },
  },
  pass: {
    forms: ["pass <om_id> --to <address> [--note <text>]"],
    about: ["Gives one message to another session. Only that session may answer it; the chat stays where it was.", "把一条消息转给另一个会话，只有它能回这条，聊天归谁不变。", "メッセージ 1 件を別のセッションに渡します。返信できるのはそのセッションだけで、チャットの担当は変わりません。", "Pasa un mensaje a otra sesión. Solo ella puede responderlo; el chat sigue donde estaba."],
    flags: { "--to": ["a session that is running", "转给一个正在运行的会话", "動作中のセッション", "una sesión en marcha"], "--note": ["why it goes there", "为什么转给它", "渡す理由", "por qué se le pasa"] },
  },
  topic: {
    forms: ["topic open <oc_chat> [<om_id>] --to <address> | --spawn [--title '…'] [--brief <file>|-] [-- '…']", "topic done|stuck|ask|note <om_id> -- '…'", "topic keep <om_id> -- '…' | --drop <n>", "topic list [<oc_chat>|<om_id>] [--json]"],
    about: ["Gives one topic of a group to one session. With -- '…' that is the first message of a new topic, with a message the topic it is in. Only that session is woken by the topic and writes there, until it says done.", "把群里的一个话题交给一个会话。写 -- '…' 就发这句新开一个话题，写消息编号就用它所在的话题。话题里的消息只叫醒这个会话，也只有它在里面回，直到它说办完。", "グループのトピック 1 つを 1 つのセッションに任せます。-- '…' は新しいトピックの最初のメッセージ、メッセージ ID はそのトピックを指します。done になるまで、そのセッションだけが起こされ、そこに返信します。", "Da un tema de un grupo a una sesión. Con -- '…' es el primer mensaje de un tema nuevo; con un mensaje, el tema en que está. Solo esa sesión se despierta y escribe allí, hasta que diga done."],
    flags: { "--to": ["a session that is running", "交给一个正在运行的会话", "動作中のセッション", "una sesión en marcha"], "--spawn": ["open a new session for it", "新开一个会话来接", "新しいセッションを開いて任せる", "abre una sesión nueva para ello"], "--drop": ["take this number off the list of what must not be touched", "从「别动」清单里去掉这一条", "「触らないもの」の一覧からこの番号を外す", "quita este número de la lista de lo que no se toca"], "--title": ["what it is about, in a few words", "这件事叫什么，几个字", "用件の短い名前", "de qué trata, en pocas palabras"], "--brief": ["what it needs to know; - reads standard input", "要交代的话写在文件里，- 从标准输入读", "引き継ぎの内容。- は標準入力", "lo que debe saber; - lee la entrada estándar"],
      "--need": NEED, "--checked": ["when the first message tells somebody to stop or remove something: where you looked who uses it", "第一句让人停掉或删掉东西时写：查过谁在用", "最初のメッセージで停止や削除を頼むとき: 利用状況をどう調べたか", "si el primer mensaje pide parar o borrar algo: dónde miraste quién lo usa"], "--long": ["the first message is long on purpose", "第一句就是要这么长", "最初のメッセージが長いのは意図どおり", "el primer mensaje es largo a propósito"], "--anyway": ANYWAY, "--json": JSON_ },
    more: ["done, stuck and ask wake the session that gave the topic away; a note wakes nobody. keep puts down what must not be stopped or deleted: the other sessions in the group are told, and whoever takes the topic over reads it first.", "done、stuck、ask 会叫醒交出话题的会话，note 只记下。keep 记下不能停、不能删的东西：群里别的会话会知道，接手话题的会话先看到。", "done・stuck・ask はトピックを任せたセッションを起こします。note は記録するだけです。keep は止めても消してもいけないものを記録し、グループ内のほかのセッションと引き継ぐセッションに伝えます。", "done, stuck y ask despiertan a la sesión que dio el tema; note no despierta a nadie. keep anota lo que no se debe parar ni borrar: lo saben las demás sesiones del grupo y lo lee primero quien siga con el tema."],
  },
  recall: {
    forms: ["recall <om_id>"],
    about: ["Takes back a message that a session sent from this computer, and stops watching it. Only when the user asked for it.", "撤回会话从这台电脑代发的一条消息，并停止等它的回复。用户说了要撤回才能用。", "このコンピューターからセッションが代わりに送ったメッセージを取り消し、返信待ちもやめます。ユーザーが頼んだときだけ使えます。", "Retira un mensaje que una sesión envió desde este equipo y deja de esperar respuesta. Solo si el usuario lo pidió."],
  },
  cover: {
    forms: ["cover <ou_id> [--for 15m] [--reply-to <om_id>] [--external <name>]"],
    about: ["Answers one person's direct chat while this command runs. Lasting cover: shikigami oncall cover <name>", "这条命令开着的时候代答一个人的私聊。长期代答用 shikigami oncall 接管<名字>。", "このコマンドが動いている間、1 人の個人チャットに代わりに返信します。続けて任せるには shikigami oncall cover <名前>", "Responde el chat directo de una persona mientras esta orden está en marcha. Para cubrirlo siempre: shikigami oncall cover <nombre>"],
    flags: { "--for": ["how long, 15m if left out", "多久，不写是 15 分钟", "時間。省くと 15 分", "cuánto tiempo; si falta, 15 min"], "--reply-to": ["begin with this message, which waits for an answer", "从这条还没回的消息开始", "返信待ちのこのメッセージから始める", "empieza por este mensaje, que espera respuesta"], "--external": ["the name of an external contact", "外部联系人的名字", "社外の相手の名前", "el nombre de un contacto externo"] },
  },
  start: {
    forms: ["start [--interval <seconds>]"],
    about: ["Starts looking for replies in the background. Sending and watching do that by themselves.", "在后台开始收回复。发消息和盯消息时会自动开始。", "バックグラウンドで返信の確認を始めます。送信や監視のときは自動で始まります。", "Empieza a buscar respuestas en segundo plano. Al enviar o vigilar ocurre solo."],
    flags: { "--interval": EVERY },
  },
  serve: {
    forms: ["serve [--interval <seconds>] [--once]"],
    about: ["Looks for replies in the foreground, as the login item does.", "在前台收回复，登录项跑的就是它。", "フォアグラウンドで返信を確認します。ログイン項目が使うものです。", "Busca respuestas en primer plano, como el elemento de inicio de sesión."],
    flags: { "--interval": EVERY, "--once": ["one look, then end", "看一次就结束", "1 回だけ確認して終わる", "mira una vez y termina"] },
  },
  stop: { forms: ["stop"], about: ["Stops looking for replies. Nobody is woken until it starts again.", "停止收回复，重新开始之前谁都不会被叫醒。", "返信の確認を止めます。再開するまで誰も起こされません。", "Deja de buscar respuestas. Nadie se despierta hasta que vuelva a empezar."] },
  autostart: { forms: ["autostart on|off"], about: ["Whether it starts by itself when you log in.", "登录电脑后要不要自动开始收回复。", "ログイン時に自動で始めるかどうか。", "Si empieza solo al iniciar sesión."] },
  hook: {
    forms: ["hook install|uninstall"],
    about: ["A reminder for Claude Code and Codex: after a message sent with lark-cli they are told how to wait for the reply.", "给 Claude Code 和 Codex 加一个提醒：用 lark-cli 发了消息后，告诉它们怎么等回复。", "Claude Code と Codex への案内。lark-cli で送ったあと、返信を待つ方法を知らせます。", "Un aviso para Claude Code y Codex: tras enviar con lark-cli les dice cómo esperar la respuesta."],
  },
  login: {
    forms: ["login [--calendar] [--tasks]"],
    about: ["Signs in to Lark with lark-cli. It asks only for what Shikigami needs to read and answer chats. What you granted before stays.", "用 lark-cli 登录飞书。只申请式神读消息、回消息要用的权限，以前给过的都还在。", "lark-cli で Lark にログインします。チャットを読んで返信するのに必要な権限だけを求めます。以前に許可したものは残ります。", "Inicia sesión en Lark con lark-cli. Solo pide lo que Shikigami necesita para leer y responder chats. Lo que ya permitiste se conserva."],
    flags: { "--calendar": ["only add the calendar: read yours, and keep one of its own", "只补上日历：读你的日历，写式神自己的那个", "カレンダーだけを追加: あなたの予定を読み、専用のカレンダーに書く", "solo añade el calendario: leer el tuyo y llevar uno propio"], "--tasks": ["only add Lark Tasks, for the task worker", "只补上飞书任务，处理任务时要用", "Lark タスクだけを追加。タスクの処理に使う", "solo añade Tareas de Lark, para el trabajo con tareas"] },
  },
  migrate: {
    forms: ["migrate [--dry-run] [--json]"],
    about: ["Moves what an older OCS watched in Lark to Shikigami.", "把旧版 OCS 在飞书里盯的东西搬到式神。", "古い OCS が Lark で監視していたものを Shikigami に移します。", "Pasa a Shikigami lo que un OCS antiguo vigilaba en Lark."],
    flags: { "--dry-run": ["only say what it would do", "只说会做什么，不改动", "何をするか表示するだけ", "solo dice qué haría"], "--json": JSON_ },
  },
  style: {
    forms: ["style samples|stats [<oc_chat> …] [--direct] [--days <1-90>] [--limit <n>]"],
    about: ["What the user typed themselves, to learn how they write: the messages, or only the numbers.", "用户自己打的消息，用来学他们怎么说话：samples 给原文，stats 只给数字。", "ユーザー本人が書いたメッセージ。書き方を学ぶためのもの。samples は本文、stats は数字だけ。", "Lo que escribió el propio usuario, para aprender cómo escribe: los mensajes o solo las cifras."],
    flags: { "--direct": ["the direct chats too", "也算私聊", "個人チャットも含める", "también los chats directos"], "--days": ["how far back, 14 if left out", "往前看几天，不写是 14", "さかのぼる日数。省くと 14", "cuántos días atrás; si falta, 14"], "--limit": ["how many messages, 60 if left out", "最多几条，不写是 60", "件数。省くと 60", "cuántos mensajes; si falta, 60"] },
  },
};

/** Null for a command that is not in the list. */
export function commandHelp(command: string | undefined, lang: Locale): string | null {
  const c = command !== undefined && Object.hasOwn(COMMANDS, command) ? COMMANDS[command]! : undefined;
  if (c === undefined) return null;
  const at = AT[lang], words = WORD[lang], flags = Object.entries(c.flags ?? {}), wide = Math.max(0, ...flags.map(([f]) => f.length));
  const forms = c.forms.map((f, i) => (i === 0 ? TITLE[lang] : " ".repeat(lang === "zh" ? 6 : lang === "ja" ? 8 : TITLE[lang].length)) + "shikigami lark " + f.replace(/<([a-z]+)>/g, (m, w: string) => (words[w] === undefined ? m : "<" + words[w] + ">")));
  return [...forms, "  " + c.about[at], ...flags.map(([f, t]) => "  " + f.padEnd(wide) + "  " + t[at]), ...(c.more ? ["  " + c.more[at]] : [])].join("\n");
}
const NO_FLAG: Record<Locale, (command: string, flag: string) => string> = {
  en: (c, f) => c + " has no --" + f, zh: (c, f) => c + " 没有 --" + f + " 这个参数", ja: (c, f) => c + " に --" + f + " はありません", es: (c, f) => c + " no tiene --" + f,
};
export const noFlag = (command: string, flag: string, lang: Locale): string => NO_FLAG[lang]("shikigami lark " + command, flag);
/** For a test: the commands and the flags each one explains. */
export const explained = (): Record<string, string[]> => Object.fromEntries(Object.entries(COMMANDS).map(([k, c]) => [k, Object.keys(c.flags ?? {}).map((f) => f.slice(2))]));
