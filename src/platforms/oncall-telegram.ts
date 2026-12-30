// On-call for Telegram: direct chats, and groups chosen one by one, from the user's own account on the shared desk
// (oncall-side.ts). A new account starts on trial.
//
// Of a group only what mentions the user, answers them or is from them is asked for: Telegram picks it out, and the rest
// is never read. An answer there quotes the message it is for. Channels that only broadcast, bots, and Telegram's own
// account with the login codes are left out.
import { join } from "node:path";
import { detectLang, type Locale } from "../i18n.ts";
import { outgoing, unmark, unmarked } from "../mark.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { NotSent, Several } from "./lark/oncall-api.ts";
import type { Hit } from "./lark/oncall-menu.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { setup } from "./lark/oncall-setup.ts";
import { home } from "./lark/oncall.ts";
import type { OwnChat } from "./own-chat.ts";
import { AppTrouble, TalkApi, TalkDesk, talkOncall, WHO_MS, type Listen } from "./oncall-side.ts";
import { TELEGRAM_CHAT, TELEGRAM_CHAT_RE, rowsOf, splitTelegramId, telegramId, telegramJson, toTelegramMessage, type TelegramRow } from "./telegram/chat.ts";
import { listenTelegram } from "./telegram/events.ts";
import { learnTelegramAccount, telegramAccount, telegramRunner, telegramSessionPath, telegramUpdates, type TelegramAccount, type TelegramPeer } from "./telegram/gramjs.ts";
import type { ChatError, CliRun } from "./types.ts";
import { heardIn } from "./waiting.ts";

type Json = Record<string, unknown>;
const PAGE = 100;
/** Of a group: so many mentions, and so many of the user's own. */
const NAMED = 50;
/** Chats looked at under "cover all", and to choose from. */
const CHATS = 300;
const CHATS_MS = 60_000;
const PERSON = /^[1-9]\d{0,15}$/;
/** Telegram had trouble of its own: the message may have gone out all the same. */
const UNSURE = /timeout|timed.?out|internal|^RPC_|_FAIL(?:ED)?$|^MSG_WAIT|^WORKER_BUSY/i;

const texts: Record<Locale, { login: string; tool: (why: string) => string; limit: string; spam: string; missing: string }> = {
  en: { login: "Telegram is not connected, or not any more. Connect it again in the Shikigami app, or run: shikigami telegram connect", tool: (w) => "Telegram answered: " + w, limit: "Telegram asks for fewer requests. On-call goes on by itself, and answers may take some minutes", spam: "Telegram does not let this account write to some people right now. Its own bot @SpamBot says why", missing: "Telegram is not connected yet: shikigami telegram connect" },
  zh: { login: "Telegram 没有连接，或者登录已失效。在式神 App 里重新连接，或运行：shikigami telegram connect", tool: (w) => "Telegram 返回：" + w, limit: "Telegram 提示请求太频繁，值班会自动接着跑，回复可能要晚几分钟", spam: "Telegram 暂时不让这个账号给部分人发消息，原因可以问它自己的机器人 @SpamBot", missing: "还没有连接 Telegram：shikigami telegram connect" },
  ja: { login: "Telegram が未接続か、ログインが切れています。式神アプリで接続し直すか、次を実行してください: shikigami telegram connect", tool: (w) => "Telegram の応答: " + w, limit: "Telegram からリクエストが多すぎると返されました。当番は自動で続き、返信が数分遅れることがあります", spam: "Telegram が、このアカウントから一部の相手への送信を今は許可していません。理由は公式ボット @SpamBot で確認できます", missing: "Telegram が未接続です: shikigami telegram connect" },
  es: { login: "Telegram no está conectado, o ya no. Conéctalo de nuevo en la app Shikigami o ejecuta: shikigami telegram connect", tool: (w) => "Telegram respondió: " + w, limit: "Telegram pide menos solicitudes. La guardia sigue sola y las respuestas pueden tardar unos minutos", spam: "Telegram no deja ahora que esta cuenta escriba a algunas personas. Su bot @SpamBot dice por qué", missing: "Telegram aún no está conectado: shikigami telegram connect" },
};
export class TelegramTrouble extends AppTrouble {}

export class TelegramApi extends TalkApi {
  protected title = "Telegram";
  protected override groups = true;
  constructor(private run: CliRun, /** Who is signed in, without the network. */ private account: () => TelegramAccount | null, /** Finds out whose a sign-in is that does not say so. */ private learn: () => Promise<void> = async () => {}, now?: () => number) { super(now); }

