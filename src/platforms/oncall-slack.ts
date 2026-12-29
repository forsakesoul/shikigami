// On-call for Slack: direct chats, as the user themselves, on the shared desk (oncall-side.ts). A new account starts on trial.
//
// Slack may ration reading: an app that counts as commercially distributed gets one page of 15 messages a minute, for all
// chats together. Then what the events brought is used between two reads, as long as their line never broke, and a chat
// is read back to where the last reading ended before anything is answered. What cannot be closed becomes a gap, which
// the user is told of.
import { join } from "node:path";
import { detectLang, localeOf, type Locale } from "../i18n.ts";
import { outgoing, unmark, unmarked } from "../mark.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { NotSent, Several } from "./lark/oncall-api.ts";
import type { Hit } from "./lark/oncall-menu.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { setup } from "./lark/oncall-setup.ts";
import { home } from "./lark/oncall.ts";
import type { OwnChat } from "./own-chat.ts";
import { AppTrouble, TalkApi, TalkDesk, talkOncall, type Listen } from "./oncall-side.ts";
import { SLACK_CHAT, SLACK_CHAT_RE, SLACK_TS_RE, SLACK_USER_RE, slackId, slackJson, slackRunner, toSlackMessage, tsPosition } from "./slack/chat.ts";
import { appTokenFile, slackAccount, userTokenFile, type SlackAccount } from "./slack/connect.ts";
import { listenSlack, type SlackEars } from "./slack/events.ts";
import type { ChatError, CliRun } from "./types.ts";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const text = (...v: unknown[]): string => v.find((x): x is string => typeof x === "string" && x !== "") ?? "";
const POST = "chat.postMessage";
const PAGE = 100;
/** What Slack gives at most where it rations. */
const RATION = 15;
const SLOW_MS = 30 * 60_000;
/** Messages kept of a chat, and how far back a reading goes to meet the last one. */
const HOLD = 400;
const FIRST = 50;
/** Rationed: a reading serves this long, else the check before a send could never follow the reading that led to it. */
const SERVES_MS = 75_000;
/** The events are not taken at their word: all chats are looked at this often anyway. */
const SWEEP_MS = 10 * 60_000;
const PEOPLE_MS = 10 * 60_000;
const CHATS_MS = 60_000;
/** Chats asked for their last message at a time. */
const LOOKS = 12;

const texts: Record<Locale, { login: string; tool: (why: string) => string; limit: string; groups: string; missing: string; deaf: string }> = {
  en: { login: "Slack is not connected, or not any more: shikigami slack connect", tool: (w) => "Slack answered: " + w, limit: "Slack asks for fewer requests. On-call goes on by itself, and answers may take some minutes", groups: "On-call in Slack covers direct chats only so far", missing: "Slack is not connected yet: shikigami slack connect", deaf: "Slack does not announce all messages, so it is looked at regularly instead. Creating the app anew with shikigami slack connect may help" },
  zh: { login: "Slack 没有连接，或者连接已失效：shikigami slack connect", tool: (w) => "Slack 返回：" + w, limit: "Slack 提示请求太频繁，值班会自动接着跑，回复可能要晚几分钟", groups: "Slack 值班目前只接管私聊，频道还不行", missing: "还没有连接 Slack：shikigami slack connect", deaf: "Slack 的即时通知会漏消息，已改成定时查看。用 shikigami slack connect 重新建一个应用也许能解决" },
  ja: { login: "Slack が未接続か、接続が切れています: shikigami slack connect", tool: (w) => "Slack の応答: " + w, limit: "Slack からリクエストが多すぎると返されました。当番は自動で続き、返信が数分遅れることがあります", groups: "Slack の当番は今のところ個人チャットだけです", missing: "Slack が未接続です: shikigami slack connect", deaf: "Slack の通知に抜けがあるため、定期的な確認に切り替えました。shikigami slack connect でアプリを作り直すと直ることがあります" },
  es: { login: "Slack no está conectado, o ya no: shikigami slack connect", tool: (w) => "Slack respondió: " + w, limit: "Slack pide menos solicitudes. La guardia sigue sola y las respuestas pueden tardar unos minutos", groups: "Por ahora la guardia de Slack solo cubre chats directos", missing: "Slack aún no está conectado: shikigami slack connect", deaf: "Slack no avisa de todos los mensajes, así que se consulta cada cierto tiempo. Crear la app de nuevo con shikigami slack connect puede ayudar" },
};
export class SlackTrouble extends AppTrouble {}
const limitTrouble = () => new SlackTrouble((l) => texts[l].limit);

