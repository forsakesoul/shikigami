// On-call for DingTalk: the same receiver as Lark (lark/oncall.ts) with its own coverage and database. Direct chats only.
// A new account starts on trial: replies are written and shown, and nothing is sent until the user ends the trial.
// Events (dingtalk/events.ts) only say that a chat has something new. What counts is the chat's history, which is also
// read once a minute without them.
import { join } from "node:path";
import { detectLang, type Locale } from "../i18n.ts";
import { isMarked, outgoing, unmark, unmarked } from "../mark.ts";
import { limited } from "../wake-cli.ts";
import { DINGTALK_CHAT, DINGTALK_CHAT_RE, DINGTALK_MESSAGE_RE, DINGTALK_USER_RE } from "./dingtalk/chat.ts";
import { selfIds } from "./dingtalk/cli.ts";
import { deepFind, dwsPath, dwsRunner, dwsSync, listOf, parseDws } from "./dingtalk/dws.ts";
import { listenDingtalk } from "./dingtalk/events.ts";
import { toMessage } from "./dingtalk/normalize.ts";
import { downloadMedia, mediaIdOf, sweepMedia } from "./dingtalk/media.ts";
import { PICTURE_PAGE_MS, picturesIn, PICTURES_MAX } from "./pictures.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { block, Unseen, type Block } from "./lark/free.ts";
import { NotSent, Several } from "./lark/oncall-api.ts";
import type { Book, Folk, Hit } from "./lark/oncall-menu.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { setup } from "./lark/oncall-setup.ts";
import { home } from "./lark/oncall.ts";
import { AppTrouble, TalkApi, TalkDesk, talkOncall, WHO_MS, type Listen } from "./oncall-side.ts";
import type { OwnChat } from "./own-chat.ts";
import { answered, LOOK_MS } from "./look.ts";
import type { ChatError, CliResult, CliRun } from "./types.ts";
import { heardIn } from "./waiting.ts";

type Json = Record<string, unknown>;
const PAGE = 50;
/** How far back somebody to choose from may have written. */
const RECENT_MS = 3 * 24 * 60 * 60_000;

const texts: Record<Locale, { login: string; tool: (why: string) => string; limit: string; self: string; missing: string }> = {
  en: { login: "DingTalk is not signed in. Sign in in the app under Settings > Chat apps, or with shikigami dingtalk connect", tool: (w) => "dws failed: " + w, limit: "DingTalk asks for fewer requests. On-call goes on by itself in a few minutes", self: "Cannot tell yet which DingTalk messages are your own. Name the person instead: cover <name>", missing: "DingTalk on-call needs dws: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  zh: { login: "钉钉没有登录。在 App 的「设置 > 聊天软件」里点「登录」，或者运行 shikigami dingtalk connect", tool: (w) => "dws 出错：" + w, limit: "钉钉提示操作太频繁，过几分钟值班会自动接着跑", self: "还认不出钉钉里哪些消息是你自己发的，请点名接管：cover <名字>", missing: "钉钉值班需要 dws：https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  ja: { login: "DingTalk にログインしていません。アプリの 設定 > チャットアプリ か、shikigami dingtalk connect でログインしてください", tool: (w) => "dws のエラー: " + w, limit: "DingTalk からリクエストが多すぎると返されました。数分後に自動で再開します", self: "DingTalk のどのメッセージがあなたのものかまだ判別できません。相手を指定してください: cover <名前>", missing: "DingTalk の当番には dws が必要です: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  es: { login: "DingTalk no tiene la sesión iniciada. Iníciala en la app, en Ajustes > Apps de chat, o con shikigami dingtalk connect", tool: (w) => "dws falló: " + w, limit: "DingTalk pide menos solicitudes. La guardia sigue sola en unos minutos", self: "Aún no se sabe qué mensajes de DingTalk son tuyos. Indica la persona: cover <nombre>", missing: "La guardia de DingTalk necesita dws: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
};
export class DingtalkTrouble extends AppTrouble {}
const trouble = (e: ChatError): DingtalkTrouble =>
  e.auth ? new DingtalkTrouble((l) => texts[l].login, true) : new DingtalkTrouble((l) => texts[l].tool([e.type, e.subtype, e.message].filter(Boolean).join(", ").slice(0, 120)));

/** The types that are text to a reader. DingTalk sends most texts as Markdown. */
const TEXT = /^(?:text|markdown|richtext|reply)$/i;
/** Pictures and files come as a text that only names them. */
const NAMED = /^\s*\[(图片|语音|视频|文件)(?:消息)?\](?:\([^)]*\)|\s|$)/;
const KIND: Record<string, string> = { 图片: "image", 语音: "audio", 视频: "media", 文件: "file" };
/** With DingTalk's own zone, whole seconds. */
const clock = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19) + "+08:00";

