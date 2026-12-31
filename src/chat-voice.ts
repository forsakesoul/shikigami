// How the user writes in one chat, where that is not how they write elsewhere. Only the user sets it, in the app or in their
// own terminal. One file for every app, by the id of the chat, as with the AI mark (mark.ts): what writes to a chat often
// knows no more of it than that.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMarked, type Recipient } from "./mark.ts";
import { ocsHome } from "./store.ts";

/** What stands beside every message for a session has this much room. All of it gets there, so no more can be kept. */
export const CHAT_VOICE_MAX = 600;
/** text "": as everywhere. before: what was there until the last change. */
export interface ChatVoice { text: string; at: number; before: string; learnt?: Learnt }
/** From how many messages of the user's a text was learnt, and when. usual and long: how many characters they have there, in the middle and nine in ten. It holds after the text was changed: people do not write longer for that. */
export interface Learnt { n: number; at: number; usual: number; long: number }
type Chats = Record<string, ChatVoice>;

const path = (env: NodeJS.ProcessEnv) => join(ocsHome(env), "chat-voice.json");
/** bun test never touches the real home. */
const apart = (env: NodeJS.ProcessEnv) => process.env.NODE_ENV === "test" && !env.OCS_HOME;
const learntOf = (x: Partial<Learnt> | undefined): boolean => [x?.n, x?.at, x?.usual, x?.long].every((n) => typeof n === "number");
/** Throws where the file is there and cannot be read: a change would lose the other chats. */
function read(env: NodeJS.ProcessEnv): Chats {
  if (apart(env)) return {};
  let raw: string;
  try { raw = readFileSync(path(env), "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return {}; throw e; }
  const x = (JSON.parse(raw) as { chats?: unknown } | null)?.chats;
  return Object.fromEntries(Object.entries(typeof x === "object" && x !== null ? x as Record<string, Partial<ChatVoice> | null> : {}).flatMap(([id, v]) =>
    typeof v?.text === "string" && typeof v.at === "number" ? [[id, { text: v.text, at: v.at, before: typeof v.before === "string" ? v.before : "", ...(learntOf(v.learnt) ? { learnt: v.learnt } : {}) }]] : []));
}
export function chatVoices(env: NodeJS.ProcessEnv = process.env): Chats { try { return read(env); } catch { return {}; } }

export const fitsVoice = (text: string): boolean => Buffer.byteLength(text.trim()) <= CHAT_VOICE_MAX;
/** Empty text: as everywhere again. */
export function setChatVoice(chat: string, text: string, env: NodeJS.ProcessEnv = process.env, now = Date.now(), learnt?: Omit<Learnt, "at">): void {
  const to = text.trim(), all = read(env), was = all[chat]?.text ?? "";
  if (!fitsVoice(to)) throw Error("At most " + CHAT_VOICE_MAX + " bytes, about " + CHAT_VOICE_MAX / 3 + " Chinese characters or " + CHAT_VOICE_MAX + " letters");
  if ((to === was && !learnt) || apart(env)) return;
  const kept = learnt ? { ...learnt, at: now } : all[chat]?.learnt;
  all[chat] = { text: to, at: now, before: to === was ? all[chat]?.before ?? "" : was, ...(kept ? { learnt: kept } : {}) };
  mkdirSync(ocsHome(env), { recursive: true, mode: 0o700 });
  const next = path(env) + "." + process.pid;
  writeFileSync(next, JSON.stringify({ chats: all }), { mode: 0o600 });
  renameSync(next, path(env));
}
/** What the user set for this chat, "" for nothing. Where messages carry the AI mark, nobody writes in the user's voice. `within`: the group that a topic is in. */
export function voiceIn(to: Recipient, env: NodeJS.ProcessEnv = process.env, within = to.chat): string {
  try { return within === undefined || isMarked(to, env) ? "" : chatVoices(env)[within]?.text ?? ""; } catch { return ""; }
}
/** How long the user's own messages are in this chat, where that was learnt and a way of its own holds. */
export function lengthIn(to: Recipient, env: NodeJS.ProcessEnv = process.env): Learnt | undefined { return voiceIn(to, env) === "" ? undefined : chatVoices(env)[to.chat ?? ""]?.learnt; }
/** The shortest of those lengths, for before it is known which chat it is. */
export function shortest(env: NodeJS.ProcessEnv = process.env): number { return Math.min(Infinity, ...Object.values(chatVoices(env)).flatMap((v) => (v.text && v.learnt ? [v.learnt.long] : []))); }
