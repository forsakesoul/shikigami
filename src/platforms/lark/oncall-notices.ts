// The app's side of notify.ts: hands the app what to show, takes away what is no longer so, and notes what the app says
// about it. Runs in the app's child, for the window on this Mac only, never for a phone.
import { openAsks, decide, noticeText, yesAtOnce, type Ask } from "./oncall-ask.ts";
import { amend, asleep, attach, awayOn, carry, choice, clear, forgetNotice, noticeOf, notices, plain, raise, tell, type How, type Notice, type Where } from "./notify.ts";
import { ownName } from "../own-chat.ts";
import type { Desk } from "./oncall.ts";
import type { Locale } from "../../i18n.ts";

/** So many requests that wait make one notification, with this ID. */
const MANY = 3, ASKS = "asks", TRIAL = "trial", STOPPED = "stopped";
/** The service has to be away for so many looks in a row, of a second each. */
const GONE = 120;
/** The number the common notification says; null while each has its own. */
const COUNT = "notify-asks";

const noticeWords: Record<Locale, { asks: (n: number) => string; look: string; stopped: string; how: string; trial: string; works: string }> = {
  zh: { asks: (n) => n + " 件事等你定", look: "有件事要你看一下", stopped: "值班停了", how: "现在没人替你看消息。点开就能重新启动。", trial: "通知正常", works: "看到这条，说明通知能弹出来。" },
  en: { asks: (n) => (n === 1 ? "1 thing waits" : n + " things wait") + " for your decision", look: "Something needs a look", stopped: "On-call stopped", how: "Nobody watches your messages now. Click to start it again.", trial: "Notifications work", works: "If you see this, notifications come up." },
  ja: { asks: (n) => n + " 件が判断待ちです", look: "確認してほしいことがあります", stopped: "当番が止まりました", how: "今はメッセージを見ていません。クリックすると再開できます。", trial: "通知は正常です", works: "これが見えていれば、通知は表示されます。" },
  es: { asks: (n) => (n === 1 ? "1 asunto espera" : n + " asuntos esperan") + " tu decisión", look: "Hay algo que mirar", stopped: "La guardia se paró", how: "Ahora nadie mira tus mensajes. Haz clic para reanudarla.", trial: "Las notificaciones funcionan", works: "Si ves esto, las notificaciones aparecen." },
};

export interface NoticeDeps {
  now: () => number;
  say: (m: object) => void;
  /** The screen is locked: nothing of what it is about shows then. */
  locked: () => Promise<boolean>;
  here: () => Promise<boolean>;
  stopped: () => boolean;
  /** A session's name, and the picture of somebody. */
  name: (owner: string) => string;
  person: (a: Ask) => string | undefined;
  face: (who: string) => string | undefined;
  locale: () => Locale;
}

export class Notices {
  /** The program that started this is our app. */
  on = false;
  private away = 0;
  private busy = false;
  /** The database as it was when nothing was left to show. Undefined: something waits for the user to be back. */
  private quiet?: string;
  constructor(private desk: Desk, private deps: NoticeDeps) {}