export class DingtalkApi extends TalkApi {
  protected title = "DingTalk";
  protected override groups = true;
  /** The owner is corpId:userId. Every call names it, so that nothing is read or sent from another account signed in to dws. */
  constructor(private run: CliRun, /** Reads the accounts on this computer, without the network. */ private accounts: () => CliResult, now?: () => number, /** The same, while everything else goes on. */ private look: () => Promise<CliResult> = async () => accounts()) { super(now); }

  identity(): string { return this.current(this.accounts()); }
  override async signedInAs(): Promise<string> { return this.current(answered(await this.look(), "dws", "dingtalk")); }
  private current(got: CliResult): string {
    const r = parseDws(got);
    if (!r.ok) throw trouble(r.error);
    const me = listOf(r.value, ["profiles"]).find((p) => p.isCurrent === true);
    if (typeof me?.corpId !== "string" || typeof me.userId !== "string" || me.corpId === "" || me.userId === "" || me.status === "revoked") throw new DingtalkTrouble((l) => texts[l].login, true);
    return me.corpId + ":" + me.userId;
  }
  protected override forget(): void { this.room = undefined; this.mine.clear(); this.sure = false; this.asked = 0; }

  private async call(...args: string[]): Promise<Json> {
    if (!this.owner) throw new DingtalkTrouble((l) => texts[l].login, true);
    if (this.resting) throw new DingtalkTrouble((l) => texts[l].limit);
    const r = parseDws(await this.run([...args, "--profile", this.owner, "--format", "json"]));
    if (r.ok) { this.answered(); return r.value; }
    this.slower(r.error);
    throw trouble(r.error);
  }
  private slower(e: ChatError): boolean {
    if (!limited([e.type + " " + e.subtype + " " + e.message])) return false;
    this.rest();
    return true;
  }

  /** The ids under which the user's own messages appear. sure: one of them is known to be the one that messages carry. */
  private mine = new Set<string>();
  private sure = false;
  private asked = 0;
  private async who(): Promise<void> {
    if (this.sure || this.now() - this.asked < WHO_MS) return;
    this.asked = this.now();
    const owner = this.owner, got = await selfIds((args) => this.run([...args, "--profile", owner]), process.env, () => {});
    if (owner !== this.owner) return;
    for (const id of got.user ?? []) this.mine.add(id);
    this.sure ||= got.open === true;
  }
  private own(id: string | undefined, peer?: string): boolean {
    // Two people are in a direct chat: whoever is not the other one is the user.
    return id !== undefined && (this.mine.has(id) || (!this.sure && peer !== undefined && id !== peer));
  }

