// On-call for DingTalk: the same receiver as Lark (lark/oncall.ts) with its own coverage and database. Direct chats only.
// A new account starts on trial: replies are written and shown, and nothing is sent until the user ends the trial.
// Events (dingtalk/events.ts) only say that a chat has something new. What counts is the chat's history, which is also
// read once a minute without them.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { APPS, detectLang, localeOf, type Locale } from "../i18n.ts";
import { isMarked, outgoing, unmark, unmarked } from "../mark.ts";
import { limited } from "../wake-cli.ts";
import { readState, type Watch } from "../wake.ts";
import { DINGTALK_CHAT, DINGTALK_CHAT_RE, DINGTALK_MESSAGE_RE, DINGTALK_USER_RE } from "./dingtalk/chat.ts";
import { selfIds } from "./dingtalk/cli.ts";
import { deepFind, dwsPath, dwsRunner, dwsSync, listOf, parseDws } from "./dingtalk/dws.ts";
import { ANY, listenDingtalk, type DingtalkEars } from "./dingtalk/events.ts";
import { toMessage } from "./dingtalk/normalize.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { memory } from "./lark/memory.ts";
import { NotSent, Several, type DeskApi } from "./lark/oncall-api.ts";
import type { Hit } from "./lark/oncall-menu.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { note, say, trial, trusted } from "./lark/oncall-session.ts";
import { setup } from "./lark/oncall-setup.ts";
import { Desk, home } from "./lark/oncall.ts";
import type { ChatError, CliResult, CliRun } from "./types.ts";

type Json = Record<string, unknown>;
const PAGE = 50;
/** Without events a chat is read this often, and right after a send until the message shows. */
const PLAIN_MS = 10_000;
const SENT_MS = 60_000;
/** All chats at once, without events. */
const LOOK_MS = 15_000;
/** How far back somebody to choose from may have written. */
const RECENT_MS = 3 * 24 * 60 * 60_000;
/** After DingTalk said that this is too often. Doubles up to the last. */
const LIMIT_MS = [60_000, 10 * 60_000];
const LOGIN_MS = 2 * 60_000;
const WHO_MS = 10 * 60_000;
const KEEP = 200;

const texts: Record<Locale, { login: string; tool: (why: string) => string; limit: string; groups: string; self: string; missing: string }> = {
  en: { login: "DingTalk is not signed in: dws auth login", tool: (w) => "dws failed: " + w, limit: "DingTalk asks for fewer requests. On-call goes on by itself in a few minutes", groups: "On-call in DingTalk covers direct chats only so far", self: "Cannot tell yet which DingTalk messages are your own. Name the person instead: cover <name>", missing: "DingTalk on-call needs dws: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  zh: { login: "钉钉没有登录：dws auth login", tool: (w) => "dws 出错：" + w, limit: "钉钉提示操作太频繁，过几分钟值班会自动接着跑", groups: "钉钉值班目前只接管私聊，群还不行", self: "还认不出钉钉里哪些消息是你自己发的，请点名接管：cover <名字>", missing: "钉钉值班需要 dws：https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  ja: { login: "DingTalk にログインしていません: dws auth login", tool: (w) => "dws のエラー: " + w, limit: "DingTalk からリクエストが多すぎると返されました。数分後に自動で再開します", groups: "DingTalk の当番は今のところ個人チャットだけです", self: "DingTalk のどのメッセージがあなたのものかまだ判別できません。相手を指定してください: cover <名前>", missing: "DingTalk の当番には dws が必要です: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
  es: { login: "DingTalk no tiene la sesión iniciada: dws auth login", tool: (w) => "dws falló: " + w, limit: "DingTalk pide menos solicitudes. La guardia sigue sola en unos minutos", groups: "Por ahora la guardia de DingTalk solo cubre chats directos", self: "Aún no se sabe qué mensajes de DingTalk son tuyos. Indica la persona: cover <nombre>", missing: "La guardia de DingTalk necesita dws: https://github.com/DingTalk-Real-AI/dingtalk-workspace-cli" },
};
/** Why dws gave up, in the language of whoever reads it. */
export class DingtalkTrouble extends Error {
  constructor(readonly text: (l: Locale) => string, readonly login = false) { super(text(detectLang())); }
}
const trouble = (e: ChatError): DingtalkTrouble =>
  e.auth ? new DingtalkTrouble((l) => texts[l].login, true) : new DingtalkTrouble((l) => texts[l].tool([e.type, e.subtype, e.message].filter(Boolean).join(", ").slice(0, 120)));

/** The types that are text to a reader. DingTalk sends most texts as Markdown. */
const TEXT = /^(?:text|markdown|richtext|reply)$/i;
/** Pictures and files come as a text that only names them. */
const NAMED = /^\s*\[(图片|语音|视频|文件)(?:消息)?\](?:\([^)]*\)|\s|$)/;
const KIND: Record<string, string> = { 图片: "image", 语音: "audio", 视频: "media", 文件: "file" };
/** With DingTalk's own zone, whole seconds. */
const clock = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19) + "+08:00";