/** As Slack wants a text: only these three are special. */
export const escaped = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** As somebody reads it: links and mentions written out. */
export function readable(s: string, name: (id: string) => string | undefined = () => undefined): string {
  return s.replace(/<([^<>]+)>/g, (_, x: string) => {
    const [to = "", label] = x.split("|");
    if (to.startsWith("@")) return "@" + (label || name(to.slice(1)) || to.slice(1));
    if (to.startsWith("#")) return "#" + (label || to.slice(1));
    if (to.startsWith("!")) return label || "@" + to.slice(1).split("^")[0];
    const url = to.replace(/^mailto:/, "");
    return label && label !== url ? label + " (" + url + ")" : url;
  }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

interface Log { /** Newest first. */ rows: Json[]; /** The newest that a reading, not an event, has seen. */ seen: string; at: number }
interface Walk { rows: Json[]; cursor: string; at: number }
interface Im { chat: string; user: string; updated: number }
interface Person { id: string; names: string[]; name: string; person: boolean }

const byApp = (m: Json): boolean => m.bot_id !== undefined || m.app_id !== undefined || m.bot_profile !== undefined;

export class SlackApi extends TalkApi {
  protected title = "Slack";
  declare ears?: Pick<SlackEars, "rest" | "unbroken" | "missed">;
  /** The owner is team:user. */
  constructor(private run: CliRun, /** Who is connected, without the network. */ private account: () => SlackAccount | null, now?: () => number) { super(now); }

  /** Of the token that Slack refused last. */
  private refused = "";
  identity(): string {
    const a = this.account();
    if (a === null || a.print === this.refused) throw new SlackTrouble((l) => texts[l].login, true);
    return a.team + ":" + a.user;
  }
  private get me(): string { return this.owner.split(":")[1] ?? ""; }
  /** Asks Slack itself. */
  async alive(): Promise<boolean> {
    const a = this.account();
    if (a === null) return false;
    const r = slackJson(await this.run(["auth.test"]));
    if (!r.ok && !r.error.auth) throw this.trouble(r.error);
    this.refused = r.ok ? "" : a.print;
    return r.ok && r.value.team_id + ":" + r.value.user_id === a.team + ":" + a.user;
  }
  protected override forget(): void { this.logs.clear(); this.walks.clear(); this.waiting.clear(); this.arrived.clear(); this.told.clear(); this.queue = []; this.swept = this.queued = 0; this.mineOwn = ""; this.signed = undefined; this.ims = undefined; this.folk = undefined; this.names.clear(); }

  /** Slack counts every method for itself. */
  private limits = new Map<string, number>();
  /** Slack refused a page: until when it is asked for one a minute only. Then it is tried again. */
  private slowUntil = 0;
  private get rationed(): boolean { return this.now() < this.slowUntil; }
  private trouble(e: ChatError): SlackTrouble {
    return e.auth && e.subtype !== "missing_scope" ? new SlackTrouble((l) => texts[l].login, true) : new SlackTrouble((l) => texts[l].tool((e.subtype || e.message || e.type).slice(0, 120)));
  }
  private limited(method: string): boolean { return this.now() < (this.limits.get(method) ?? 0); }
  private failed(method: string, e: ChatError, stdout: string): void {
    if (e.subtype === "ratelimited") {
      let wait = 0;
      try { wait = Number((JSON.parse(stdout) as Json).retry_after); } catch { /* the default */ }
      this.limits.set(method, this.now() + (wait > 0 ? Math.min(wait, 600) : 60) * 1000);
      if (method === "conversations.history") this.slowUntil = this.now() + SLOW_MS;
    } else if (e.auth && e.subtype !== "missing_scope") this.refused = this.account()?.print ?? "";
  }
  private async call(method: string, ...params: string[]): Promise<Json> {
    if (!this.owner) throw new SlackTrouble((l) => texts[l].login, true);
    if (this.limited(method)) throw limitTrouble();
    const owner = this.owner, out = await this.run([method, ...params]), r = slackJson(out);
    if (owner !== this.owner) throw Error("Slack account changed");
    if (r.ok) {
      if (method === "conversations.history" && this.rationed) this.limits.set(method, this.now() + 60_000);
      return r.value;
    }
    this.failed(method, r.error, out.stdout);
    throw r.error.subtype === "ratelimited" ? limitTrouble() : this.trouble(r.error);
  }
  private async every(method: string, key: string, most: number, ...params: string[]): Promise<Json[]> {
    const out: Json[] = [];
    for (let i = 0, cursor = ""; i < most; i++) {
      const r = await this.call(method, ...params, "limit=200", ...(cursor ? ["cursor=" + cursor] : []));
      out.push(...list(r[key]));
      cursor = next(r);
      if (cursor === "") break;
    }
    return out;
  }

  // Reading
  private logs = new Map<string, Log>();
  private walks = new Map<string, Walk>();
  /** Rationed: chats that wait to be read, the one waiting longest first, with when they last asked. */
  private waiting = new Map<string, number>();
  private myTurn(chat: string): boolean {
    if (!this.rationed) return true;
    for (const [c, at] of this.waiting) if (this.now() - at > 2 * 60_000) this.waiting.delete(c);
    const first = this.waiting.keys().next().value;
    return !this.limited("conversations.history") && (first === undefined || first === chat);
  }
  protected size = HOLD;
  protected async load(chat: string, peer?: string): Promise<LarkMessage[]> {
    if (!SLACK_CHAT_RE.test(chat)) throw Error("Invalid Slack chat");
    const log = this.logs.get(chat);
    if (!this.myTurn(chat)) {
      if (log && !this.walks.has(chat) && (this.ears?.unbroken(log.at) || this.now() - log.at < SERVES_MS)) return this.turned(log.rows, chat, peer);
      this.waiting.set(chat, this.now());
      throw limitTrouble();
    }
    const from = this.walks.get(chat), walk: Walk = from ?? { rows: [], cursor: "", at: this.now() };
    const bottom = log ? tsPosition(log.seen) : 0;
    let met = false;
    while (!met) {
      let r: Json;
      try { r = await this.call("conversations.history", "channel=" + chat, "limit=" + (this.rationed ? RATION : PAGE), ...(walk.cursor ? ["cursor=" + walk.cursor] : [])); }
      catch (e) {
        if (this.limited("conversations.history")) { if (walk.rows.length > 0) this.walks.set(chat, walk); this.waiting.set(chat, this.now()); }
        else this.walks.delete(chat);
        throw e;
      }
      walk.rows.push(...list(r.messages).filter((m) => typeof m.ts === "string" && SLACK_TS_RE.test(m.ts)));
      walk.cursor = next(r);
      const last = walk.rows.at(-1)?.ts as string | undefined;
      met = walk.cursor === "" || r.has_more === false || (log ? last !== undefined && tsPosition(last) <= bottom : walk.rows.length >= FIRST);
      if (walk.rows.length >= HOLD) break; // the desk sees that its place is missing, and tells the user
    }
    this.walks.delete(chat);
    this.waiting.delete(chat);
    this.compare(chat, walk.rows[0]);
    const oldest = walk.rows.at(-1)?.ts as string | undefined;
    const older = met && log && oldest !== undefined ? log.rows.filter((m) => tsPosition(m.ts as string) < tsPosition(oldest)) : [];
    const seen = (walk.rows[0]?.ts as string | undefined) ?? "0.000000";
    // What events brought while this was read stays on top.
    const newer = this.ears?.unbroken(walk.at) ? (this.logs.get(chat)?.rows ?? []).filter((m) => tsPosition(m.ts as string) > tsPosition(seen)) : [];
    const rows = [...newer, ...walk.rows, ...older].slice(0, HOLD);
    this.logs.delete(chat);
    this.logs.set(chat, { rows, seen, at: walk.at });
    if (this.logs.size > 100) this.logs.delete(this.logs.keys().next().value!);
    // It took more than one turn: what was written meanwhile is on top.
    if (from) return this.load(chat, peer);
    await this.named([...rows.slice(0, 30).map((m) => m.user), peer]);
    return this.turned(rows, chat, peer);
  }
  async during(chat: string, from: number, to: number, peer?: string): Promise<LarkMessage[]> {
    if (!SLACK_CHAT_RE.test(chat)) throw Error("Invalid Slack chat");
    const rows: Json[] = [], log = this.logs.get(chat);
    if (this.rationed || this.limited("conversations.history")) {
      // What Slack still allows is for answering. What was read for that will do, as far as it goes back.
      const last = log?.rows.at(-1)?.ts as string | undefined;
      if (!log || last === undefined || (Number(last) * 1000 > from && log.rows.length >= FIRST)) throw limitTrouble();
      rows.push(...log.rows);
    } else for (let i = 0, cursor = ""; i < 10; i++) {
      const r = await this.call("conversations.history", "channel=" + chat, "limit=" + PAGE, "oldest=" + (from / 1000).toFixed(6), "latest=" + (to / 1000).toFixed(6), "inclusive=true", ...(cursor ? ["cursor=" + cursor] : []));
      rows.push(...list(r.messages).filter((m) => typeof m.ts === "string" && SLACK_TS_RE.test(m.ts)));
      cursor = next(r);
      if (cursor === "" || r.has_more === false) break;
    }
    await this.named([...rows.slice(0, 30).map((m) => m.user), peer]);
    return this.turned(rows, chat, peer);
  }
  /** The newest message of a chat that an event told of. */
  private told = new Map<string, number>();
  /** Somebody else's message that was found by reading: if no event told of it, the line is not to be relied on. */
  private compare(chat: string, m: unknown): void {
    if (!isObject(m) || m.user === this.me || typeof m.ts !== "string" || !SLACK_TS_RE.test(m.ts) || tsPosition(m.ts) <= (this.told.get(chat) ?? 0)) return;
    this.ears?.missed(Number(m.ts) * 1000);
  }
  /** What an event says. Only added to a chat that was read before. */
  note(e: Json): void {
    const chat = e.channel as string, log = this.logs.get(chat), kind = text(e.subtype);
    if (e.channel_type === "im" && kind !== "message_deleted" && kind !== "message_changed" && e.user !== this.me) { this.arrived.delete(chat); this.arrived.set(chat, this.now()); if (this.arrived.size > 500) this.arrived.delete(this.arrived.keys().next().value!); }
    if (typeof e.ts === "string" && SLACK_TS_RE.test(e.ts)) { this.told.set(chat, Math.max(this.told.get(chat) ?? 0, tsPosition(e.ts))); if (this.told.size > 2_000) this.told.delete(this.told.keys().next().value!); }
    if (!log) return;
    if (kind === "message_deleted") log.rows = log.rows.filter((m) => m.ts !== e.deleted_ts);
    else if (kind === "message_changed") { const m = e.message; if (isObject(m)) log.rows = log.rows.map((x) => (x.ts === m.ts ? m : x)); }
    else if (typeof e.ts === "string" && SLACK_TS_RE.test(e.ts) && !(typeof e.thread_ts === "string" && e.thread_ts !== e.ts && kind !== "thread_broadcast") && !log.rows.some((m) => m.ts === e.ts))
      log.rows = [e, ...log.rows].sort((a, b) => tsPosition(b.ts as string) - tsPosition(a.ts as string)).slice(0, HOLD);
  }
  /** Newest first, with the user's own messages under the owner. */
  private turned(rows: Json[], chat: string, peer?: string): LarkMessage[] {
    const sent = new Map(this.sent().map((x) => [x.id, x.text]));
    return unmarked(rows.flatMap((raw) => {
      const m = toSlackMessage(raw, chat);
      if (m === null) return [];
      const from = text(raw.user, raw.bot_id), own = from === this.me, ours = sent.get(m.message_id!), files = list(raw.files);
      const type = m.msg_type === "system" ? "system" : files.length > 0 ? (files.every((f) => text(f.mimetype).startsWith("image/")) ? "image" : "file") : "text";
      const content = ours ?? readable(m.content ?? "", (id) => this.names.get(id)?.name).trim();
      return [{
        ...m, msg_type: type, thread_id: null,
        content: [content, ...files.map((f) => "[" + text(f.name, f.title, "file") + "]")].filter(Boolean).join("\n"),
        // A program that writes as the other person is an AI of theirs, or the like.
        sender: { id: own ? this.owner : from || undefined, name: m.sender?.name ?? this.names.get(from)?.name, sender_type: type !== "system" && raw.user === undefined ? "bot" : "user", ...(!own && raw.bot_id !== undefined && from === peer ? { is_agent: true } : {}) },
      } as LarkMessage];
    }), this.owner);
  }

  // People and chats
  private names = new Map<string, Person>();
  private person(u: Json): Person {
    const p = isObject(u.profile) ? u.profile : {}, names = [p.display_name, p.real_name, u.real_name, u.name].filter((x): x is string => typeof x === "string" && x !== "");
    return { id: text(u.id), names, name: names[0] ?? text(u.id), person: u.is_bot !== true && u.deleted !== true && u.id !== "USLACKBOT" };
  }
  private async named(ids: unknown[]): Promise<void> {
    for (const id of new Set(ids)) {
      if (typeof id !== "string" || !SLACK_USER_RE.test(id) || this.names.has(id)) continue;
      try { const u = (await this.call("users.info", "user=" + id)).user; if (isObject(u)) this.names.set(id, this.person(u)); } catch (e) { if (e instanceof SlackTrouble && e.login) throw e; /* the id will do */ }
    }
  }
  private ims?: { at: number; list: Im[] };
  /** The direct chats the user has, the last used first as far as Slack says. */
  private async direct(): Promise<Im[]> {
    if (this.ims && this.now() - this.ims.at < CHATS_MS) return this.ims.list;
    const rows = await this.every("users.conversations", "channels", 5, "types=im", "exclude_archived=true");
    const ims = rows.flatMap((c) => (typeof c.id === "string" && c.id.startsWith("D") && typeof c.user === "string" && c.user !== this.me && c.user !== "USLACKBOT" && c.is_user_deleted !== true ? [{ chat: c.id, user: c.user, updated: Number(c.updated) || 0 }] : []));
    this.ims = { at: this.now(), list: ims.sort((a, b) => b.updated - a.updated) };
    return this.ims.list;
  }
  private async target(im: Im, since = 0): Promise<Target[]> {
    await this.named([im.user]);
    const p = this.names.get(im.user);
    return p?.person ? [{ scope: "person", chat: im.chat, name: p.name, peer: im.user, since }] : [];
  }
  private folk?: { at: number; list: Person[] };
  private async people(): Promise<Person[]> {
    if (this.folk && this.now() - this.folk.at < PEOPLE_MS) return this.folk.list;
    const all = (await this.every("users.list", "members", 20)).map((u) => this.person(u)).filter((p) => p.person && p.id !== this.me);
    for (const p of all) this.names.set(p.id, p);
    this.folk = { at: this.now(), list: all };
    return all;
  }
  private async chatWith(user: string): Promise<string> {
    try { const c = (await this.call("conversations.open", "users=" + user, "prevent_creation=true", "return_im=true")).channel; return isObject(c) && typeof c.id === "string" && SLACK_CHAT_RE.test(c.id) ? c.id : ""; }
    catch (e) { if (e instanceof SlackTrouble && !e.login && !this.limited("conversations.open")) return ""; throw e; }
  }

  private arrived = new Map<string, number>();
  private queue: Im[] = [];
  private floor = 0;
  private queued = 0;
  /** When the look at all chats that was finished last began. */
  private swept = 0;
  protected override get unfinished(): boolean { return this.queue.length > 0; }
  protected async wroteIn(from: number, _until: number, since: number): Promise<Target[]> {
    const out = new Map<string, Target>();
    // What is found late counts from when it was written, not from this look.
    const add = async (chat: string, start: number, user?: string) => {
      const im = user ? { chat, user, updated: 0 } : (await this.direct()).find((x) => x.chat === chat);
      if (im) for (const t of await this.target(im, Math.max(this.began(), Math.min(since, start)))) out.set(chat, t);
    };
    // Without a line that held since the last look at all of them, every chat is asked, some at a time. With one, now and then.
    if (this.queue.length === 0 && !(this.swept > 0 && this.ears?.unbroken(this.swept) && this.now() - this.swept < SWEEP_MS)) {
      this.queue = [...(await this.direct())];
      this.floor = Math.min(from, this.queued || from);
      this.queued = this.now();
      if (this.queue.length === 0) this.swept = this.queued;
    }
    for (let i = 0; i < LOOKS && this.queue.length > 0; i++) {
      const im = this.queue[0]!, c = (await this.call("conversations.info", "channel=" + im.chat)).channel;
      this.queue.shift();
      const last = isObject(c) && isObject(c.latest) ? c.latest : {};
      this.compare(im.chat, last);
      if (typeof last.ts === "string" && SLACK_TS_RE.test(last.ts) && Number(last.ts) * 1000 >= this.floor && last.user !== this.me) await add(im.chat, this.floor, im.user);
      if (this.queue.length === 0) this.swept = this.queued;
    }
    for (const [chat, at] of this.arrived) if (at >= from) await add(chat, from);
    return [...out.values()];
  }
  async recent(scope: Target["scope"]): Promise<Target[]> {
    if (scope === "group") return [];
    return (await Promise.all((await this.direct()).slice(0, 30).map((im) => this.target(im)))).flat();
  }
  async search(scope: Target["scope"], query: string): Promise<Hit[]> {
    const q = query.trim().toLowerCase();
    if (scope === "group" || q === "") return [];
    const hits = (await this.people()).filter((p) => p.names.some((n) => n.toLowerCase().includes(q))).slice(0, 8);
    return (await Promise.all(hits.map(async (p) => ({ scope: "person" as const, chat: await this.chatWith(p.id), name: p.name, peer: p.id, since: 0 })))).filter((t) => t.chat !== "");
  }
  async resolve(scope: Target["scope"], name: string): Promise<Target> {
    const l = detectLang();
    if (scope === "group") throw new SlackTrouble((x) => texts[x].groups);
    const fits = (await this.people()).filter((p) => p.names.includes(name));
    // Somebody whose display name it is comes before those who only have it as their full name.
    const first = fits.filter((p) => p.name === name), hits = first.length > 0 ? first : fits;
    if (hits.length !== 1) throw new (hits.length > 0 ? Several : Error)(setup[l].exact);
    const chat = await this.chatWith(hits[0]!.id);
    if (chat === "") throw Error(setup[l].chat);
    return { scope, chat, name, peer: hits[0]!.id, since: this.now() };
  }

  private mineOwn = "";
  /** Does Slack name the app on what was sent with this token? Seen on a message of our own: without that nobody could tell the user from a session. */
  private signed?: boolean;
  private async signs(): Promise<boolean> {
    const last = this.sent().at(-1)?.id.split("/");
    if (this.signed === undefined && last?.length === 2) {
      const raw = list((await this.call("conversations.history", "channel=" + last[0], "latest=" + last[1], "oldest=" + last[1], "inclusive=true", "limit=1")).messages).find((m) => m.ts === last[1]);
      if (raw) this.signed = byApp(raw);
    }
    return this.signed === true;
  }
  itself(chat: string, peer: string): boolean { return peer === this.me || (chat !== "" && chat === this.mineOwn); }
  /** The user's chat with themselves. */
  async ownChat(): Promise<OwnChat | null> {
    if (!this.owner) return null;
    const chat = this.mineOwn ||= await this.chatWith(this.me);
    if (chat === "") return null;
    return {
      send: async (body, id) => { await this.deliver(chat, this.me, body, id, true); },
      // Where Slack rations reading, the chats with others need all of it.
      ...(this.rationed || !(await this.signs().catch(() => false)) ? {} : { read: async (since: number) =>
        list((await this.call("conversations.history", "channel=" + chat, "limit=" + PAGE, "oldest=" + (Math.floor(since / 1000) + ".000000"))).messages).flatMap((raw) => {
          const m = toSlackMessage(raw, chat);
          return m === null || raw.user !== this.me || byApp(raw) || m.msg_type !== "text" || m.deleted ? [] : [{ id: m.message_id!, at: tsPosition(raw.ts as string) / 1000, text: readable(m.content ?? "").trim() }];
        }) }),
    };
  }
  protected async deliver(chat: string, peer: string | undefined, body: string, id: string, approved = false): Promise<string | null> {
    if (peer === undefined || !SLACK_USER_RE.test(peer) || !SLACK_CHAT_RE.test(chat)) throw Error("Unknown recipient");
    if (this.limited(POST)) throw new NotSent("Not sent: " + texts.en.limit);
    const out = await this.run([POST, "channel=" + chat, "text=" + escaped(outgoing(body, { chat, person: "slack:" + peer, approved }))]), r = slackJson(out);
    this.went(chat);
    if (!r.ok) {
      this.failed(POST, r.error, out.stdout);
      const why = r.error.subtype;
      // Slack said no, so nothing went out. Without an answer, or with trouble of its own, it may have: the history tells.
      if (why !== "" && !/^(?:internal_error|fatal_error|request_timeout|service_unavailable|team_added_to_org)$/.test(why)) throw new NotSent("Not sent (" + why + ")");
      throw Error("Unconfirmed send (" + (why || r.error.type) + "). It may have gone out: read the chat before sending again. Request " + id);
    }
    if (typeof r.value.ts !== "string" || !SLACK_TS_RE.test(r.value.ts)) return null;
    const message = slackId(chat, r.value.ts);
    this.wrote({ id: message, text: unmark(body) }, chat, peer);
    return message;
  }
}
const next = (r: Json): string => (isObject(r.response_metadata) ? text(r.response_metadata.next_cursor) : "");

export class SlackDesk extends TalkDesk<SlackApi> {
  override app = "slack" as const;
  readonly hears = true;
  protected platform = SLACK_CHAT;
  protected words = { login: (l: Locale) => texts[l].login, check: "check Slack", named: /(整个|全部|所有|全|all\s+)?\s*slack$/i };
  constructor(api: SlackApi, dir = join(home(), "slack"), listen?: Listen) { super(api, dir, listen); }
  override address(chat: string): string | undefined {
    const team = (this.plan() as ReturnType<SlackDesk["plan"]> | undefined)?.owner.split(":")[0];
    return team && SLACK_CHAT_RE.test(chat) ? "slack://channel?team=" + team + "&id=" + chat : undefined;
  }
  /** Slack's events were found to miss messages: said to the user, since answers then take a little longer. */
  deaf(on: boolean): void { if ((this.get("deaf") === true) !== on) this.set("deaf", on || null); }
  signin(l: Locale): string { return this.words.login(l); }
  note(l: Locale): string | undefined { return this.get("deaf") === true ? texts[l].deaf : undefined; }
  override checked() { const note = this.note(localeOf(this.get("locale"))); return { ...super.checked(), ...(note ? { note } : {}) }; }
  /** Nobody is answered any more, and nothing is left of who was connected. */
  disconnected(): boolean {
    const p = this.plan() as ReturnType<SlackDesk["plan"]> | undefined;
    if (!p) return false;
    this.applySelection(p, "stop");
    this.db.run("delete from local where k='plan'");
    this.deaf(false);
    return true;
  }
}

/** There from the start: Slack can be connected while the service runs. */
export function slackDesk(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): SlackDesk {
  const api = new SlackApi(slackRunner(userTokenFile(env), fetchImpl), () => slackAccount(env)), tokenFile = appTokenFile(env);
  const desk: SlackDesk = new SlackDesk(api, undefined, (owner, ring) =>
    listenSlack({ run: slackRunner(tokenFile, fetchImpl), tokenFile, team: owner.split(":")[0]!, ring, message: (e) => api.note(e), deaf: (on) => desk.deaf(on), log: (line) => console.error("slack " + line) }));
  return desk;
}

/** shikigami slack oncall … */
export async function slackOncall(args: string[], session?: (explicit?: string) => string): Promise<void> {
  return talkOncall(slackAccount() === null ? null : slackDesk(), texts[detectLang()].missing, args, session);
}
