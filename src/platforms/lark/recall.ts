// `shikigami lark recall <om_id>`: take back a message that a session sent (docs/lark.md, "Take a message back", #359).
//
// Only what is on record as sent from here, never what the user typed, and only on the user's word: they typed something in
// the session that runs the command, after the message went out and not long ago. What they typed is for the session to judge.
import type { Locale } from "../../i18n.ts";
import { readState, removeWatch } from "../../wake.ts";
import { parseLarkJson, type LarkError, type LarkMessage, type LarkRun } from "./chat.ts";
import { WORD_MS } from "./unpause.ts";

const LOGIN = "lark-cli auth login --scope im:message:recall";
const P = "shikigami lark: ";
const en = {
  usage: "usage: shikigami lark recall <om_id>\n  Takes back a message that a session sent from this computer, and stops watching it. Only when the user asked for it.",
  notOurs: (id: string) => id + " is not on record as sent by a session on this computer, so it stays. If the user typed it, they can recall it in Lark",
  noWord: "nothing shows that the user asked for this: they typed nothing in this session after that message, or it was over 30 minutes ago. Do not recall on your own. Ask them here, or let them run the command in a terminal",
  noMessage: (id: string, why: string) => "could not read " + id + ": " + why + ". Nothing was recalled",
  done: (id: string, watched: boolean) => P + id + " is recalled" + (watched ? ", and nobody waits for a reply to it any more" : ""),
  before: (id: string, watched: boolean) => P + id + " was recalled already" + (watched ? ". Nobody waits for a reply to it any more" : ""),
  late: "it is too old. How long a message can be recalled is set by the company's admin. A correction is still possible: shikigami lark party send <oc_chat> --fix <om_id> -- '…'",
  refused: "Lark does not let this account recall it. That is so for some messages to external contacts and external groups. The user can try it in Lark",
  scope: "the Lark sign-in lacks the permission to recall. The user can add it: " + LOGIN,
  kind: "Lark cannot recall this kind of message",
  failed: (id: string, why: string) => id + " was not recalled: " + why,
  unsure: (id: string, why: string) => "it is not certain whether " + id + " was recalled: " + why + ". Look in Lark before you try again",
};
const zh: typeof en = {
  usage: "用法: shikigami lark recall <om_id>\n  撤回会话从这台电脑代发的一条消息，并停止等它的回复。用户说了要撤回才能用。",
  notOurs: (id) => "没有 " + id + " 由这台电脑上的会话代发的记录，没有撤。用户自己打的，请用户在飞书里撤回",
  noWord: "看不出是用户要撤回：那条发出之后用户没在这个会话里说过话，或者已经过了 30 分钟。不要自己决定撤回。在这里问用户，或者请用户在终端里运行这条命令",
  noMessage: (id, why) => "读不到 " + id + "：" + why + "。没有撤回",
  done: (id, watched) => P + id + " 已撤回" + (watched ? "，也不再等它的回复" : ""),
  before: (id, watched) => P + id + " 之前已经撤回了" + (watched ? "，现在不再等它的回复" : ""),
  late: "发出太久了，撤不回。时限由企业管理员设定。还可以发一条更正：shikigami lark party send <oc_chat> --fix <om_id> -- '…'",
  refused: "飞书不让这个账号撤回这条。发给外部联系人或外部群的消息有时会这样。用户可以在飞书里试试",
  scope: "飞书登录里没有撤回消息的权限。用户可以补上：" + LOGIN,
  kind: "这类消息飞书不支持撤回",
  failed: (id, why) => id + " 没有撤回：" + why,
  unsure: (id, why) => "不确定 " + id + " 撤回了没有：" + why + "。先到飞书里看一眼，再决定要不要重试",
};
const ja: typeof en = {
  usage: "使い方: shikigami lark recall <om_id>\n  このコンピューターからセッションが代わりに送ったメッセージを取り消し、返信待ちもやめます。ユーザーが頼んだときだけ使えます。",
  notOurs: (id) => id + " には、このコンピューターのセッションが送った記録がないため、取り消していません。ユーザー本人が書いたものは Lark で取り消せます",
  noWord: "ユーザーが頼んだことを確認できません。そのメッセージのあと、このセッションに何も入力していないか、30 分以上たっています。自分の判断で取り消さないでください。ここで確認するか、ユーザーにターミナルで実行してもらってください",
  noMessage: (id, why) => id + " を読めませんでした: " + why + "。取り消していません",
  done: (id, watched) => P + id + " を取り消しました" + (watched ? "。返信待ちもやめました" : ""),
  before: (id, watched) => P + id + " はすでに取り消されています" + (watched ? "。返信待ちをやめました" : ""),
  late: "送ってから時間がたちすぎています。取り消せる時間は会社の管理者が決めています。訂正は送れます: shikigami lark party send <oc_chat> --fix <om_id> -- '…'",
  refused: "このアカウントでは取り消せないと Lark に断られました。社外の相手や社外グループへのメッセージで起きることがあります。ユーザーが Lark で試せます",
  scope: "Lark のログインに取り消しの権限がありません。ユーザーが追加できます: " + LOGIN,
  kind: "この種類のメッセージは Lark では取り消せません",
  failed: (id, why) => id + " は取り消せませんでした: " + why,
  unsure: (id, why) => id + " を取り消せたかどうか分かりません: " + why + "。もう一度試す前に Lark で確認してください",
};
const es: typeof en = {
  usage: "uso: shikigami lark recall <om_id>\n  Retira un mensaje que una sesión envió desde este equipo y deja de esperar respuesta. Solo si el usuario lo pidió.",
  notOurs: (id) => "no consta que una sesión de este equipo enviara " + id + ", así que se queda. Si lo escribió el usuario, puede retirarlo en Lark",
  noWord: "nada indica que el usuario lo pidiera: no escribió nada en esta sesión después de ese mensaje, o hace más de 30 minutos. No lo retires por tu cuenta. Pregúntale aquí o que ejecute la orden en un terminal",
  noMessage: (id, why) => "no se pudo leer " + id + ": " + why + ". No se retiró nada",
  done: (id, watched) => P + id + " retirado" + (watched ? "; ya nadie espera respuesta" : ""),
  before: (id, watched) => P + id + " ya estaba retirado" + (watched ? "; ya nadie espera respuesta" : ""),
  late: "es demasiado antiguo. El plazo lo fija el administrador de la empresa. Aún puedes enviar una corrección: shikigami lark party send <oc_chat> --fix <om_id> -- '…'",
  refused: "Lark no deja que esta cuenta lo retire. Pasa con algunos mensajes a contactos y grupos externos. El usuario puede probar en Lark",
  scope: "al inicio de sesión de Lark le falta el permiso para retirar mensajes. El usuario puede añadirlo: " + LOGIN,
  kind: "Lark no permite retirar este tipo de mensaje",
  failed: (id, why) => id + " no se retiró: " + why,
  unsure: (id, why) => "no es seguro que " + id + " se retirara: " + why + ". Míralo en Lark antes de repetir",
};
const texts: Record<Locale, typeof en> = { en, zh, ja, es };
export const recallMessages = (lang: Locale): typeof en => texts[lang];