interface Page { at: number; messages: LarkMessage[] }
export interface Sent { id: string; text: string }

export class DingtalkApi implements DeskApi {
  /** corpId:userId. Every call names it, so that nothing is read or sent from another account signed in to dws. */
  owner = "";
  slow = false;
  /** Another account was seen: the next round starts over. */
  switched = false;
  ears?: Pick<DingtalkEars, "rest">;
  /** What went out from here, with the id DingTalk gave it. Kept by the desk. */
  sent: () => Sent[] = () => [];
  wrote: (m: Sent) => void = () => {};
  constructor(private run: CliRun, /** Reads the accounts on this computer, without the network. */ private accounts: () => CliResult, private now: () => number = Date.now) {}

  identity(): string {
    const r = parseDws(this.accounts());
    if (!r.ok) throw trouble(r.error);
    const me = listOf(r.value, ["profiles"]).find((p) => p.isCurrent === true);
    if (typeof me?.corpId !== "string" || typeof me.userId !== "string" || me.corpId === "" || me.userId === "" || me.status === "revoked") throw new DingtalkTrouble((l) => texts[l].login, true);
    return me.corpId + ":" + me.userId;
  }
  /** Another account: nothing known about the last one holds. */
  begin(owner: string): void {
    if (owner !== this.owner) { this.pages.clear(); this.known.clear(); this.hot.clear(); this.mine.clear(); this.sure = false; this.asked = this.looked = 0; this.from = undefined; }
    this.owner = owner;
    this.switched = false;
  }