  /** The sign-in that Telegram refused last. */
  private refused = "";
  identity(): string {
    const a = this.account();
    if (a === null || a.user === undefined || a.print === this.refused) throw new TelegramTrouble((l) => texts[l].login, true);
    return a.user;
  }
  private asked = -Infinity;
  /** A sign-in from before on-call does not say whose it is. */
  async whose(): Promise<void> {
    const a = this.account();
    if (a === null || a.user !== undefined || this.now() - this.asked < WHO_MS) return;
    this.asked = this.now();
    await this.learn();
  }
  /** Asks Telegram itself. */
  async alive(): Promise<boolean> {
    this.asked = -Infinity;
    await this.whose();
    const a = this.account();
    if (a === null) return false;
    const r = telegramJson(await this.run(["me"]));
    if (!r.ok && !r.error.auth) throw this.trouble(r.error);
    this.refused = r.ok ? "" : a.print;
    return r.ok && r.value.id === a.user;
  }
  protected override forget(): void { this.list = undefined; this.folk = undefined; this.names.clear(); }

  /** Telegram said for how long. */
  private flood = 0;
  protected override get resting(): boolean { return super.resting || this.now() < this.flood; }
  private trouble(e: ChatError): TelegramTrouble {
    if (e.auth) return new TelegramTrouble((l) => texts[l].login, true);
    if (e.subtype === "PEER_FLOOD") return new TelegramTrouble((l) => texts[l].spam);
    // Its code, or that nothing came back. What the library says besides may name ids.
    return new TelegramTrouble((l) => texts[l].tool((e.subtype || (e.type === "timeout" ? "timeout" : "no connection")).slice(0, 60)));
  }
  private failed(e: ChatError, stdout: string): void {
    if (e.auth) this.refused = this.account()?.print ?? "";
    if (e.subtype !== "FLOOD") return;
    let wait = 0;
    try { wait = Number((JSON.parse(stdout) as Json).wait); } catch { /* the default */ }
    if (wait > 0) this.flood = this.now() + wait * 1000; else this.rest();
  }
  private async call(...args: string[]): Promise<Json> {
    if (!this.owner) throw new TelegramTrouble((l) => texts[l].login, true);
    if (this.resting) throw new TelegramTrouble((l) => texts[l].limit);
    const owner = this.owner, out = await this.run(args), r = telegramJson(out);
    if (owner !== this.owner) throw Error("Telegram account changed");
    if (r.ok) { this.answered(); return r.value; }
    this.failed(r.error, out.stdout);
    throw r.error.subtype === "FLOOD" ? new TelegramTrouble((l) => texts[l].limit) : this.trouble(r.error);
  }

  // Reading
  protected size = PAGE;
  protected async load(chat: string, peer?: string): Promise<LarkMessage[]> {
    this.check(chat, peer);
    return this.turned(rowsOf(await (peer === undefined ? this.call("mine", chat, String(NAMED)) : this.call("latest", chat, String(PAGE)))), chat, peer);
  }
  /** In that time it only gives what the user wrote: what mentions or answers them is among the newest. */
  override inGroup(chat: string): Promise<LarkMessage[]> { return this.load(chat); }
  async during(chat: string, from: number, to: number, peer?: string): Promise<LarkMessage[]> {
    // Without a name for the other side it is known by its id alone what kind of chat this is.
    const group = chat.startsWith("-");
    this.check(chat, group ? undefined : peer ?? chat);
    const span = [String(Math.floor(from / 1000)), String(Math.floor(to / 1000))];
    return this.turned(rowsOf(await (group ? this.call("mine", chat, String(PAGE), ...span) : this.call("between", chat, ...span, String(10 * PAGE)))), chat, peer);
  }
  /** A direct chat has the id of the other one. */
  private check(chat: string, peer: string | undefined): void {
    if (!TELEGRAM_CHAT_RE.test(chat) || (peer === undefined ? !chat.startsWith("-") : chat !== peer)) throw Error("Invalid Telegram chat");
  }
  private names = new Map<string, string>();
  /** Newest first, with the user's own messages under the owner. */
  private turned(rows: TelegramRow[], chat: string, peer?: string): LarkMessage[] {
    const sent = new Map(this.sent().map((x) => [x.id, x.text]));
    return unmarked([...rows].sort((a, b) => b.id - a.id).map((row) => {
      const m = toTelegramMessage(row, chat), own = row.out || row.sender.id === this.owner, id = own ? this.owner : row.sender.id ?? peer;
      const content = sent.get(m.message_id!) ?? row.text.trim(), media = row.media === "other" ? "file" : row.media;
      return {
        ...m, msg_type: row.service ? "system" : media ?? "text",
        content: [content, ...(media ? ["[" + media + "]"] : [])].filter(Boolean).join("\n"),
        sender: { ...m.sender, id, name: m.sender?.name ?? this.names.get(id ?? "") },
      } as LarkMessage;
    }), this.owner);
  }