export interface RecallDeps {
  env: NodeJS.ProcessEnv;
  run: LarkRun;
  T: typeof en;
  /** The signed-in user. */
  self: string | undefined;
  /** When it was sent from here, by the record; undefined: it was not. By id: the same words may also have been typed. */
  sentAt: (id: string) => number | undefined;
  /** When the user last typed in this session; undefined: not known. Null: no session, the user's own terminal. */
  typed: number | undefined | null;
  now?: number;
  say: (line: string) => void;
}

/** Lark's codes: 230009 too old, 230026 not allowed, 230027 no permission or external, 230054 kind of message, 230110 gone. */
function reason(e: LarkError, T: typeof en): string {
  if (e.code === 230009) return T.late;
  if (e.code === 230054) return T.kind;
  if (/scope/i.test(e.type + " " + e.subtype) || e.code === 99991672 || e.code === 99991679) return T.scope;
  if (e.code === 230026 || e.code === 230027 || e.code === 230050) return T.refused;
  return e.message || e.type;
}

/** Throws when nothing was recalled. The id is well formed. */
export async function recall(id: string, deps: RecallDeps): Promise<void> {
  const { env, run, T } = deps, now = deps.now ?? Date.now();
  const at = deps.sentAt(id), typed = deps.typed;
  if (at === undefined) throw new Error(T.notOurs(id));
  const read = parseLarkJson(await run(["im", "+messages-mget", "--as", "user", "--message-ids", id, "--format", "json"]));
  const m = read.ok ? ((read.data.messages as LarkMessage[] | undefined) ?? []).find((x) => x.message_id === id) : undefined;
  if (m === undefined) throw new Error(T.noMessage(id, read.ok ? "not found" : read.error.message || read.error.type));
  // A chat that was handed over as a whole stays with its session.
  const unwatch = () => !readState(env).watches.some((w) => w.id === id && w.sole !== undefined) && removeWatch(id, env);
  if (m.deleted === true) return deps.say(T.before(id, unwatch()));
  if (deps.self === undefined || m.sender?.id !== deps.self) throw new Error(T.notOurs(id));
  if (typed !== null && !(typed !== undefined && typed > at && typed <= now && now - typed <= WORD_MS)) throw new Error(T.noWord);
  const got = parseLarkJson(await run(["im", "messages", "delete", "--as", "user", "--message-id", id, "--yes", "--format", "json"]));
  if (got.ok) return deps.say(T.done(id, unwatch()));
  if (got.error.code === 230110) return deps.say(T.before(id, unwatch()));
  if (got.error.code === undefined && (got.error.type === "timeout" || got.error.type === "network")) throw new Error(T.unsure(id, got.error.message || got.error.type));
  throw new Error(T.failed(id, reason(got.error, T)));
}
