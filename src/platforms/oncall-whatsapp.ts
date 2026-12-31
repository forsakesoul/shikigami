// On-call for WhatsApp: direct chats, and groups that the user names one by one, as one of the user's linked devices, on the
// shared desk (oncall-side.ts). A new account starts on trial.
//
// Reading asks nothing of WhatsApp: wacli keeps the messages on this computer while listen.ts holds the connection. What is
// limited is sending (whatsapp/pace.ts). A reply that may not go out is kept, shown to the user, and not sent later by itself.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { detectLang, type Locale } from "../i18n.ts";
import { unmark, unmarked } from "../mark.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { Kept, NotSent, Several } from "./lark/oncall-api.ts";
import type { Book, Hit } from "./lark/oncall-menu.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { setup } from "./lark/oncall-setup.ts";
import { home } from "./lark/oncall.ts";
import { AppTrouble, TalkApi, TalkDesk, talkOncall, type Listen } from "./oncall-side.ts";
import { history, ME, WHATSAPP_CHAT, WHATSAPP_CHAT_RE, WHATSAPP_GROUP_RE, WHATSAPP_USER_RE } from "./whatsapp/chat.ts";
import { sayHold, sayStranger } from "./whatsapp/cli.ts";
import { listenWhatsapp } from "./whatsapp/listen.ts";
import type { Turn } from "./whatsapp/pace.ts";
import { put, take } from "./whatsapp/send.ts";
import { account, childEnv, isObject, linkedOnce, parseWacli, storeDir, wacliPath, wacliRunner } from "./whatsapp/wacli.ts";
import { answered, LOOK_MS } from "./look.ts";
import type { ChatError, CliResult, CliRun } from "./types.ts";
import { heardIn } from "./waiting.ts";

const PAGE = 50;
/** Chats to look through for a name or for something new, the latest first. */
const CHATS = 500;

const texts: Record<Locale, { login: string; tool: (why: string) => string; missing: string }> = {
  en: { login: "WhatsApp is not connected, or not any more. Connect it in the app under Settings > Chat apps, or with shikigami whatsapp connect", tool: (w) => "wacli failed: " + w, missing: "WhatsApp is not connected yet: shikigami whatsapp connect" },
  zh: { login: "WhatsApp 没有连接，或者连接已失效。在 App 的 设置 > 聊天软件 里连接，或者运行 shikigami whatsapp connect", tool: (w) => "wacli 出错：" + w, missing: "还没有连接 WhatsApp：shikigami whatsapp connect" },
  ja: { login: "WhatsApp が未接続か、接続が切れています。アプリの 設定 > チャットアプリ か、shikigami whatsapp connect で接続してください", tool: (w) => "wacli のエラー: " + w, missing: "WhatsApp が未接続です: shikigami whatsapp connect" },
  es: { login: "WhatsApp no está conectado, o ya no. Conéctalo en la app, en Ajustes > Apps de chat, o con shikigami whatsapp connect", tool: (w) => "wacli falló: " + w, missing: "WhatsApp aún no está conectado: shikigami whatsapp connect" },
};
export class WhatsappTrouble extends AppTrouble {}
const trouble = (e: ChatError): WhatsappTrouble => (e.auth ? new WhatsappTrouble((l) => texts[l].login, true) : new WhatsappTrouble((l) => texts[l].tool((e.message || e.type).replace(/\d{5,}/g, "…").slice(0, 120))));

interface Chat { chat: string; name: string; at: number }

export class WhatsappApi extends TalkApi {
  protected title = "WhatsApp";
  protected override groups = true;
  override book: Book = "chats";
  /** The owner is the linked account. */
  constructor(private run: CliRun, /** Who is linked, read on this computer. */ private who: () => CliResult, now?: () => number, private sleep: (ms: number) => Promise<void> = Bun.sleep, /** The same as who, while everything else goes on. */ private look: () => Promise<CliResult> = async () => who()) { super(now); }

  identity(): string { return this.linked(this.who()); }
  override async signedInAs(): Promise<string> { return this.linked(answered(await this.look(), "wacli", "whatsapp")); }
  private linked(got: CliResult): string {
    const r = account(parseWacli(got));
    if (!r.ok) throw trouble(r.error);
    // Without the number of the device, which changes with every link.
    const me = r.value?.replace(/:\d+(?=@)/, "");
    if (!me || !WHATSAPP_USER_RE.test(me)) throw new WhatsappTrouble((l) => texts[l].login, true);
    return me;
  }
  private async call(...args: string[]): Promise<unknown> {
    if (!this.owner) throw new WhatsappTrouble((l) => texts[l].login, true);
    const r = parseWacli(await this.run(args));
    if (!r.ok) throw trouble(r.error);
    return r.value;
  }