  private quiet = { until: 0, times: 0 };
  private async call(...args: string[]): Promise<Json> {
    if (!this.owner) throw new DingtalkTrouble((l) => texts[l].login, true);
    if (this.now() < this.quiet.until) throw new DingtalkTrouble((l) => texts[l].limit);
    const r = parseDws(await this.run([...args, "--profile", this.owner, "--format", "json"]));
    if (r.ok) { this.quiet.times = 0; return r.value; }
    this.slower(r.error);
    throw trouble(r.error);
  }
  private slower(e: ChatError): boolean {
    if (!limited([e.type + " " + e.subtype + " " + e.message])) return false;
    this.quiet.until = this.now() + Math.min(LIMIT_MS[0]! * 2 ** this.quiet.times++, LIMIT_MS[1]!);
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

  private pages = new Map<string, Page>();
  /** Chats to read anew: until when. */
  private hot = new Map<string, number>();
  private fresh(chat: string, page: Page): boolean {
    if (this.now() < (this.hot.get(chat) ?? 0)) return false;
    return this.ears?.rest(chat, page.at) ?? this.now() - page.at < PLAIN_MS;
  }
  private async page(chat: string, peer: string | undefined, seen = false): Promise<Page> {
    const had = this.pages.get(chat);
    if (had && (seen || this.fresh(chat, had))) return had;
    if (!DINGTALK_CHAT_RE.test(chat)) throw Error("Invalid DingTalk chat");
    await this.who();
    const at = this.now(), owner = this.owner;
    const r = await this.call("chat", "+chat-messages", "--group", chat, "--limit", String(PAGE), "--no-reactions");
    if (owner !== this.owner) throw Error("DingTalk account changed");
    const messages = this.turned(listOf(r, ["messages", "items", "list"]), chat, peer);
    if (messages.some((m) => m.chat_id !== chat)) throw Error("Invalid chat response");
    const page = { at, messages };
    this.pages.delete(chat);
    this.pages.set(chat, page);
    if (this.pages.size > 100) this.pages.delete(this.pages.keys().next().value!);
    return page;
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
  async read(t: Target, seen = false): Promise<{ messages: LarkMessage[]; has_more: boolean }> {
    const { messages } = await this.page(t.chat, t.peer, seen), from = Math.floor(t.since / 1000) * 1000;
    const since = messages.filter((m) => !(Number((m as { time?: number }).time) < from));
    return { messages: since, has_more: since.length >= PAGE };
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
  /** The direct chats among them in which the other one wrote. */
  private direct(groups: Json[], since: number): Target[] {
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
  /** Chats in which the user wrote, and when those without were last looked at. */
  private known = new Map<string, true>();
  private async talked(t: Target): Promise<boolean> {
    if (!this.known.has(t.chat) && (await this.page(t.chat, t.peer)).messages.some((m) => m.sender?.id === this.owner)) this.known.set(t.chat, true);
    return this.known.has(t.chat);
  }
  private looked = 0;
  private from?: number;
  /** Under "cover all": direct chats with something new, where the user has written before. */
  async discover(since: number, until = this.now()): Promise<Target[]> {
    await this.who();
    if (!this.sure) throw new DingtalkTrouble((l) => texts[l].self);
    // While events say that nothing came, nothing is asked. What was left out then is looked at the next time.
    this.from = Math.min(this.from ?? since, since);
    const behind = until < this.now() - LOOK_MS;
    if (!behind && (this.ears?.rest(ANY, this.looked) ?? this.now() - this.looked < LOOK_MS)) return [];
    const at = this.now(), out: Target[] = [];
    for (const t of this.direct(await this.between(this.from, until), since)) if (await this.talked(t)) out.push(t);
    this.looked = at;
    this.from = undefined;
    return out;
  }
  async recent(scope: Target["scope"]): Promise<Target[]> {
    if (scope === "group") return [];
    await this.who();
    return this.sure ? this.direct(await this.between(this.now() - RECENT_MS, this.now(), 5), 0) : [];
  }
  /** People in the directory whose name fits, with the chat the user has with them. chat is empty where there is none. */
  private async people(query: string, fits: (name: string) => boolean): Promise<Target[]> {
    const found = new Map<string, string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (typeof v !== "object" || v === null) return;
      const x = v as Json, id = x.openDingTalkId, name = [x.orgUserName, x.name, x.nick, x.userName].find((n): n is string => typeof n === "string" && n !== "" && fits(n));
      if (typeof id === "string" && DINGTALK_USER_RE.test(id) && !this.mine.has(id) && name !== undefined) found.set(id, name);
      Object.values(x).forEach(walk);
    };
    walk(await this.call("contact", "user", "search", "--query", query));
    return Promise.all([...found].slice(0, 5).map(async ([peer, name]) => {
      const chat = deepFind(await this.call("chat", "conversation-info", "--open-dingtalk-id", peer), ["openConversationId", "conversationId"]);
      return { scope: "person" as const, chat: typeof chat === "string" && DINGTALK_CHAT_RE.test(chat) ? chat : "", name, peer, since: 0 };
    }));
  }
  async search(scope: Target["scope"], query: string): Promise<Hit[]> {
    const q = query.trim().toLowerCase(), fits = (n: string) => n.toLowerCase().includes(q);
    if (scope === "group" || q === "") return [];
    const recent = (await this.recent(scope)).filter((t) => fits(t.name)), more = await this.people(query.trim(), fits);
    return [...new Map([...more, ...recent].filter((t) => t.chat !== "").map((t) => [t.chat, t])).values()];
  }
  async resolve(scope: Target["scope"], name: string): Promise<Target> {
    const l = detectLang();
    if (scope === "group") throw new DingtalkTrouble((x) => texts[x].groups);
    await this.who();
    const known = await this.people(name, (n) => n === name), recent = (await this.recent(scope)).filter((t) => t.name === name);
    const hits = new Map([...known, ...recent].map((t) => [t.peer!, t]));
    if (hits.size !== 1) throw new (hits.size > 0 ? Several : Error)(setup[l].exact);
    const t = [...hits.values()][0]!;
    if (t.chat === "") throw Error(setup[l].chat);
    return { ...t, since: this.now() };
  }

  /** Before a draft is written and before it is sent: still the same account? What is read next is read anew. */
  async membership(t: Target): Promise<void> {
    this.pages.delete(t.chat);
    if (this.identity() !== this.owner) { this.switched = true; throw Error("DingTalk account changed"); }
  }
  /** id makes a repeated send harmless: DingTalk takes each only once. */
  async send(t: Target, _m: LarkMessage, body: string, id: string, guard: () => Promise<void>, mark: () => void, approved = false): Promise<string | null> {
    if (t.scope !== "person" || !t.peer) throw Error("Unknown recipient");
    await guard();
    mark();
    return this.deliver(t.chat, t.peer, body, id, approved);
  }
  async say(chat: string, text: string, person?: string): Promise<void> {
    if (!person) throw Error("Unknown recipient");
    if (!this.owner || this.identity() !== this.owner) { this.switched = true; throw Error("DingTalk account changed"); }
    await this.deliver(chat, person, text, randomUUID());
  }
  private async deliver(chat: string, peer: string, text: string, id: string, approved = false): Promise<string | null> {
    if (!DINGTALK_USER_RE.test(peer)) throw Error("Unknown recipient");
    if (this.now() < this.quiet.until) throw new NotSent("Not sent: " + texts.en.limit);
    const to = { chat, person: "dingtalk:" + peer, approved };
    const r = parseDws(await this.run(["chat", "+messages-send", "--open-dingtalk-id", peer, "--text=" + outgoing(text, to), "--uuid", id, "--ai-tag=" + isMarked(to), "--wait-delivery", "--yes", "--profile", this.owner, "--format", "json"]));
    this.hot.set(chat, this.now() + SENT_MS);
    if (!r.ok) {
      const why = r.error.subtype || r.error.type;
      // Refused before it went anywhere. Everything else may have gone out: the history tells.
      if (this.slower(r.error) || r.error.auth || r.error.exit === 127 || /^validation$/i.test(r.error.type)) throw new NotSent("Not sent (" + why + ")");
      throw Error("Unconfirmed send (" + why + "). It may have gone out: read the chat before sending again. Request " + id);
    }
    const message = deepFind(r.value, ["openMessageId", "messageId"]);
    if (typeof message !== "string" || !DINGTALK_MESSAGE_RE.test(message)) return null; // the history is compared by its text
    this.wrote({ id: message, text: unmark(text) });
    return message;
  }
  async get(): Promise<never> { throw Error("Not available in DingTalk"); }
  async self(): Promise<never> { throw Error("Not available in DingTalk"); }
}

export class DingtalkDesk extends Desk {
  override app = "dingtalk" as const;
  main?: Desk;
  private ears?: DingtalkEars;
  private bell: () => void = () => {};
  constructor(public override api: DingtalkApi, dir = join(home(), "dingtalk"),
    /** Starts to listen for this account. */
    private listen?: (owner: string, ring: () => void) => DingtalkEars) {
    super(api, dir);
    api.sent = () => this.get<Sent[] | null>("sent") ?? [];
    api.wrote = (m) => { this.set("sent", [...api.sent().filter((x) => x.id !== m.id), m].slice(-KEEP)); };
  }
  override wake() { return readState(process.env, DINGTALK_CHAT); }
  override async candidates(scope: Target["scope"], _token?: string, every = false) {
    const skip = new Set(every ? [] : this.status().coverage.separate.map((x) => x.chat));
    return { items: (await this.api.recent(scope)).filter((t) => !skip.has(t.chat)) };
  }
  override search(scope: Target["scope"], query: string) { return this.api.search(scope, query); }
  /** Is this the trial that every account starts with? It ends only where the user names DingTalk. */
  override untried(): boolean { return this.trial() && this.get("untried") === true; }
  override setTrial(on: boolean): void { super.setTrial(on); this.set("untried", null); }
  /** Start on standby and on trial; another account starts over, so nobody is answered from the wrong one. */
  ready(): void {
    const owner = this.api.identity(), p = this.plan();
    this.api.begin(owner);
    if (p?.owner === owner) return;
    this.account = undefined;
    for (const r of this.rooms()) if (r.run) this.set("cancel:" + r.run, true);
    this.db.exec("delete from local where k like 'room:%' or k like 'alert:%' or k like 'open:%' or k like 'hold:%' or k in ('paused','held-chats','selected','search','sent')");
    this.set("trial", true);
    this.set("untried", true);
    this.set("plan", { owner, epoch: randomUUID(), allSince: 0, targets: {}, excluded: [] });
  }
  /** The status, also while dws is signed out: error then says why. */
  checked() {
    try { this.ready(); } catch (e) { return { ...this.status(), error: this.reason(e, localeOf(this.get("locale"))) }; }
    return this.status();
  }
  private reason(e: unknown, l: Locale): string { return e instanceof DingtalkTrouble ? e.text(l) : e instanceof Error ? e.message.slice(0, 160) : "check dws"; }
  override async command(line: string) {
    this.ready();
    return super.command(line.replace(/(整个|全部|所有|全|all\s+)?\s*(?:钉钉|dingtalk)$/i, "$1IM"));
  }
  /** The chats to listen to: covered, or paused with somebody waiting. */
  private watched(): Watch[] {
    const p = this.plan(), chats = new Set([...Object.keys(p.targets), ...(this.get<string[]>("held-chats") ?? []), ...this.rooms().map((r) => r.target.chat)]);
    return [...chats].map((chat) => ({ chat, p2p: true, as: "user", created: 0 }) as Watch);
  }
  private heard = "";
  private async hear(on: boolean): Promise<void> {
    const owner = this.plan()?.owner;
    if (this.ears && (!on || this.heard !== owner)) { const old = this.ears; this.ears = this.api.ears = undefined; await old.stop(); }
    if (!on || !owner || !this.listen || this.stopped) return;
    if (!this.ears) { this.heard = owner; this.ears = this.api.ears = this.listen(owner, () => this.bell()); }
    this.ears.follow(this.watched(), this.plan().allSince > 0);
  }
  private stopped = false;
  override async stop(): Promise<void> {
    this.stopped = true;
    this.bell();
    await this.ears?.stop();
  }
  private tried = 0;
  /** One round. Alerts go to the user through the main desk. */
  async round(main: Desk): Promise<void> {
    this.set("heartbeat", Date.now());
    this.set("locale", localeOf(main.get("locale")));
    const p = this.plan() as ReturnType<Desk["plan"]> | undefined;
    const busy = p !== undefined && (p.allSince > 0 || Object.keys(p.targets).length > 0 || (this.get<string[]>("held-chats") ?? []).length > 0 || this.rooms().some((r) => r.run) ||
      this.db.query("select 1 from local where k like 'cancel:%' limit 1").get() !== null);
    if (!busy) {
      // Nobody covered: dws is left alone, and being signed out is no trouble.
      if (!p && Date.now() - this.tried > WHO_MS) { this.tried = Date.now(); try { this.ready(); } catch { /* not signed in */ } }
      await this.hear(false);
      for (const k of ["error", "failing", "asked-login"]) this.set(k, null);
      this.set("lastPoll", Date.now());
      return;
    }
    try {
      if (this.api.switched) this.account = undefined;
      if (this.signedIn()) this.api.begin(this.plan().owner);
      else this.ready();
      await this.hear(this.plan().allSince > 0 || Object.keys(this.plan().targets).length > 0 || (this.get<string[]>("held-chats") ?? []).length > 0);
      await this.tick();
      for (const k of ["error", "failing", "asked-login"]) this.set(k, null);
    } catch (e) {
      this.account = undefined;
      const lang = localeOf(main.get("locale")), since = this.get<number>("failing") ?? Date.now(), owner = main.me();
      this.set("failing", since);
      this.set("error", this.reason(e, lang));
      if (e instanceof DingtalkTrouble && e.login && !this.get("asked-login") && Date.now() - since > LOGIN_MS) {
        this.set("asked-login", true);
        main.set("alert:dingtalk:login", { text: texts[lang].login, name: APPS.dingtalk[lang], id: randomUUID(), owner });
      }
    }
    this.observe(!this.get("error"));
    for (const { k, v } of this.db.query("select k,v from local where k like 'alert:%' and v!='null'").all() as { k: string; v: string }[]) {
      const a = JSON.parse(v) as { name: string; why?: string; wants?: { asked: string } }, owner = main.me();
      const settled = await this.settled(k.slice(6), a);
      if (!settled) { main.set("alert:dingtalk:" + k.slice(6), { ...a, name: APPS.dingtalk[localeOf(main.get("locale"))] + " " + a.name, owner }); this.toldUser(k.slice(6), a.why); }
      this.db.run("delete from local where k=? and v=?", [k, v]);
    }
    this.db.run("delete from events where at<?", [Date.now() - 7 * 86400000]);
  }
  async follow(main: Desk): Promise<void> {
    while (!main.stopping && !this.stopped) {
      let rung = false, wake = () => {};
      this.bell = () => { rung = true; wake(); };
      await this.round(main).catch((e) => { this.set("error", this.reason(e, localeOf(main.get("locale")))); });
      const ms = this.get("error") ? 15_000 : this.rooms().some((r) => r.run) ? 1_800 : 4_500;
      // An event ends the wait. One that came during the round starts the next at once.
      if (!rung) await new Promise<void>((done) => { const t = setTimeout(done, ms); wake = () => { clearTimeout(t); done(); }; });
    }
  }
}

/** Null where dws is not installed. */
export function dingtalkDesk(env: NodeJS.ProcessEnv = process.env): DingtalkDesk | null {
  const bin = dwsPath(env);
  if (bin === null) return null;
  // The whole service waits for this one, Lark and WeChat too: it only reads this computer, and gets little time.
  const sync = dwsSync(bin, env, 5_000);
  return new DingtalkDesk(new DingtalkApi(dwsRunner(bin, env), () => sync(["profile", "list", "--format", "json"])), undefined,
    (profile, ring) => listenDingtalk({ bin, env, ring, profile, log: (line) => console.error("dingtalk " + line) }));
}

/** shikigami dingtalk oncall … */
export async function dingtalkOncall(args: string[], session?: (explicit?: string) => string): Promise<void> {
  process.umask(0o077);
  const desk = dingtalkDesk();
  if (desk === null) throw Error(texts[detectLang()].missing);
  const [op, ...rest] = args;
  if (op === "note") return note(desk, rest);
  if (op === "trusted") return trusted(desk, rest);
  if (op === "followup") throw Error("Follow-ups are not available in DingTalk yet");
  if (op === "memory") { desk.ready(); return memory(desk, rest, new Desk(), session); }
  if (op === "trial") { desk.ready(); return trial(desk, rest); }
  if (op === "say") {
    const agreed = rest[2] === "--agreed";
    if (rest.length !== (agreed ? 3 : 2)) throw Error("say <chat> <text> [--agreed]");
    return say(desk, rest[0]!, rest[1]!, agreed);
  }
  if (!op || op === "status") return console.log(JSON.stringify(desk.checked()));
  console.log(JSON.stringify(await desk.command(args.join(" "))));
}