  protected size = PAGE;
  /** Pictures that did not come, and when: not asked for again at every read. */
  private uncame = new Map<string, number>();
  protected async load(chat: string, peer?: string): Promise<LarkMessage[]> {
    if (!DINGTALK_CHAT_RE.test(chat)) throw Error("Invalid DingTalk chat");
    await this.who();
    if (peer === undefined) await this.sureOfSelf();
    return this.withPictures(await this.turned(listOf(await this.call("chat", "+chat-messages", "--group", chat, "--limit", String(PAGE), "--no-reactions"), ["messages", "items", "list"]), chat, peer), chat);
  }
  async during(chat: string, from: number, to: number, peer?: string): Promise<LarkMessage[]> {
    if (!DINGTALK_CHAT_RE.test(chat)) throw Error("Invalid DingTalk chat");
    await this.who();
    // Old pages, ten at most: their pictures are not fetched; a draft is written about what is new.
    return this.turned(listOf(await this.call("chat", "+chat-messages", "--group", chat, "--start", clock(from), "--end", clock(to + 999), "--limit", String(PAGE), "--page-all", "--page-limit", "10", "--no-reactions"), ["messages", "items", "list"]), chat, peer);
  }
  /** A picture that made it to disk becomes a text message that carries the path in its own field; the prompt gets the picture as an image. One that did not come stays a name. The newest few alone, and all of them together take at most half a minute; one that did not come is not asked for again at once. */
  private async withPictures(rows: LarkMessage[], chat: string): Promise<LarkMessage[]> {
    const out: LarkMessage[] = [], until = Date.now() + PICTURE_PAGE_MS;
    let left = PICTURES_MAX;
    for (const m of rows) {
      // One that did not come lately is not asked for again at every read.
      const failedLately = m.message_id !== undefined && (this.uncame.get(m.message_id) ?? 0) > Date.now() - 10 * 60_000;
      const id = m.msg_type === "image" && m.sender?.id !== this.owner && left > 0 && !failedLately ? mediaIdOf(m.content) : undefined;
      if (id !== undefined) left--;
      const got = id === undefined || !m.message_id || Date.now() > until ? null
        : await Promise.race([downloadMedia(this.run, this.owner, chat, m.message_id, id), Bun.sleep(Math.max(0, until - Date.now())).then(() => null)]);
      if (got === null && id !== undefined && m.message_id) this.uncame.set(m.message_id, Date.now());
      const seen: LarkMessage = { ...m, msg_type: "text", content: "[图片]", ...(got === null ? {} : { picture: got }) };
      // One too large to go with a prompt is not said to be there.
      out.push(picturesIn([seen]).length > 0 ? seen : m);
    }
    return out;
  }
  /** Newest first, with the user's own messages under the owner. */
  private turned(rows: Json[], chat: string, peer?: string): LarkMessage[] {
    const sent = new Map(this.sent().map((x) => [x.id, x.text]));
    const all = rows.flatMap((raw) => { const m = toMessage(raw); return m === null ? [] : [{ m, ai: typeof raw.messageAiSendFlag === "string" && raw.messageAiSendFlag !== "" }]; });
    // One that went out from here shows for certain who the user is.
    for (const { m } of all) if (m.sender?.id && m.sender.id !== peer && sent.has(m.message_id!)) { this.mine.add(m.sender.id); this.sure = true; }
    const out = all.map(({ m, ai }) => {
      const ours = sent.get(m.message_id!), own = ours !== undefined || this.own(m.sender?.id, peer);
      const named = NAMED.exec(m.content ?? "")?.[1], type = m.msg_type === "system" ? "system" : named ? KIND[named]! : TEXT.test(m.msg_type ?? "") ? "text" : m.msg_type;
      // DingTalk may show a text otherwise than it was sent: what went out from here is compared as it was written.
      return { ...m, chat_id: m.chat_id ?? chat, msg_type: type, content: ours ?? (m.content ?? "").trim(), sender: { ...m.sender, id: own ? this.owner : m.sender?.id, ...(type === "system" ? {} : { sender_type: "user" }), ...(ai && !own ? { is_agent: true } : {}) } } as LarkMessage;
    });
    const when = (m: LarkMessage) => Number((m as { time?: number }).time ?? 0);
    // Several may carry the same time: those stay in the order they came in.
    if (out.length > 1 && when(out[0]!) < when(out.at(-1)!)) out.reverse();
    return unmarked(out.sort((a, b) => when(b) - when(a)), this.owner);
  }
  /** What everybody wrote in that time, by chat. */
  private async between(from: number, until: number, pages = 20): Promise<Json[]> {
    const out: Json[] = [];
    for (let i = 0, cursor = "0"; i < pages; i++) {
      const r = await this.call("chat", "message", "list-all", "--start", clock(from), "--end", clock(until + 999), "--limit", "100", "--cursor", cursor, "--no-reactions");
      out.push(...listOf(r, ["conversationMessagesList"]));
      const next = r.nextCursor === undefined || r.nextCursor === null ? "" : String(r.nextCursor);
      if (r.hasMore !== true) return out;
      if (next === "" || next === cursor) break;
      cursor = next;
    }
    if (pages < 20) return out; // to choose from: the newest will do
    throw Error("Search still has more");
  }
  private tell(groups: Json[]): void {
    this.heard(groups.flatMap((g) => {
      const chat = g.openConversationId, direct = g.singleChat === true;
      if (typeof chat !== "string" || !DINGTALK_CHAT_RE.test(chat)) return [];
      const rows = this.turned(listOf(g, ["messages"]), chat).map((m) => ({ ...m, to_me: (m as { to_ids?: string[] }).to_ids?.some((x) => this.mine.has(x)) === true }));
      const name = [g.title, g.conversationTitle, direct ? rows.find((m) => m.sender?.id !== this.owner)?.sender?.name : undefined].find((x): x is string => typeof x === "string" && x !== "") ?? "";
      return heardIn({ chat, scope: direct ? "person" : "group", name }, rows, this.owner);
    }));
  }
  /** The direct chats among them in which the other one wrote. */
  private twos(groups: Json[], since: number): Target[] {
    const out = new Map<string, Target>();
    for (const g of groups) {
      const chat = g.openConversationId, rows = listOf(g, ["messages"]).map(toMessage);
      if (g.singleChat !== true || typeof chat !== "string" || !DINGTALK_CHAT_RE.test(chat) || out.has(chat)) continue;
      const from = new Set(rows.flatMap((m) => (m !== null && m.msg_type !== "system" && m.sender?.id && !this.mine.has(m.sender.id) ? [m.sender.id] : [])));
      const peer = [...from][0], title = [g.title, g.conversationTitle, rows.find((m) => m?.sender?.id === peer)?.sender?.name].find((x): x is string => typeof x === "string" && x !== "");
      // More than one other: not a chat of two, whatever it says.
      if (from.size === 1 && DINGTALK_USER_RE.test(peer!)) out.set(chat, { scope: "person", chat, name: title ?? peer!, peer, since });
    }
    return [...out.values()];
  }
  protected override async sureOfSelf(): Promise<void> {
    await this.who();
    if (!this.sure) throw new DingtalkTrouble((l) => texts[l].self);
  }
  protected async wroteIn(from: number, until: number, since: number): Promise<Target[]> {
    const all = await this.between(from, until);
    if (this.sure) this.tell(all);
    return this.twos(all, since);
  }
  async recent(scope: Target["scope"]): Promise<Target[]> {
    if (scope === "group") return this.inGroups("+chat-list", "--types", "group", "--sort", "active_time", "--page-size", "50");
    await this.who();
    return this.sure ? this.twos(await this.between(this.now() - RECENT_MS, this.now(), 5), 0) : [];
  }
  /** Groups the user is in. */
  private async inGroups(...args: string[]): Promise<Target[]> {
    const rows = listOf(await this.call("chat", ...args), ["chats", "conversations", "groups", "items", "list", "result"]);
    return rows.flatMap((g) => {
      const chat = g.openConversationId ?? g.conversationId ?? g.chatId, name = [g.title, g.name, g.conversationTitle, g.groupName, g.chatName].find((x): x is string => typeof x === "string" && x !== "");
      if (typeof chat !== "string" || !DINGTALK_CHAT_RE.test(chat) || name === undefined || g.singleChat === true || g.conversationType === "direct") return [];
      return [{ scope: "group" as const, chat, name, since: 0 }];
    });
  }
  /** What is taken in their calendar. dws asks for the staff id there, which the directory has beside the id that chats carry. Not tried with a real account. */
  async taken(peer: string, name: string, from: number, to: number): Promise<Block[]> {
    let id: string | undefined;
    const look = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(look);
      if (typeof v !== "object" || v === null) return;
      const x = v as Json;
      if (x.openDingTalkId === peer && (typeof x.userId === "string" || typeof x.userId === "number")) id = String(x.userId);
      Object.values(x).forEach(look);
    };
    look(await this.call("contact", "user", "search", "--query", name));
    if (id === undefined || !DINGTALK_USER_RE.test(id)) throw new Unseen("hidden");
    const got = await this.call("calendar", "busy", "search", "--users", id, "--start", new Date(from).toISOString(), "--end", new Date(to).toISOString()), out: Block[] = [];
    const time = (v: unknown): number => { const x = typeof v === "object" && v !== null ? (v as Json).dateTime ?? (v as Json).date : v; return typeof x === "number" ? x : /^\d{13}$/.test(String(x)) ? Number(x) : /^\d{4}-\d\d-\d\d$/.test(String(x)) ? new Date(x + "T00:00").getTime() : Date.parse(String(x)); };
    let odd = false;
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (typeof v !== "object" || v === null) return;
      const x = v as Json, a = x.start ?? x.startTime, b = x.end ?? x.endTime;
      if (a === undefined || b === undefined) return Object.values(x).forEach(walk);
      const at = time(a), end = time(b);
      if (!(end > at)) odd = true; else if (!/^free$/i.test(String(x.status ?? "")) && end > from && at < to) out.push(block(at, end));
    };
    walk(got);
    // An answer in a form that is not known is not an empty calendar.
    if (odd || (out.length === 0 && /\d{4}-\d\d-\d\dT|\d{13}/.test(JSON.stringify(got)) && !/"free"/i.test(JSON.stringify(got)))) throw new Unseen("failed");
    return out;
  }
  /** People in the directory whose name fits, by their id. */
  private async listed(query: string, fits: (name: string) => boolean): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (typeof v !== "object" || v === null) return;
      const x = v as Json, id = x.openDingTalkId, name = [x.orgUserName, x.name, x.nick, x.userName].find((n): n is string => typeof n === "string" && n !== "" && fits(n));
      if (typeof id === "string" && DINGTALK_USER_RE.test(id) && !this.mine.has(id) && name !== undefined) found.set(id, name);
      Object.values(x).forEach(walk);
    };
    walk(await this.call("contact", "user", "search", "--query", query));
    return found;
  }
  override book: Book = "directory";
  override async whois(query: string): Promise<Folk[]> {
    const q = query.trim();
    if (q === "") return [];
    await this.who(); // the user is not offered to themselves
    return [...await this.listed(q, (n) => n.toLowerCase().includes(q.toLowerCase()))].slice(0, 20).map(([peer, name]) => ({ peer, name }));
  }
  /** The same, with the chat the user has with them. chat is empty where there is none. */
  private async people(query: string, fits: (name: string) => boolean): Promise<Target[]> {
    return Promise.all([...await this.listed(query, fits)].slice(0, 5).map(async ([peer, name]) => {
      const chat = deepFind(await this.call("chat", "conversation-info", "--open-dingtalk-id", peer), ["openConversationId", "conversationId"]);
      return { scope: "person" as const, chat: typeof chat === "string" && DINGTALK_CHAT_RE.test(chat) ? chat : "", name, peer, since: 0 };
    }));
  }
  async search(scope: Target["scope"], query: string): Promise<Hit[]> {
    const q = query.trim().toLowerCase(), fits = (n: string) => n.toLowerCase().includes(q);
    if (q === "") return [];
    if (scope === "group") return (await this.inGroups("+chat-search", "--query=" + query.trim(), "--limit", "50")).filter((t) => fits(t.name));
    const recent = (await this.recent(scope)).filter((t) => fits(t.name)), more = await this.people(query.trim(), fits);
    return [...new Map([...more, ...recent].filter((t) => t.chat !== "").map((t) => [t.chat, t])).values()];
  }
  async resolve(scope: Target["scope"], name: string): Promise<Target> {
    const l = detectLang();
    await this.who();
    if (scope === "group") {
      // Without this the user's own words there would be answered as somebody else's.
      await this.sureOfSelf();
      const hits = new Map((await this.search(scope, name)).filter((t) => t.name === name).map((t) => [t.chat, t]));
      if (hits.size !== 1) throw new (hits.size > 0 ? Several : Error)(setup[l].exact);
      return { ...[...hits.values()][0]!, since: this.now() };
    }
    const known = await this.people(name, (n) => n === name), recent = (await this.recent(scope)).filter((t) => t.name === name);
    const hits = new Map([...known, ...recent].map((t) => [t.peer!, t]));
    if (hits.size !== 1) throw new (hits.size > 0 ? Several : Error)(setup[l].exact);
    const t = [...hits.values()][0]!;
    if (t.chat === "") throw Error(setup[l].chat);
    return { ...t, since: this.now() };
  }

  /** Which id of theirs a chat takes is found out once; where DingTalk names no chat for it, nothing can be read back. */
  private room?: { peer: string; chat?: string };
  itself(chat: string, peer: string): boolean { return this.mine.has(peer) || (chat !== "" && chat === this.room?.chat); }
  async ownChat(): Promise<OwnChat | null> {
    if (!this.owner) return null;
    await this.who();
    if (!this.room) for (const peer of [...this.mine].reverse()) {
      if (!DINGTALK_USER_RE.test(peer) || peer === this.owner.split(":")[1]) continue; // the user id is no openDingTalkId
      const chat = deepFind(await this.call("chat", "conversation-info", "--open-dingtalk-id", peer).catch(() => ({})), ["openConversationId", "conversationId"]);
      if (typeof chat === "string" && DINGTALK_CHAT_RE.test(chat)) { this.room = { peer, chat }; break; }
      this.room ??= { peer };
    }
    const to = this.room;
    if (!to) return null;
    return {
      send: async (text, id) => { await this.deliver(to.chat ?? "", to.peer, text, id, true); },
      ...(to.chat === undefined ? {} : { read: async (since: number) => {
        const sent = new Set(this.sent().map((x) => x.id)), rows = listOf(await this.call("chat", "+chat-messages", "--group", to.chat!, "--limit", String(PAGE), "--no-reactions"), ["messages", "items", "list"]);
        return rows.flatMap((raw) => {
          const m = toMessage(raw), at = Number((m as { time?: number } | null)?.time);
          // What a program sent carries DingTalk's own sign for that.
          return m === null || !(at >= Math.floor(since / 1000) * 1000) || sent.has(m.message_id!) || !this.mine.has(m.sender?.id ?? "") || (typeof raw.messageAiSendFlag === "string" && raw.messageAiSendFlag !== "") ? [] : [{ id: m.message_id!, at, text: (m.content ?? "").trim() }];
        });
      } }),
    };
  }
  /** id makes a repeated send harmless: DingTalk takes each only once. */
  protected async deliver(chat: string, peer: string | undefined, text: string, id: string, approved = false): Promise<string | null> {
    if (peer === undefined ? !DINGTALK_CHAT_RE.test(chat) : !DINGTALK_USER_RE.test(peer)) throw Error("Unknown recipient");
    if (this.resting) throw new NotSent("Not sent: " + texts.en.limit);
    const to = { chat, person: peer === undefined ? undefined : "dingtalk:" + peer, approved };
    const r = parseDws(await this.run(["chat", "+messages-send", ...(peer === undefined ? ["--group", chat] : ["--open-dingtalk-id", peer]), "--text=" + outgoing(text, to), "--uuid", id, "--ai-tag=" + isMarked(to), "--wait-delivery", "--yes", "--profile", this.owner, "--format", "json"]));
    this.went(chat);
    if (!r.ok) {
      const why = r.error.subtype || r.error.type;
      // Refused before it went anywhere. Everything else may have gone out: the history tells.
      if (this.slower(r.error) || r.error.auth || r.error.exit === 127 || /^validation$/i.test(r.error.type)) throw new NotSent("Not sent (" + why + ")");
      throw Error("Unconfirmed send (" + why + "). It may have gone out: read the chat before sending again. Request " + id);
    }
    const message = deepFind(r.value, ["openMessageId", "messageId"]);
    if (typeof message !== "string" || !DINGTALK_MESSAGE_RE.test(message)) return null; // the history is compared by its text
    this.wrote({ id: message, text: unmark(text) }, chat, peer);
    return message;
  }
}