  protected size = PAGE;
  protected async load(chat: string): Promise<LarkMessage[]> { return this.rows(chat, { newest: true, limit: PAGE }); }
  async during(chat: string, from: number, to: number): Promise<LarkMessage[]> {
    // The newest of them when there are more.
    return (await this.rows(chat, { newest: true, from, to, limit: 10 * PAGE })).filter((m) => { const t = Number((m as { time?: number }).time); return t >= Math.floor(from / 1000) * 1000 && t <= to; });
  }
  private async rows(chat: string, o: Parameters<typeof history>[2]): Promise<LarkMessage[]> {
    if (!WHATSAPP_CHAT_RE.test(chat)) throw Error("Invalid WhatsApp chat");
    const r = await history(this.run, chat, o);
    if (!r.ok) throw trouble(r.error);
    const sent = new Map(this.sent().map((x) => [x.id, x.text]));
    return unmarked(r.value.messages.map((m) => ({ ...m, content: sent.get(m.message_id!) ?? (m.content ?? "").trim(), sender: { ...m.sender, id: m.sender?.id === ME ? this.owner : m.sender?.id } }) as LarkMessage), this.owner);
  }

  /** Chats with something in them, the latest first. */
  private async chats(query = ""): Promise<Chat[]> {
    const rows = await this.call("chats", "list", "--limit", String(CHATS), ...(query ? ["--query=" + query] : []));
    return (Array.isArray(rows) ? rows : []).filter(isObject).flatMap((c) => {
      const chat = String(c.jid ?? ""), at = Date.parse(String(c.last_message_ts ?? ""));
      return WHATSAPP_CHAT_RE.test(chat) && at > 0 && chat !== this.owner ? [{ chat, name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : chat.split("@")[0]!, at }] : [];
    }).sort((a, b) => b.at - a.at);
  }
  private target(c: Chat, since = 0): Target { return WHATSAPP_GROUP_RE.test(c.chat) ? { scope: "group", chat: c.chat, name: c.name, since } : { scope: "person", chat: c.chat, name: c.name, peer: c.chat, since }; }
  private async of(scope: Target["scope"], query = ""): Promise<Target[]> { return (await this.chats(query)).map((c) => this.target(c)).filter((t) => t.scope === scope); }
  protected async wroteIn(from: number, _until: number, since: number): Promise<Target[]> {
    return (await this.chats()).filter((c) => c.at >= Math.floor(from / 1000) * 1000).map((c) => this.target(c, since)).filter((t) => t.scope === "person");
  }
  /** Everything is on this computer already. The list does not say who wrote last, so each chat with something new is read. */
  override async glance(from: number): Promise<void> {
    for (const t of await this.wroteIn(from, this.now(), from)) this.heard(heardIn(t, await this.rows(t.chat, { newest: true, limit: 20 }), this.owner));
  }
  async recent(scope: Target["scope"]): Promise<Target[]> { return (await this.of(scope)).slice(0, 50); }
  async search(scope: Target["scope"], query: string): Promise<Hit[]> {
    const q = query.trim().toLowerCase();
    return q === "" ? [] : (await this.of(scope, query.trim())).filter((t) => t.name.toLowerCase().includes(q)).slice(0, 8);
  }
  async resolve(scope: Target["scope"], name: string): Promise<Target> {
    const hits = (await this.of(scope, name)).filter((t) => t.name === name);
    if (hits.length !== 1) throw new (hits.length > 0 ? Several : Error)(setup[detectLang()].exact);
    return { ...hits[0]!, since: this.now() };
  }

  itself(chat: string, peer: string): boolean { return this.owner !== "" && (chat === this.owner || peer === this.owner); }
  /** WhatsApp may not deliver what an account sends to itself, so the user is asked in the app or in another chat app. */
  async ownChat(): Promise<null> { return null; }