  // People and chats
  private async dialogs(from = 0, most = CHATS): Promise<TelegramPeer[]> {
    const all = this.peers(await this.call("dialogs", String(most), String(Math.floor(from / 1000))));
    this.heard(all.flatMap((x) => (x.kind === "user" && x.last ? heardIn({ chat: x.id, scope: "person", name: x.name }, this.turned([x.last], x.id, x.id), this.owner) : [])));
    return all;
  }
  private peers(r: Json): TelegramPeer[] {
    const all = (Array.isArray(r.chats) ? r.chats as TelegramPeer[] : []).filter((x) => typeof x?.id === "string" && TELEGRAM_CHAT_RE.test(x.id) && (x.kind === "user") === PERSON.test(x.id) && typeof x.name === "string" && x.name !== "" && x.id !== this.owner);
    for (const x of all) if (x.kind === "user") this.names.set(x.id, x.name);
    return all;
  }
  private list?: { at: number; all: TelegramPeer[] };
  private async chats(): Promise<TelegramPeer[]> {
    if (this.list && this.now() - this.list.at < CHATS_MS) return this.list.all;
    const all = (await this.dialogs()).sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
    this.list = { at: this.now(), all };
    return all;
  }
  private folk?: { at: number; all: TelegramPeer[] };
  private async people(): Promise<TelegramPeer[]> {
    if (!this.folk || this.now() - this.folk.at > WHO_MS) this.folk = { at: this.now(), all: this.peers(await this.call("contacts")) };
    // Those they talk with come first, and need not be in the contacts.
    return [...new Map([...this.folk.all, ...(await this.chats()).filter((x) => x.kind === "user")].map((x) => [x.id, x])).values()];
  }
  private target(x: TelegramPeer, since = 0): Target {
    return x.kind === "user" ? { scope: "person", chat: x.id, name: x.name, peer: x.id, since } : { scope: "group", chat: x.id, name: x.name, since };
  }
  protected async wroteIn(from: number, _until: number, since: number): Promise<Target[]> {
    // Where the last word is the user's, nobody waits.
    return (await this.dialogs(from)).filter((x) => x.kind === "user" && x.out !== true && (x.date ?? 0) * 1000 >= Math.floor(from / 1000) * 1000).map((x) => this.target(x, since));
  }
  async recent(scope: Target["scope"]): Promise<Target[]> {
    return (await this.chats()).filter((x) => (x.kind === "user") === (scope === "person")).slice(0, scope === "person" ? 30 : 50).map((x) => this.target(x));
  }
  private async among(scope: Target["scope"]): Promise<TelegramPeer[]> { return scope === "person" ? this.people() : (await this.chats()).filter((x) => x.kind === "group"); }
  async search(scope: Target["scope"], query: string): Promise<Hit[]> {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    if (q === "") return [];
    return (await this.among(scope)).filter((x) => x.name.toLowerCase().includes(q) || x.username?.toLowerCase().includes(q)).slice(0, 8).map((x) => this.target(x));
  }
  async resolve(scope: Target["scope"], name: string): Promise<Target> {
    const all = await this.among(scope), handle = /^@(\w+)$/.exec(name)?.[1]?.toLowerCase();
    const hits = all.filter((x) => (handle ? x.username?.toLowerCase() === handle : x.name === name));
    if (hits.length !== 1) throw new (hits.length > 0 ? Several : Error)(setup[detectLang()].exact);
    return this.target(hits[0]!, this.now());
  }

