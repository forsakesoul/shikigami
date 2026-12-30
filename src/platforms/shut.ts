// Chats that the user has switched off: no AI gets in there until they switch it on again. There is one place for it, the
// plan of on-call (`excluded`), one per chat app and account. It is read here without the service, so it holds while that is off.
import { Database } from "bun:sqlite";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ChatApp, Locale } from "../i18n.ts";
import type { Plan, Target } from "./lark/oncall-policy.ts";

const words: Record<Locale, { shut: (name: string) => string; which: string; unread: string }> = {
  en: {
    shut: (n) => "refused: the user switched off “" + n + "”. No AI reads along or writes there until they switch it on again themselves, on the Chats page of the Shikigami app. No option gets around this. Do not send it with another tool or from another session either. If something matters, tell the user in this session.",
    which: "refused: the user switched off some chats, and it is not clear which chat this goes to. Give the chat by its id. Do not send it with another tool.",
    unread: "refused: it cannot be read which chats the user switched off. Try again in a moment. Do not send it with another tool.",
  },
  zh: {
    shut: (n) => "被拒绝：用户关了「" + n + "」这个聊天，AI 不能在里面看，也不能发，要等用户自己在式神 App 的「对话」页里重新打开。加什么参数都不行，也不要换别的工具或别的会话发。有要紧的事，在这个会话里告诉用户。",
    which: "被拒绝：用户关了一些聊天，这条发给哪个聊天认不出来。请用聊天的编号指定，不要换别的工具发。",
    unread: "被拒绝：读不到用户关了哪些聊天。过一会儿再试，不要换别的工具发。",
  },
  ja: {
    shut: (n) => "拒否しました。ユーザーが「" + n + "」をオフにしています。ユーザー自身が式神アプリの「チャット」でオンに戻すまで、AI は読むことも送ることもできません。どのオプションでも回避できません。別のツールや別のセッションからも送らないでください。大事な用件は、このセッションでユーザーに伝えてください。",
    which: "拒否しました。ユーザーがオフにしたチャットがあり、宛先のチャットを特定できません。チャットの ID で指定してください。別のツールでは送らないでください。",
    unread: "拒否しました。ユーザーがオフにしたチャットを読み取れません。少し待ってからやり直してください。別のツールでは送らないでください。",
  },
  es: {
    shut: (n) => "rechazado: el usuario ha apagado «" + n + "». Ninguna IA lee ni escribe ahí hasta que lo encienda de nuevo en la página Chats de la app Shikigami. Ninguna opción lo evita. No lo envíes tampoco con otra herramienta ni desde otra sesión. Si es importante, díselo al usuario en esta sesión.",
    which: "rechazado: el usuario ha apagado algunos chats y no está claro a cuál va esto. Indica el chat por su id. No lo envíes con otra herramienta.",
    unread: "rechazado: no se puede leer qué chats ha apagado el usuario. Inténtalo en un momento. No lo envíes con otra herramienta.",
  },
};

/** Those of one plan. Not what "pause everything" or a session stopped, nor what an earlier version did not say (carryOver). */
export function shutOf(p: Plan | null | undefined): Target[] {
  return (p?.excluded ?? []).flatMap((c) => (p!.exceptions?.[c]?.byUser ? [p!.exceptions[c]] : []));
}

/** Before 0.86 a plan did not say who stopped a chat. Only what a button of the user left behind counts as theirs: the chats
 * paused one by one, and the groups of sessions, which a button noted chat first and a command scope first. The rest stays as it was. */
export function carryOver(p: Plan, held: readonly string[]): Plan {
  const theirs = (c: string, t: Target) => held.includes(c) || (t.scope === "group" && Object.keys(t)[0] === "chat");
  return { ...p, exceptions: Object.fromEntries(Object.entries(p.exceptions ?? {}).map(([c, t]) => [c, p.excluded.includes(c) && theirs(c, t) ? { ...t, byUser: true as const } : t])) };
}

/** Of every account of an app. Throws when a plan is there and cannot be read: that is not the same as "nothing is off". */
export function shutChats(env: NodeJS.ProcessEnv, app: ChatApp): ReturnType<typeof shutOf> {
  const home = join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall");
  if (!existsSync(home)) return [];
  const dirs = app === "lark" ? [""] : readdirSync(home).filter((d) => d === app || d.startsWith(app + "~"));
  return dirs.map((d) => join(home, d, "desk.sqlite")).filter((x) => existsSync(x)).flatMap((path) => {
    const db = new Database(path, { readonly: true });
    try {
      db.exec("pragma busy_timeout=4000");
      if (!db.query("select 1 from sqlite_master where name='local'").get()) return []; // only just made
      const get = <T>(k: string) => { const row = db.query("select v from local where k=?").get(k) as { v: string } | null; return row ? (JSON.parse(row.v) as T | null) : null; };
      return shutOf(get<Plan>("plan"));
    } finally { db.close(); }
  });
}

type Where = { chat?: string; person?: string };
/** Why no session may go there; undefined: it may. Without the chat it is refused while something is off: it could be that one. */
export function shutIn(env: NodeJS.ProcessEnv, app: ChatApp, to: Where, lang: Locale, list?: ReturnType<typeof shutOf>): string | undefined {
  const w = words[lang];
  try { list ??= shutChats(env, app); } catch { return w.unread; }
  const hit = list.find((t) => t.chat === to.chat || (to.person !== undefined && (t.peer === to.person || t.chat === to.person)));
  if (hit !== undefined) return w.shut(hit.name || hit.chat);
  // Lark has one id for a person, so somebody without a chat yet is told apart by it.
  const known = to.chat !== undefined || (app === "lark" && to.person !== undefined && list.every((t) => t.scope === "group" || t.peer !== undefined));
  return known || list.length === 0 ? undefined : w.which;
}
/** The same where the chat has to be looked up, which is only done while something is off. */
export async function shutWhy(env: NodeJS.ProcessEnv, app: ChatApp, where: () => Where | Promise<Where>, lang: Locale): Promise<string | undefined> {
  let list: ReturnType<typeof shutOf>;
  try { list = shutChats(env, app); } catch { return words[lang].unread; }
  return list.length === 0 ? undefined : shutIn(env, app, await where(), lang, list);
}

/** What the same sessions hear when the user takes that back. Their watches ended with it. */
export const openNote = (title: string, name: string, chat: string, zh: boolean): string => zh
  ? "[" + title + "] 用户又打开了「" + name + "」（" + chat + "），刚才那条不算了。还要等那里的回复，就重新登记一次。"
  : "[" + title + "] The user switched “" + name + "” (" + chat + ") on again: the note before this no longer holds. If you still wait for a reply there, register the watch anew.";
/** What a session hears that was in a chat when the user switched it off. */
export const shutNote = (title: string, name: string, chat: string, zh: boolean): string => zh
  ? "[" + title + "] 用户关了「" + name + "」（" + chat + "），别再往那里发，也别换别的工具发。那里的消息不再叫醒你。手上还没办完的，告诉用户。"
  : "[" + title + "] The user switched off “" + name + "” (" + chat + "). Send nothing there any more, with no other tool either. Its messages no longer wake you. Tell the user what you still had open there.";
