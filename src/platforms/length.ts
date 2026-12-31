// How long a session writes for the user where no AI mark is put on. People answer in a line; a session likes to write a report.
// One rule for every chat app and every command that sends: far longer than what is usual in that chat, and it comes back once
// to be written shorter, with the user's own way of writing beside it. Groups that sessions joined in Lark have the same in party/cli.ts.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChatApp, Locale } from "../i18n.ts";
import { isMarked, unmark } from "../mark.ts";
import { lengthIn, shortest } from "../chat-voice.ts";
import { habits } from "../reply-style.ts";
import { platformDir } from "../wake.ts";
import { readSent, textHash } from "./lark/sent-log.ts";
import type { Message } from "./types.ts";

/** What was written so far back tells what is usual. */
export const USUAL_MS = 3 * 86_400_000;
/** The next text within this time is the one written anew: it goes out, also if it is still long. */
const AGAIN_MS = 10 * 60_000, KEEP_MS = 7 * 86_400_000, ENOUGH = 5;

const words: Record<Locale, (chars: number, usual: number) => string> = {
  en: (c, u) => "Not sent: " + c + " characters, where a message here is usually about " + u + ". Write it anew: only what they need now, the way the user types. Then send it. If the user agreed to exactly this text, or it has to be this long, run the same command again.",
  zh: (c, u) => "没发出去：这条 " + c + " 字，这个聊天里平时一条大约 " + u + " 字。重写一次再发：只留对方现在要知道的，照本人平时打字的样子。用户同意过原样发这一段，或者确实要这么长，就原样再运行一次这条命令。",
  ja: (c, u) => "送信していません。" + c + " 文字ありますが、このチャットの発言は普段 " + u + " 文字ほどです。相手が今知りたいことだけに絞り、本人の打ち方で書き直してから送ってください。ユーザーがこの文面に同意している場合や、この長さが必要な場合は、同じコマンドをもう一度実行してください。",
  es: (c, u) => "No enviado: son " + c + " caracteres y aquí un mensaje suele tener unos " + u + ". Escríbelo de nuevo: solo lo que necesitan ahora, tal como escribe el usuario, y envíalo. Si el usuario aceptó justo este texto, o tiene que ser así de largo, repite el mismo comando.",
};

const size = (text: string) => [...text.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()].length;
const floor = (text: string) => (/\p{Script=Han}/u.test(text) ? 60 : 160);
/** Where the user's own length was learnt: nine in ten of theirs are shorter than `long`, and three times that is too much. */
const most = (text: string, long: number) => Math.max(floor(text) / 3, 3 * long);
/** Below this nobody has to look what is usual. */
export const mayBeLong = (body: string, env: NodeJS.ProcessEnv = process.env): boolean => size(body) > Math.min(floor(body), most(body, shortest(env)));
/** By what was learnt of this chat, else by what is written there. */
export function offScale(body: string, others: readonly string[], to: { chat: string; person?: string | undefined }, env: NodeJS.ProcessEnv): { chars: number; usual: number } | null {
  const own = lengthIn(to, env), chars = size(body);
  return own === undefined ? outOfScale(body, others) : chars > most(body, own.long) ? { chars, usual: own.usual } : null;
}
/** Several times longer than what people write in this group (#47)? Needs a few messages to compare with. */
export function outOfScale(body: string, others: readonly string[]): { chars: number; usual: number } | null {
  if (others.length < 5) return null;
  const sizes = others.map(size).sort((a, b) => a - b), usual = sizes[Math.floor(sizes.length / 2)]!, chars = size(body);
  return chars > Math.max(floor(body), 4 * usual) ? { chars, usual } : null;
}

type Noted = Record<string, { at: number; passed?: string }>;
const path = (env: NodeJS.ProcessEnv, app: string) => join(platformDir(env, app), "long.json");
function noted(env: NodeJS.ProcessEnv, app: string, now: number): Noted {
  try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(path(env, app), "utf8")) as Noted).filter(([, x]) => now - x.at < KEEP_MS)); } catch { return {}; }
}

/** The texts to compare with: what the user typed here, and what the others wrote. `ours`: also not typed by the user. */
export function usualTexts(messages: readonly Message[], me: readonly string[], env: NodeJS.ProcessEnv, ours: (id: string, text: string) => boolean = () => false): { own: string[]; others: string[] } {
  const own: string[] = [], others: string[] = [], log = readSent(env);
  for (const m of messages) {
    const text = typeof m.content === "string" ? m.content : "", id = String(m.message_id);
    if (m.deleted === true || text.trim() === "" || (m.msg_type !== undefined && m.msg_type !== "text" && m.msg_type !== "post") || m.sender?.id === undefined) continue;
    if (!me.includes(m.sender.id)) others.push(unmark(text));
    else if (unmark(text) === text && !ours(id, text) && !log.has(id, text, m.time ?? (Date.parse(m.create_time ?? "") || null))) own.push(text);
  }
  return { own, others };
}

/** Why this text comes back, or undefined: it may go out. */
export function tooLong(x: { env: NodeJS.ProcessEnv; app: ChatApp; chat: string; /** As in the marks: "slack:U…". */ person?: string | undefined; text: string; lang: Locale; own: readonly string[]; others: readonly string[] }, now = Date.now()): string | undefined {
  const to = { chat: x.chat, person: x.person };
  try { if (isMarked(to, x.env)) return undefined; } catch { return undefined; }
  const hit = offScale(x.text, x.own.length >= ENOUGH ? x.own : x.others, to, x.env);
  if (hit === null) return undefined;
  const all = noted(x.env, x.app, now), before = all[x.chat], print = textHash(x.text);
  // Known by its text for as long as the user may take to agree to it.
  if (before?.passed === print) return undefined;
  const again = before !== undefined && before.passed === undefined && now - before.at < AGAIN_MS;
  mkdirSync(platformDir(x.env, x.app), { recursive: true, mode: 0o700 });
  writeFileSync(path(x.env, x.app), JSON.stringify({ ...all, [x.chat]: { at: now, ...(again ? { passed: print } : {}) } }), { mode: 0o600 });
  if (again) return undefined;
  // What a session read about it once may be gone from its context.
  return [words[x.lang](hit.chars, hit.usual), habits(x.env, to, x.lang === "zh")].filter(Boolean).join("\n");
}
