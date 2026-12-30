// Telegram's updates, used only as a doorbell: one says that a chat has something new, and the chat is then read as usual.
// Another program on the same sign-in may get them instead, and what came while the line was down is not made up for, so
// chats are read once a minute anyway. No text of an update is kept.
import { ANY, type TalkEars } from "../../wake-cli.ts";

/** A chat is read this often although nothing was announced. */
const READ_MS = 60_000;
/** The history may show a message a little later than its update. */
const LAG_MS = 1_000;
const RING_MS = 300;
const AGAIN_MS = [15_000, 60_000, 300_000];
const MANY = 2_000;

export interface Line { live(): boolean; close(): void }
type Id = { toString(): string } | undefined;

/** The chat in which an update tells of a message, as a marked id. */
export function chatOf(update: unknown): string | undefined {
  const u = update as { className?: string; userId?: Id; chatId?: Id; message?: { peerId?: { userId?: Id; chatId?: Id; channelId?: Id } } } | null;
  switch (u?.className) {
    case "UpdateShortMessage": return u.userId?.toString();
    case "UpdateShortChatMessage": return u.chatId && "-" + u.chatId.toString();
    case "UpdateNewMessage": case "UpdateNewChannelMessage": case "UpdateEditMessage": case "UpdateEditChannelMessage": {
      const p = u.message?.peerId;
      return p?.userId ? p.userId.toString() : p?.chatId ? "-" + p.chatId.toString() : p?.channelId ? "-100" + p.channelId.toString() : undefined;
    }
  }
  return undefined;
}

export function listenTelegram(c: { open(on: (update: unknown) => void): Promise<Line>; ring: () => void; log: (line: string) => void; now?: () => number }): TalkEars {
  const now = c.now ?? Date.now, heard = new Map<string, number>();
  let line: Line | undefined, ready: number | undefined, opening = false, stopped = false, failures = 0, nextAt = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const ring = () => { timer ??= setTimeout(() => { timer = undefined; c.ring(); }, RING_MS); };
  const on = (update: unknown) => {
    if (stopped) return;
    // The library says when the line breaks and when it is back.
    const state = (update as { className?: string; state?: unknown } | null);
    if (state && state.className === undefined && typeof state.state === "number") { ready = state.state === 1 ? now() : undefined; if (ready) ring(); return; }
    const chat = chatOf(update);
    if (chat === undefined) return;
    heard.delete(chat);
    heard.set(chat, now());
    if (!chat.startsWith("-")) heard.set(ANY, now());
    if (heard.size > MANY) heard.delete(heard.keys().next().value!);
    ring();
  };
  const close = () => { line?.close(); line = undefined; ready = undefined; };
  return {
    follow() {
      if (stopped || opening) return;
      if (line && !line.live()) close();
      if (line || now() < nextAt) return;
      opening = true;
      c.open(on).then((l) => {
        opening = false;
        if (stopped) return l.close();
        line = l; ready = now(); failures = 0;
        c.log("events: listening");
      }, (e) => {
        opening = false;
        nextAt = now() + AGAIN_MS[Math.min(failures++, AGAIN_MS.length - 1)]!;
        if (!stopped) c.log("events: not listening (" + String((e as { errorMessage?: string }).errorMessage ?? "no connection").slice(0, 60) + "), chats are read as usual meanwhile");
      });
    },
    rest(chat, read) {
      if ((heard.get(chat) ?? -Infinity) + LAG_MS > read) return false;
      return ready !== undefined && line?.live() === true && read >= ready && now() - read < READ_MS ? true : undefined;
    },
    async stop() { stopped = true; clearTimeout(timer); close(); },
  };
}
