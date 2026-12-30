// A made-up Telegram behind the calls of GramJS that gramjs.ts makes. Every name and id is invented.
import { Api, errors } from "telegram";
import { returnBigInt } from "telegram/Helpers.js";
import { failure, operate } from "../src/platforms/telegram/gramjs.ts";
import type { CliRun } from "../src/platforms/types.ts";

export const ME = "700000009", ANN = "700000001", BOB = "700000002", BOT = "700000003", GROUP = "-1001700000004", SMALL = "-700000005", NEWS = "-1001700000006", CODES = "777000";
export interface Row { id: number; date: number; from: string; text: string; reply?: number; named?: boolean; media?: string; service?: boolean }
const PEOPLE: Record<string, object> = {
  [ME]: { firstName: "Me", self: true }, [ANN]: { firstName: "Ann", username: "ann_made_up" }, [BOB]: { firstName: "Bob", lastName: "Lee" }, [BOT]: { firstName: "Helper", bot: true }, [CODES]: { firstName: "Telegram" },
  "700000008": { firstName: "Dora" },
};
const GROUPS: Record<string, object> = { [GROUP]: { title: "Build", className: "Channel", megagroup: true }, [SMALL]: { title: "Lunch", className: "Chat" }, [NEWS]: { title: "News", className: "Channel" } };
const entity = (id: string) => ({ id: { toString: () => id.replace(/^-(?:100)?/, "") }, className: "User", ...(PEOPLE[id] ?? GROUPS[id]) }) as Record<string, any>;
const peerOf = (id: string) => {
  const n = returnBigInt(id.replace(/^-(?:100)?/, "")), accessHash = returnBigInt(1);
  return id.startsWith("-100") ? new Api.InputPeerChannel({ channelId: n, accessHash }) : id.startsWith("-") ? new Api.InputPeerChat({ chatId: n }) : new Api.InputPeerUser({ userId: n, accessHash });
};

export class FakeTelegram {
  rows: Record<string, Row[]> = {};
  calls: string[][] = [];
  /** Chats whose messages were given out, and those among them that are not for the user. */
  given: { chat: string; row: Row }[] = [];
  sent: { chat: string; text: string; replyTo?: number; parseMode?: unknown }[] = [];
  /** Thrown instead of an answer: by operation. */
  over: Record<string, (() => unknown) | undefined> = {};
  revoked = false;
  contacts = ["700000008", ANN];
  private next = 100;
  add(text: string, from = ANN, chat = from === ME ? ANN : from, more: Partial<Row> = {}): Row {
    const row = { id: ++this.next, date: Math.floor(Date.now() / 1000), from, text, ...more };
    (this.rows[chat] ??= []).push(row);
    return row;
  }
  private seen(chat: string): Row[] { return [...(this.rows[chat] ?? [])].reverse(); }
  private message(chat: string, r: Row) {
    this.given.push({ chat, row: r });
    return { id: r.id, date: r.date, message: r.text, out: r.from === ME, className: r.service ? "MessageService" : "Message", senderId: { toString: () => r.from }, sender: PEOPLE[r.from], ...(r.reply ? { replyTo: { replyToMsgId: r.reply } } : {}), ...(r.media ? { media: { className: r.media } } : {}) };
  }
  private idOf(p: unknown): string { const x = p as { className: string; userId?: object; chatId?: object; channelId?: object }; return x.className === "InputPeerUser" ? String(x.userId) : x.className === "InputPeerChat" ? "-" + x.chatId : "-100" + x.channelId; }
  readonly tg = {
    getMe: async () => entity(ME),
    getInputEntity: async (id: number | string) => {
      const key = typeof id === "string" ? Object.keys(PEOPLE).find((k) => "@" + (PEOPLE[k] as { username?: string }).username === id) : String(id);
      if (key === undefined || !(PEOPLE[key] ?? GROUPS[key])) throw Error("Could not find the input entity");
      return peerOf(key);
    },
    getDialogs: async () => [],
    iterMessages: (p: unknown, how: { limit: number; offsetDate?: number; filter?: unknown; fromUser?: string }) => this.walk(this.idOf(p), how),
    iterDialogs: ({ limit }: { limit: number }) => this.dialogs(limit),
    sendMessage: async (p: unknown, m: { message: string; replyTo?: number; parseMode?: unknown }) => {
      const chat = this.idOf(p), { message: text, ...how } = m;
      this.sent.push({ chat, text, ...how });
      const over = this.over.send;
      if (over) over();
      return this.message(chat, this.add(text, ME, chat, { reply: m.replyTo }));
    },
    invoke: async (r: { className: string }) => {
      if (r.className !== "contacts.GetContacts") throw Error("unexpected " + r.className);
      return { users: this.contacts.map(entity) };
    },
  };
  private async *walk(chat: string, { limit, offsetDate, filter, fromUser }: { limit: number; offsetDate?: number; filter?: unknown; fromUser?: string }) {
    const mine = new Set((this.rows[chat] ?? []).filter((r) => r.from === ME).map((r) => r.id));
    let n = 0;
    for (const r of this.seen(chat)) {
      if (offsetDate !== undefined && r.date >= offsetDate) continue;
      if (filter instanceof Api.InputMessagesFilterMyMentions && !(r.named || (r.reply !== undefined && mine.has(r.reply) && r.from !== ME))) continue;
      if (fromUser === "me" && r.from !== ME) continue;
      if (n++ >= limit) return;
      yield this.message(chat, r);
    }
  }
  private async *dialogs(limit: number) {
    const tele = this;
    const all = [...new Set([...Object.keys(this.rows), GROUP, SMALL, NEWS])].map((id) => ({ id, last: this.seen(id)[0] })).sort((a, b) => (b.last?.date ?? 0) - (a.last?.date ?? 0));
    for (const { id, last } of all.slice(0, limit)) yield { id: { toString: () => id }, entity: entity(id), date: last?.date ?? 0, get message() { return id.startsWith("-") ? { out: last?.from === ME } : last && tele.message(id, last); }, pinned: false, isUser: !id.startsWith("-"), isGroup: id === GROUP || id === SMALL };
  }
  run: CliRun = async (args) => {
    this.calls.push([...args]);
    try {
      if (this.revoked) throw new errors.RPCError("AUTH_KEY_UNREGISTERED", undefined as never, 401);
      const over = this.over[args[0]!];
      if (over && args[0] !== "send") over();
      return { code: 0, stdout: JSON.stringify(await operate(this.tg as never, [...args])), stderr: "" };
    } catch (e) {
      return e === "hang" ? { code: null, stdout: "", stderr: "Telegram did not answer in 30s" } : failure(e);
    }
  };
  of(op: string): string[][] { return this.calls.filter((c) => c[0] === op); }
  flood(seconds: number): never { throw new errors.FloodWaitError({ request: undefined, capture: seconds }); }
  refuse(code: string): never { throw new errors.RPCError(code, undefined as never, 400); }
}