  private async turn(chat: string, text: string): Promise<Turn> {
    const got = await take(this.run, chat, text), l = detectLang();
    if (!("ok" in got)) return got;
    if ("held" in got) throw new Kept(sayHold(got.held, l));
    if ("stranger" in got) throw new Kept(sayStranger(l));
    throw new NotSent("Not sent (" + (got.unsent.subtype || got.unsent.type) + ")");
  }
  /** The pause comes before the last look at the chat, so that nothing written in it is passed over. */
  override async send(t: Target, _m: LarkMessage, body: string, id: string, guard: () => Promise<void>, mark: () => void, approved = false): Promise<string | null> {
    if (!WHATSAPP_CHAT_RE.test(t.chat) || (t.scope === "person" ? t.peer !== t.chat : !WHATSAPP_GROUP_RE.test(t.chat))) throw Error("Unknown recipient");
    const mine = await this.turn(t.chat, body);
    try { await this.sleep(mine.wait); await guard(); mark(); } catch (e) { mine.undo(); throw e; }
    return this.out(t.chat, body, id, mine, approved);
  }
  protected async deliver(chat: string, _peer: string | undefined, body: string, id: string, approved = false): Promise<string | null> {
    if (!WHATSAPP_CHAT_RE.test(chat)) throw Error("Unknown recipient");
    const mine = await this.turn(chat, body);
    await this.sleep(mine.wait);
    return this.out(chat, body, id, mine, approved);
  }
  private async out(chat: string, body: string, id: string, mine: Turn, approved: boolean): Promise<string> {
    const r = await put(this.run, { chat, text: body, approved }, mine);
    this.went(chat);
    if (!r.ok) {
      if ("unsent" in r) throw new NotSent("Not sent (" + (r.unsent.subtype || r.unsent.type) + ")");
      throw Error("Unconfirmed send (" + (r.unclear.message || r.unclear.type).replace(/\d{5,}/g, "…").slice(0, 120) + "). It may have gone out: read the chat before sending again. Request " + id);
    }
    this.wrote({ id: r.id, text: unmark(body) }, chat, WHATSAPP_GROUP_RE.test(chat) ? undefined : chat);
    return r.id;
  }
}

export class WhatsappDesk extends TalkDesk<WhatsappApi> {
  override app = "whatsapp" as const;
  readonly hears = false;
  protected platform = WHATSAPP_CHAT;
  protected words = { login: (l: Locale) => texts[l].login, check: "check wacli", named: /(整个|全部|所有|全|all\s+)?\s*whatsapp$/i };
  constructor(api: WhatsappApi, dir = join(home(), "whatsapp"), listen?: Listen) { super(api, dir, listen); }
  signin(l: Locale): string { return this.words.login(l); }
  override address(id: string): string { const n = /^(\d+)@s\.whatsapp\.net$/.exec(id)?.[1]; return n ? "whatsapp://send?phone=" + n : "whatsapp://"; }
  /** Nobody is answered any more, and nothing is left of who was connected. */
  disconnected(): boolean {
    const p = this.plan() as ReturnType<WhatsappDesk["plan"]> | undefined;
    if (!p) return false;
    this.applySelection(p, "stop");
    this.db.run("delete from local where k='plan'");
    return true;
  }
}

/** There from the start: WhatsApp can be connected, and wacli installed, while the service runs. */
export function whatsappDesk(env: NodeJS.ProcessEnv = process.env): WhatsappDesk {
  const bin = () => (linkedOnce(env) ? wacliPath(env) : null), none: CliResult = { code: 1, stdout: "", stderr: JSON.stringify({ success: false, data: null, error: "not authenticated" }) };
  const run: CliRun = async (args) => { const b = bin(); return b === null ? none : wacliRunner(b, env)(args); };
  // The whole service waits for this one: it only reads this computer, and gets little time.
  const who = (): CliResult => {
    const b = bin();
    if (b === null) return none;
    const r = spawnSync(b, ["--store", storeDir(env), "--json", "--read-only", "auth", "status"], { windowsHide: true, env: childEnv(b, env), encoding: "utf8", timeout: 5_000 });
    return { code: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  return new WhatsappDesk(new WhatsappApi(run, who, undefined, undefined, async () => { const b = bin(); return b === null ? none : wacliRunner(b, env, LOOK_MS)(["auth", "status"]); }), undefined, (_owner, ring) => listenWhatsapp({ bin: bin() ?? "wacli", env, ring, log: (line) => console.error(line) }));
}

/** shikigami whatsapp oncall … */
export async function whatsappOncall(args: string[], session?: (explicit?: string) => string): Promise<void> {
  return talkOncall(linkedOnce() && wacliPath() !== null ? whatsappDesk() : null, texts[detectLang()].missing, args, session);
}