  /** Once a second. */
  async look(): Promise<void> {
    if (!this.on || this.busy || !this.desk.isSetUp()) return;
    this.busy = true;
    try {
      attach(this.desk);
      await this.watch();
      const at = this.version();
      if (at !== this.quiet) this.quiet = (await this.show()) ? undefined : at;
    } finally { this.busy = false; }
  }
  /** Changes with every write, of this program or another. */
  private version(): string { const { db } = this.desk; return JSON.stringify([db.query("pragma data_version").get(), db.query("select total_changes() n").get()]); }
  /** The service cannot say itself that it is gone. */
  private async watch(): Promise<void> {
    const w = noticeWords[this.deps.locale()];
    if (!this.deps.stopped()) { this.away = 0; return clear(this.desk, "stopped"); }
    if (++this.away < GONE) return;
    if (this.away === GONE) return tell(this.desk, w.stopped + "\n" + w.how, { id: "stopped", tier: "fault", title: w.stopped, body: w.how, here: await this.deps.here() }, this.deps.now());
    if (this.away % 60 === 0) await carry(this.desk, this.deps.now());
  }
  /** Whether something is left that has to wait. */
  private async show(): Promise<boolean> {
    const { desk, deps } = this, now = deps.now(), how = choice(desk), l = deps.locale(), w = noticeWords[l], away: string[] = [];
    const asks = new Map(openAsks(desk).map((a) => [a.id, a])), rest: Notice[] = [], waiting: { n: Notice; a: Ask }[] = [];
    for (const n of notices(desk)) {
      const a = n.tier === "decide" ? asks.get(n.open.ask ?? "") : undefined;
      // Answered, on whatever side, or put off.
      if (n.over || (n.tier === "decide" && (!a || a.later !== undefined))) { forgetNotice(desk, n.id); if (n.sent && !n.merged) away.push(n.id); }
      else if (a) waiting.push({ n, a });
      else if (n.to === "mac" && !n.sent) rest.push(n);
    }
    const fresh = waiting.filter((x) => !x.n.sent), count = desk.get<number | null>(COUNT) ?? null;
    // macOS shows none, and there is nowhere else to say it: the island is a window of the app and always comes up.
    const only = desk.get("notify-allowed") === false && !how.lark, top = (h: How) => h === "island" || (only && h === "banner");
    let dark: boolean | undefined;
    const locked = async () => (dark ??= await deps.locked().catch(() => true));
    if (waiting.length === 0) { if (count !== null) { desk.set(COUNT, null); away.push(ASKS); } }
    else if (waiting.length >= MANY || count !== null) {
      if (fresh.length > 0 || count !== waiting.length) {
        for (const { n } of waiting) { if (n.sent && !n.merged) away.push(n.id); amend(desk, n.id, { merged: true, ...(n.sent ? {} : { sent: now }) }); }
        desk.set(COUNT, waiting.length);
        const names = [...new Set(waiting.map((x) => deps.name(x.a.owner)))];
        // Once it was opened it does not come back only because one was answered.
        if (fresh.length > 0 || waiting.some((x) => !x.n.seen)) this.put(ASKS, w.asks(waiting.length), (await locked()) ? "" : plain(names.join(l === "zh" || l === "ja" ? "、" : ", ")), { list: how.decide === "list", island: top(how.decide), sound: fresh.length > 0 });
      }
    } else for (const { n, a } of fresh) {
      const t = noticeText(a, deps.name(a.owner), l), who = deps.person(a), bare = await locked();
      amend(desk, n.id, { sent: now });
      this.put(n.id, bare ? w.asks(1) : t.title, bare ? "" : t.text, { list: how.decide === "list", island: top(how.decide), sound: true, group: a.owner, who: bare ? undefined : who, buttons: !bare && yesAtOnce(a) });
    }
    for (const n of rest) {
      if (n.id !== TRIAL && how[n.tier] === "off") { forgetNotice(desk, n.id); continue; }
      const bare = await locked(), list = n.id !== TRIAL && how[n.tier] === "list";
      if (bare && n.tier === "fyi") continue; // it can wait until the user is back
      amend(desk, n.id, { sent: now });
      this.put(n.id, bare ? w.look : plain(n.title, 60), bare ? "" : plain(n.body ?? n.text, 120), { list, island: n.id === TRIAL ? how.decide === "island" : n.tier === "fault" && (n.id === STOPPED || only) && top(how.fault), sound: !list && !asleep(now, desk), group: n.group, who: bare ? undefined : n.who });
    }
    if (away.length > 0) deps.say({ event: "unnotify", ids: away });
    return rest.length > 0;
  }
  private put(id: string, title: string, text: string, more: { list: boolean; island?: boolean; sound: boolean; group?: string; who?: string; buttons?: boolean }): void {
    const { list, island, sound, group, who, buttons } = more, face = who === undefined ? undefined : this.deps.face(who);
    this.deps.say({ event: "notify", notice: { id, title, text, list, sound: sound && !list, ...(island ? { island } : {}), ...(group ? { group } : {}), ...(face ? { image: face } : {}), ...(buttons ? { buttons: true } : {}) } });
  }
  /** What the app says became of one. */
  told(id: unknown, how: unknown): void {
    if (typeof id !== "string" || (how !== "shown" && how !== "island" && how !== "denied" && how !== "failed")) return;
    const { desk } = this, at = this.deps.now();
    // The island is a window of the app: macOS has no say in it, and tells nothing about notifications by it.
    if (how === "shown" || how === "denied") desk.set("notify-allowed", how === "shown");
    const seen = how === "shown" || how === "island", n = noticeOf(desk, id);
    // The first one that macOS refuses comes again, on the island.
    if (how === "denied" && !choice(desk).lark && n && n.tier !== "fyi" && n.id !== TRIAL && n.failed === undefined && choice(desk)[n.tier] !== "list") return void amend(desk, id, { failed: how, sent: undefined });
    for (const n of id === ASKS ? notices(desk).filter((x) => x.merged && !x.shown) : [noticeOf(desk, id)]) if (n) amend(desk, n.id, seen ? { shown: at, failed: undefined } : { failed: how });
  }
  /** The user clicked one: what to open. */
  opened(id: string): Where {
    const n = noticeOf(this.desk, id);
    for (const x of id === ASKS ? notices(this.desk).filter((y) => y.merged) : n ? [n] : []) amend(this.desk, x.id, { seen: true });
    return n?.open ?? { page: "home" };
  }
  /** Yes or no on the notification itself. Whether it may was decided when it was shown, and is again now. */
  answer(id: string, yes: boolean): boolean {
    const n = noticeOf(this.desk, id), a = n && openAsks(this.desk).find((x) => x.id === n.open.ask);
    return a !== undefined && !n!.merged && n!.sent !== undefined && yesAtOnce(a) && decide(this.desk, a.id, yes ? "yes" : "no", "tab", undefined, this.deps.now());
  }
  /** Shows one to try it out, whatever is set. */
  trial(): void {
    const at = this.deps.now(), w = noticeWords[this.deps.locale()];
    raise(this.desk, { id: TRIAL, tier: "fault", title: w.trial, text: w.works, at, larked: at, open: { page: "settings" } });
  }
  view() { const app = ownName(this.desk); return { ...choice(this.desk), ...(app === undefined ? {} : { lark: awayOn(this.desk), app }), allowed: this.desk.get<boolean | null>("notify-allowed") !== false }; }
}