  // Sending
  itself(chat: string, peer: string): boolean { return this.owner !== "" && (chat === this.owner || peer === this.owner); }
  /** Saved Messages. What a session writes there looks like the user's own words, so nothing is read there. */
  async ownChat(): Promise<OwnChat | null> {
    const me = this.owner;
    return me ? { send: async (text, id) => { await this.deliver(me, me, text, id, true); } } : null;
  }
  override async send(t: Target, m: LarkMessage, body: string, id: string, guard: () => Promise<void>, mark: () => void, approved = false): Promise<string | null> {
    if (t.scope === "person") return super.send(t, m, body, id, guard, mark, approved);
    await guard();
    mark();
    // Several talk in a group: whom this is for has to be seen.
    const to = splitTelegramId(m?.message_id ?? "");
    return this.post(t.chat, undefined, body, id, approved, to?.chat === t.chat ? to.id : undefined);
  }
  protected deliver(chat: string, peer: string | undefined, text: string, id: string, approved = false): Promise<string | null> { return this.post(chat, peer, text, id, approved); }
  private async post(chat: string, peer: string | undefined, text: string, id: string, approved: boolean, quote?: number): Promise<string | null> {
    if (!TELEGRAM_CHAT_RE.test(chat) || (peer === undefined ? !chat.startsWith("-") : chat !== peer)) throw Error("Unknown recipient");
    if (this.resting) throw new NotSent("Not sent: " + texts.en.limit);
    const out = await this.run(["send", chat, outgoing(text, { chat, person: peer === undefined ? undefined : "telegram:" + peer, approved }), quote === undefined ? "" : String(quote), "plain"]), r = telegramJson(out);
    this.went(chat);
    if (!r.ok) {
      this.failed(r.error, out.stdout);
      const why = r.error.subtype;
      // An answer of Telegram's own means that nothing went out. Without one it may have: the history tells.
      if (why !== "" && (why === "connect_failed" || !UNSURE.test(why))) throw new NotSent("Not sent (" + why + ")");
      throw Error("Unconfirmed send (" + (why || r.error.type) + "). It may have gone out: read the chat before sending again. Request " + id);
    }
    const row = r.value.message as TelegramRow | undefined;
    if (!Number.isInteger(row?.id) || r.value.chat !== chat) return null; // the history is compared by its text
    const message = telegramId(chat, row!.id);
    this.wrote({ id: message, text: unmark(text) }, chat, peer);
    return message;
  }
}

export class TelegramDesk extends TalkDesk<TelegramApi> {
  override app = "telegram" as const;
  /** Telegram does not say which program wrote a message, so a session's words could pass for the user's. */
  readonly hears = false;
  protected platform = TELEGRAM_CHAT;
  protected words = { login: (l: Locale) => texts[l].login, check: "check Telegram", named: /(整个|全部|所有|全|all\s+)?\s*(?:telegram|电报)$/i };
  constructor(api: TelegramApi, dir = join(home(), "telegram"), listen?: Listen) { super(api, dir, listen); }
  override async round(main: Parameters<TalkDesk["round"]>[0]): Promise<void> {
    await this.api.whose().catch(() => { /* the round says what is wrong */ });
    return super.round(main);
  }
  signin(l: Locale): string { return this.words.login(l); }
  /** Nobody is answered any more, and nothing is left of who was connected. */
  disconnected(): boolean {
    const p = this.plan() as ReturnType<TelegramDesk["plan"]> | undefined;
    if (!p) return false;
    this.applySelection(p, "stop");
    this.db.run("delete from local where k='plan'");
    return true;
  }
}

/** There from the start: Telegram can be connected while the service runs. */
export function telegramDesk(env: NodeJS.ProcessEnv = process.env, run?: CliRun, open?: Parameters<typeof listenTelegram>[0]["open"]): TelegramDesk {
  const path = telegramSessionPath(env, false)!, call = run ?? telegramRunner(path, 30_000);
  return new TelegramDesk(new TelegramApi(call, () => telegramAccount(env), () => learnTelegramAccount(env, call)), undefined,
    run && !open ? undefined : (_owner, ring) => listenTelegram({ open: open ?? ((on) => telegramUpdates(path, on)), ring, log: (line) => console.error("telegram " + line) }));
}

/** shikigami telegram oncall … */
export async function telegramOncall(args: string[], session?: (explicit?: string) => string): Promise<void> {
  const desk = telegramAccount() === null ? null : telegramDesk();
  await desk?.api.whose();
  return talkOncall(desk, texts[detectLang()].missing, args, session);
}