export class DingtalkDesk extends TalkDesk<DingtalkApi> {
  override app = "dingtalk" as const;
  /** Off until the record of dws tells what it sent: a session can leave out the sign that a program wrote. ownChat() reads already. */
  readonly hears = false;
  protected platform = DINGTALK_CHAT;
  protected words = { login: (l: Locale) => texts[l].login, check: "check dws", named: /(整个|全部|所有|全|all\s+)?\s*(?:钉钉|dingtalk)$/i };
  constructor(api: DingtalkApi, dir = join(home(), "dingtalk"), listen?: Listen) { super(api, dir, listen); }
}

/** Null where dws is not installed. */
export function dingtalkDesk(env: NodeJS.ProcessEnv = process.env): DingtalkDesk | null {
  const bin = dwsPath(env);
  if (bin === null) return null;
  // Old pictures go without holding the start up.
  setTimeout(() => { try { sweepMedia(env); } catch { /* next start */ } }, 30_000).unref?.();
  // The whole service waits for this one, Lark and WeChat too: it only reads this computer, and gets little time.
  const sync = dwsSync(bin, env, 5_000), who = ["profile", "list", "--format", "json"];
  return new DingtalkDesk(new DingtalkApi(dwsRunner(bin, env), () => sync(who), undefined, () => dwsRunner(bin, env, LOOK_MS)(who)), undefined,
    (profile, ring) => listenDingtalk({ bin, env, ring, profile, log: (line) => console.error("dingtalk " + line) }));
}

/** shikigami dingtalk oncall … */
export async function dingtalkOncall(args: string[], session?: (explicit?: string) => string): Promise<void> {
  return talkOncall(dingtalkDesk(), texts[detectLang()].missing, args, session);
}
