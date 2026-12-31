// The user gives a chat, or one matter in it, to another session (move.ts) from the app. What takes a while is noted here: it
// waits until the session that has it now is done with its turn, or a new session is still opening. Only that is written down.
import { trusted } from "./lark/room.ts";
import type { ChatApp, Locale } from "../i18n.ts";
import type { Desk } from "./lark/oncall.ts";

export interface Giving {
  kind: "host" | "thing"; app: ChatApp; chat: string;
  /** The chat, or the matter in it. */
  id: string;
  /** A session's address; "new" for one that is still to open. */
  to: string;
  /** The session that has it now; empty where none has. */
  from: string;
  /** after: once `from` is done. trouble: it did not work, and nothing was changed. */
  state: "after" | "opening" | "trouble";
  why?: string; at: number;
  /** The name of a group in Lark that no session has yet: it is joined. */
  group?: string;
}
const KEY = "giving:", key = (x: Pick<Giving, "kind" | "app" | "id">) => KEY + x.kind + ":" + x.app + ":" + x.id;
/** How long an answer that did not work shows, and how long a new session may take to open. */
const SHOWS_MS = 60 * 60_000, OPENS_MS = 90_000, LOOK_MS = 3_000;

export const givings = (main: Desk, now = Date.now()): Giving[] =>
  (main.db.query("select v from local where k glob 'giving:*' and v!='null'").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Giving).filter((g) => g.state !== "trouble" || now - g.at < SHOWS_MS);
export const note = (main: Desk, g: Giving): void => main.set(key(g), g);
export const givingOf = (main: Desk, x: Pick<Giving, "kind" | "app" | "id">): Giving | undefined => main.get<Giving | null>(key(x)) ?? undefined;
/** Takes it off the list. Of two that try only one gets true: the app, where the user does not wait, and the service. */
export const claim = (main: Desk, g: Giving): boolean => main.db.run("delete from local where k=? and v=?", [key(g), JSON.stringify(g)]).changes === 1;
export const forget = (main: Desk, x: Pick<Giving, "kind" | "app" | "id">): void => { main.db.run("delete from local where k=?", [key(x)]); };

export type Move = (g: Giving) => Promise<unknown>;
/** The service: what waited for a session goes on once that is done, or is gone. `busy` undefined: it cannot be told now. */
export async function lookAtGivings(main: Desk, busy: () => Promise<((owner: string) => boolean) | undefined>, move: Move, now: () => number = Date.now): Promise<void> {
  const list = givings(main, now()).filter((g) => g.state === "after");
  if (list.length === 0) return;
  const works = await busy();
  if (works) for (const g of list) if (!works(g.from) && claim(main, g)) await carry(main, g, move, now);
}
export async function carry(main: Desk, g: Giving, move: Move, now: () => number = Date.now): Promise<void> {
  try { await move(g); } catch (e) { note(main, { ...g, state: "trouble", why: e instanceof Error ? e.message.slice(0, 200) : "", at: now() }); }
}
export async function followGivings(main: Desk, busy: Parameters<typeof lookAtGivings>[1], move: Move): Promise<void> {
  while (!main.stopping) { await lookAtGivings(main, busy, move).catch(() => {}); await Bun.sleep(LOOK_MS); }
}

const words: Record<Locale, { slow: string; folder: string; tab: (name: string) => string; task: string }> = {
  en: { slow: "The new session did not start. Nothing changed.", folder: "Claude Code asks whether you trust the folder first. Confirm it in the tab, then try again. Nothing changed.", tab: (n) => "Chat: " + n, task: "Your user is about to give you a chat. Wait: the message that wakes you says which one and how to read it. Do nothing until then." },
  zh: { slow: "新会话没有开起来，没有改动。", folder: "Claude Code 要先问你信不信任这个目录。在它的标签里确认，再换一次。没有改动。", tab: (n) => "聊天：" + n, task: "用户马上要把一个聊天交给你。先等着：叫醒你的那条消息会写是哪个聊天、怎么看。在那之前什么都不用做。" },
  ja: { slow: "新しいセッションが起動しませんでした。何も変えていません。", folder: "Claude Code がフォルダーを信頼するか先に確認します。タブで確認してから、もう一度お試しください。何も変えていません。", tab: (n) => "チャット：" + n, task: "Your user is about to give you a chat. Wait: the message that wakes you says which one and how to read it. Do nothing until then." },
  es: { slow: "La sesión nueva no se inició. No ha cambiado nada.", folder: "Claude Code pregunta antes si confías en la carpeta. Confírmalo en su pestaña e inténtalo de nuevo. No ha cambiado nada.", tab: (n) => "Chat: " + n, task: "Your user is about to give you a chat. Wait: the message that wakes you says which one and how to read it. Do nothing until then." },
};
export interface Opening { start(title: string, task: string, dir: string): Promise<{ address: string } | { error: string }>; live(): Promise<ReadonlyMap<string, string> | null>; sleep?(ms: number): Promise<unknown>; now?(): number }
/** A new session that waits for its chat, in the first of these folders that Claude Code opens without a question. Its address. */
export async function openFor(name: string, dirs: readonly string[], l: Locale, d: Opening, ok: (dir: string) => boolean = trusted): Promise<string> {
  const T = words[l], now = d.now ?? Date.now, dir = dirs.find(dir => ok(dir));
  if (dir === undefined) throw Error(T.folder);
  const made = await d.start(T.tab(name), T.task, dir);
  if ("error" in made) throw Error(T.slow);
  for (const until = now() + OPENS_MS; now() < until; await (d.sleep ?? Bun.sleep)(2_000)) { const at = (await d.live())?.get(made.address.toLowerCase()); if (at) return at; }
  throw Error(T.slow);
}
