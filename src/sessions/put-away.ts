// Closes sessions that only wait for a message, so that they take no memory, and opens them again when one comes
// (docs/sessions.md, "Put away"). One small process does it, while this is on or a session is put away.
//
// Whatever wakes a session goes through `ocs dm`, and ocs keeps a message for a session that is not there. So the
// messages of all chats and of other sessions are found in one place, parked.ts, and none needs to know about this.
// A message counts as handed over once the conversation's file names it, not before.
import { createHash } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { dm } from "../deliver.ts";
import { spawnDetached } from "../detach.ts";
import { CHAT_APPS, detectLang, promptLocale, type Locale } from "../i18n.ts";
import { selfCommand } from "../idle.ts";
import { who } from "../live.ts";
import { chatPlatform, chatPlatformIds } from "../platforms/index.ts";
import { larkDir } from "../platforms/lark/chat.ts";
import { addressOf, argvOf, envOf, transcript } from "../platforms/lark/reopen.ts";
import { acquireLock, ocsHome } from "../store.ts";
import { topicsOn } from "../things.ts";
import { dmWake, readState } from "../wake.ts";
import { askOcs, cleanEnvironment, codeStamp } from "../wake-cli.ts";
import { asksFirst } from "./history.ts";
import { follows, running, Sessions, systemDeps, Trouble, type Deps } from "./index.ts";
import { channels, markOf, parked, tail, type Channel, type Parked } from "./parked.ts";
import { changePuts, enter, forgetPut, readPuts, type Put } from "./put-state.ts";

export const PUT_AWAY_COMMAND = "_put-away";
const TICK_MS = 2_000, LOOK_MS = 60_000, MINUTE = 60_000;
/** Opened at the same moment at most, and while memory is short. */
const AT_ONCE = 2, AT_ONCE_TIGHT = 1;
/** Messages opened it so often in this time: it is in the middle of something. */
const OFTEN = 3, OFTEN_MS = 6 * 60 * MINUTE;
const READY_MS = 60_000, HEARD_MS = 90_000, TRIES = 3, EXIT_MS = 20_000;
/** ocs holds back what can wait for as long. */
const FYI_MS = 5 * MINUTE;
/** ocs cuts a longer wake. */
const NOTE_BYTES = 3_500, BODY_BYTES = 2_800;

/** Why a session stays open. */
export type Why = "gone" | "busy" | "recent" | "place" | "options" | "pinned" | "timer" | "others" | "often" | "seen" | "typed" | "slow" | "failed";
interface Words { waits: string; twice: string; lost: string; title: string; stuck: (n: string) => string; unheard: (n: string, k: number) => string; on: (m: number) => string; off: (n: number) => string; is: (on: boolean, m: number, n: number) => string; done: (n: string) => string; usage: string; why: Record<Why, string> }
const words: Record<Locale, Words> = {
  en: { waits: "Listening. Press Return to open.", twice: "This conversation is already open in another tab.", lost: "Its directory is gone.", title: "A session did not open",
    stuck: (n) => "“" + n + "” got a message and could not be opened again. The message is kept: open the session in its tab.", unheard: (n, k) => "“" + n + "” is open again, but " + k + " message(s) from other sessions did not reach it. They are still in ocs.",
    on: (m) => "On. A Claude session in Rex that has only waited for " + m + " minutes is closed and shown as listening. A message or Return in its tab opens it.", off: (n) => "Off." + (n > 0 ? " " + n + " still listening; a message or Return opens them." : ""),
    is: (on, m, n) => (on ? "On, after " + m + " minutes. " : "Off. ") + n + " listening.", done: (n) => "Listening now: " + n, usage: "shikigami put-away on [--after 90m] | off | status | now <id>",
    why: { gone: "it is not open", busy: "it is working or waits for you", recent: "it was used a moment ago", place: "it does not run in a Rex tab of this Mac", options: "it cannot be started again the same way", pinned: "you pinned it", timer: "it may have a timer", others: "another session waits for it, or it waits for one", often: "messages come too often", seen: "its tab is in front", typed: "there may be text in it that was not sent", slow: "it has not ended yet; it listens as soon as it has", failed: "it did not work" } },
  zh: { waits: "监听中，按回车打开", twice: "这个对话已经开在别的标签里。", lost: "它的目录不在了。", title: "有个会话没打开",
    stuck: (n) => "「" + n + "」来了消息，但没能重新打开。消息留着，请到它的标签里打开。", unheard: (n, k) => "「" + n + "」已经打开，但别的会话发来的 " + k + " 条消息没送到，还在 ocs 里。",
    on: (m) => "已打开。Rex 里的 Claude 会话只是等着、满 " + m + " 分钟，就先收起，显示「监听中」。来消息，或在它的标签里按回车，就会打开。", off: (n) => "已关掉。" + (n > 0 ? "还有 " + n + " 个在监听，来消息或按回车会打开。" : ""),
    is: (on, m, n) => (on ? "开着，闲 " + m + " 分钟后收起。" : "关着。") + n + " 个监听中。", done: (n) => "已收起，监听中：" + n, usage: "shikigami put-away on [--after 90m] | off | status | now <编号>",
    why: { gone: "它没开着", busy: "它在干活，或在等你", recent: "刚用过", place: "它不在这台 Mac 的 Rex 标签里", options: "没法原样重开", pinned: "你置顶了它", timer: "它可能设了定时", others: "有别的会话在等它，或它在等别的会话", often: "消息太密", seen: "它的标签正开在前面", typed: "里面可能有没发出去的字", slow: "它还没退出，退出后就开始监听", failed: "没有成功" } },
  ja: { waits: "メッセージ待ち。Return キーで開きます", twice: "この会話は別のタブで開いています。", lost: "ディレクトリがなくなっています。", title: "セッションを開けませんでした",
    stuck: (n) => "「" + n + "」にメッセージが届きましたが、開き直せませんでした。メッセージは残っています。タブから開いてください。", unheard: (n, k) => "「" + n + "」は開きましたが、ほかのセッションからの " + k + " 件が届いていません。ocs に残っています。",
    on: (m) => "オンにしました。Rex の Claude セッションは、待つだけの状態が " + m + " 分続くと閉じて「メッセージ待ち」になります。メッセージが届くか、タブで Return キーを押すと開きます。", off: (n) => "オフにしました。" + (n > 0 ? n + " 件はメッセージ待ちのままです。メッセージか Return キーで開きます。" : ""),
    is: (on, m, n) => (on ? "オン（" + m + " 分後）。" : "オフ。") + "メッセージ待ち " + n + " 件。", done: (n) => "メッセージ待ちにしました: " + n, usage: "shikigami put-away on [--after 90m] | off | status | now <ID>",
    why: { gone: "開いていません", busy: "作業中か、あなたの返答待ちです", recent: "使ったばかりです", place: "この Mac の Rex のタブにありません", options: "同じ状態で起動し直せません", pinned: "固定されています", timer: "タイマーがあるかもしれません", others: "ほかのセッションとの待ち合わせがあります", often: "メッセージが多すぎます", seen: "タブが前面にあります", typed: "未送信の文字があるかもしれません", slow: "まだ終了していません。終了するとメッセージ待ちになります", failed: "うまくいきませんでした" } },
  es: { waits: "A la escucha. Pulsa Intro para abrir.", twice: "Esta conversación ya está abierta en otra pestaña.", lost: "Su carpeta ya no está.", title: "Una sesión no se abrió",
    stuck: (n) => "«" + n + "» recibió un mensaje y no se pudo volver a abrir. El mensaje se conserva: abre la sesión en su pestaña.", unheard: (n, k) => "«" + n + "» está abierta, pero no le llegaron " + k + " mensaje(s) de otras sesiones. Siguen en ocs.",
    on: (m) => "Activado. Una sesión de Claude en Rex que solo espera durante " + m + " minutos se cierra y queda a la escucha. La abre un mensaje, o Intro en su pestaña.", off: (n) => "Desactivado." + (n > 0 ? " Quedan " + n + " a la escucha; las abre un mensaje o Intro." : ""),
    is: (on, m, n) => (on ? "Activado, tras " + m + " minutos. " : "Desactivado. ") + n + " a la escucha.", done: (n) => "A la escucha: " + n, usage: "shikigami put-away on [--after 90m] | off | status | now <id>",
    why: { gone: "no está abierta", busy: "está trabajando o te espera", recent: "se acaba de usar", place: "no está en una pestaña de Rex de este Mac", options: "no se puede iniciar igual otra vez", pinned: "la fijaste", timer: "puede tener un temporizador", others: "otra sesión la espera, o ella espera a otra", often: "recibe mensajes muy seguidos", seen: "su pestaña está delante", typed: "puede tener texto sin enviar", slow: "aún no ha terminado; quedará a la escucha en cuanto termine", failed: "no funcionó" } },
};

/** What Claude Code writes down about a session that runs. */
export interface Reg { pid: number; sessionId: string; status?: string; kind?: string; entrypoint?: string; statusUpdatedAt?: number; promptedAt?: number; messagingSocketPath?: string }

/** Whether something is in the input box of a Claude session's screen (with its colors). Null when the box is not
 * recognized: more lines, a picture, another mode. What Claude suggests there is dim. */
export function typed(screen: string): boolean | null {
  const plain = (s: string) => s.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;:?]*[A-Za-z]/g, (m) => (m.endsWith("C") ? " " : ""));
  const lines = screen.split(/\r?\n/), rule = (i: number) => /^─{10,}/.test(plain(lines[i] ?? "").trim());
  let end = lines.length - 1;
  while (end >= 0 && !rule(end)) end--;
  if (end < 2 || !rule(end - 2) || /stash/i.test(lines.slice(end).map(plain).join(" "))) return null;
  const box = plain(lines[end - 1]!.replace(/\x1b\[2m[\s\S]*?(?=\x1b\[(?:0|22)?m|$)/g, ""));
  return box.startsWith("❯") ? box.slice(1).trim() !== "" : null;
}

const TIMER = /"name":\s*"(?:CronCreate|ScheduleWakeup|Monitor)"|tools\.(?:CronCreate|ScheduleWakeup|Monitor)\b/;
/** Whether a conversation ever set a timer. Claude Code does not say whether one still runs. */
export function timed(file: string): boolean {
  const fd = openSync(file, "r"), buf = Buffer.alloc(4 << 20);
  try {
    let rest = "";
    for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) {
      const text = rest + buf.toString("latin1", 0, n);
      if (TIMER.test(text)) return true;
      rest = text.slice(-64);
    }
    return false;
  } finally { closeSync(fd); }
}

/** What of the environment decides how Claude works. Only a digest is made of it: it can hold keys. */
export const digest = (env: readonly string[]): string => createHash("sha256").update(env.filter((x) => /^(?:CLAUDE|ANTHROPIC)/.test(x)).sort().join("\n")).digest("hex");

const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
/** What waits in the tab: a shell of about 1 MB that becomes the session. */
export function script(put: { id: string; dir: string; title: string }, args: readonly string[], sessions: string, lang: Locale): string {
  const w = words[lang], name = put.title.replace(/\p{Cc}+/gu, " ");
  return "#!/bin/sh\n# Shikigami: docs/sessions.md, Put away\nprintf '\\033[2J\\033[H\\n  %s\\n  %s\\n' " + quote(name) + " " + quote(w.waits) + "\n" +
    "read -r _ || exit 0\n" +
    "for f in " + quote(sessions) + "/*.json; do\n  if grep -q " + quote(put.id) + " \"$f\" 2>/dev/null && kill -0 \"$(basename \"$f\" .json)\" 2>/dev/null; then printf '  %s\\n' " + quote(w.twice) + "; read -r _; exit 0; fi\ndone\n" +
    "cd " + quote(put.dir) + " || { printf '  %s\\n' " + quote(w.lost) + "; read -r _; exit 1; }\n" +
    "exec claude " + [...args, "--resume", put.id].map(quote).join(" ") + "\n";
}

/** People first, also the user's own answers, which Shikigami brings; then what somebody needs an answer to; what can wait comes last. */
const urgency = (m: Parked): number => ((CHAT_APPS as readonly string[]).includes(m.from) || m.from === "shikigami" ? 0 : m.level === "decision" ? 1 : m.level === "result" ? 3 : m.level === "fyi" ? 4 : 2);

/** The start of a text, never half a character. */
function clip(s: string, bytes: number): string {
  const b = Buffer.from(s);
  let end = Math.min(b.length, bytes);
  while (end < b.length && end > 0 && (b[end]! & 0xc0) === 0x80) end--;
  return b.toString("utf8", 0, end);
}
/** The messages for a session that was opened again, in as few wakes as ocs lets through whole. */
export function notes(list: readonly Parked[], lang: Locale): string[] {
  const zh = promptLocale(lang) === "zh";
  const head = zh ? "你刚才空闲，被式神收起；来了下面的消息，又把你打开。每条都写明是谁发的，按刚收到处理。要回就回到那一条自己的频道，不要回到这条唤醒的频道。"
    : "You had nothing to do, so Shikigami put you away, and opened you again for the messages below. Each says who sent it; treat it as if it had just come. An answer goes to the channel of that message, not to the one of this wake.";
  const out: string[] = [];
  let now = head;
  for (const m of list) {
    const body = clip(m.body, BODY_BYTES), more = body === m.body ? "" : "\n" + (zh ? "（没完，全文：" : "(cut; all of it: ") + "ocs read " + m.channel + " --since " + (m.seq - 1) + " --peek" + (zh ? "）" : ")");
    const one = "\n\n" + (zh ? "来自 " : "From ") + m.from + ", " + new Date(m.at).toTimeString().slice(0, 5) + ", " + markOf(m) + "\n" + body + more +
      // What a chat sent says itself how to answer it.
      ((CHAT_APPS as readonly string[]).includes(m.from) ? "" : "\n" + (zh ? "回复：" : "Reply: ") + "ocs send " + m.channel + " \"…\" --reply-to " + m.seq);
    if (now !== head && Buffer.byteLength(now + one) > NOTE_BYTES) { out.push(now); now = head; }
    now += one;
  }
  if (now !== head) out.push(now);
  return out;
}

export interface KeepDeps extends Deps {
  alive: (pid: number) => boolean;
  argv: (pid: number) => Promise<string[] | null>;
  envOf: (pid: number) => Promise<string[] | null>;
  /** What a new shell of the user has in its environment. */
  usual: () => string[] | null;
  /** Lets a suspended program go on. */
  wake: (pid: number) => void;
  /** Wakes a session; false when ocs did not get it there. */
  dm: (owner: string, text: string) => Promise<boolean>;
  ocs: (...args: string[]) => Promise<string | null>;
  /** Is memory short on this computer? */
  tight: () => boolean;
  tell: (put: Put, title: string, text: string) => Promise<void>;
  log: (line: string) => void;
  lang: Locale;
}

export class Keeper {
  private looked = 0;
  /** As they were when this look began. */
  private channels: Channel[] = [];
  private none = new Map<string, number>();
  private timers = new Map<string, { size: number; timed: boolean }>();
  constructor(readonly deps: KeepDeps, private sessions = new Sessions(deps)) {}
  private get env() { return this.deps.env; }
  private get dir() { return join(larkDir(this.env), "put-away"); }
  private file(id: string) { return join(this.dir, id + ".sh"); }

  regs(): Map<string, Reg> {
    const dir = join(this.deps.roots.claude, "sessions"), out = new Map<string, Reg>();
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { /* none */ }
    for (const f of names) try {
      const r = JSON.parse(readFileSync(join(dir, f), "utf8")) as Reg;
      if (r.pid === parseInt(f) && typeof r.sessionId === "string" && this.deps.alive(r.pid)) out.set(r.sessionId, r);
    } catch { /* being written, or just gone */ }
    return out;
  }
  private patch(id: string, more: Partial<Put>): void { changePuts(this.env, (s) => { const p = s.puts.find((x) => x.id === id); if (p) Object.assign(p, more); }); }
  private drop(put: Put): void { forgetPut(this.env, put.id); rmSync(this.file(put.id), { force: true }); }
  private async json<T>(...command: string[]): Promise<T | null> { const out = await this.deps.run(...command); try { return out === null ? null : JSON.parse(out) as T; } catch { return null; } }
  private process(block: string) { return this.json<{ child?: { pid: number; name: string }; foreground?: { pid: number; name: string; cwd?: string } }>("rex", "block", "call", "-s", block, "-b", block, "process"); }
  private async server(): Promise<string | undefined> { return (await this.json<{ instance_id?: string }>("rex", "server", "status", "--json"))?.instance_id; }
  /** Its placeholder, and nothing else: a number is used again for other programs. */
  private async holds(put: Pick<Put, "id" | "holder">): Promise<boolean> { return put.holder > 0 && this.deps.alive(put.holder) && (await this.deps.argv(put.holder))?.some((a) => a === this.file(put.id)) === true; }
  /** Ends every placeholder of a session, also one that was lost sight of while Rex did not answer, and closes its tab. */
  private async stop(id: string): Promise<void> {
    const parents = () => new Map((this.deps.look("/bin/ps", "axww", "-o", "pid=,ppid=,command=") ?? "").split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(l)).filter((m) => m !== null).map((m) => [Number(m[1]), { shell: Number(m[2]), line: m[3]! }]));
    for (const [pid, { shell, line }] of parents()) {
      if (!line.includes(this.file(id))) continue;
      const argv = await this.deps.argv(pid);
      if (argv?.[0] !== "/bin/sh" || argv[1] !== this.file(id)) continue;
      const block = (await this.deps.envOf(pid))?.find((x) => /^REX_BLOCK=block:[0-9a-f-]{36}$/.test(x))?.slice(10);
      this.deps.kill(pid);
      for (let i = 0; i < 20 && this.deps.alive(pid); i++) await this.deps.sleep(100);
      // Its tab ends with it, unless it was typed into a shell. That one goes too when nothing else runs in it.
      if (block !== undefined && (await this.process(block))?.child?.pid === shell && ![...parents().values()].some((x) => x.shell === shell)) await this.deps.run("rex", "block", "close", block, "-s", block);
    }
  }
  /** Whether a chat, a topic or a mailbox still wakes it, in any app. */
  private followed(put: Put, now: number): boolean {
    const own = (owner: string | undefined) => owner !== undefined && put.names.includes(owner.toLowerCase());
    return [...follows(this.env).keys()].some(own) || chatPlatformIds().some((app) => { const s = readState(this.env, chatPlatform(app)); return s.watches.some((w) => w.expires > now && own(w.owner)) || topicsOn(s).some((t) => own(t.owner) || own(t.topic.by)); });
  }
  private talk(id: string): string | null { return transcript(id, undefined, this.deps.roots.claude); }

  private hasTimer(id: string): boolean {
    const file = this.talk(id);
    if (file === null) return true;
    const size = statSync(file).size, known = this.timers.get(id);
    if (known?.size === size) return known.timed;
    const got = timed(file);
    this.timers.set(id, { size, timed: got });
    return got;
  }
  /** Somebody waits for it, or it for somebody it gave work to; also when that cannot be told. */
  private async others(id: string): Promise<boolean> {
    const me = addressOf(id), out = await this.deps.ocs("spawned", "--all", "--json");
    try {
      const list = JSON.parse(out ?? "") as { address?: string; spawner?: string; state?: string }[], over = (x: { state?: string }) => x.state === "done" || x.state === "exited";
      if (list.some((x) => (x.address === me || x.spawner === me) && !over(x))) return true;
    } catch { return true; }
    for (const dir of ["wake-queue", "idle-subs"]) {
      let files: string[] = [];
      try { files = readdirSync(join(ocsHome(this.env), dir)); } catch { continue; }
      for (const f of files) try {
        const text = readFileSync(join(ocsHome(this.env), dir, f), "utf8");
        if (text.includes(id) && (dir === "wake-queue" || (JSON.parse(text) as { state?: string }).state === "pending")) return true;
      } catch { /* just gone */ }
    }
    return false;
  }

  /** Undefined when it may be put away. `asked`: the user named it, so how long it rested and where its tab is do not matter. */
  async reason(id: string, asked = false, now = this.deps.now()): Promise<Why | undefined> {
    const reg = this.regs().get(id), state = readPuts(this.env);
    if (reg === undefined) return "gone";
    if (reg.status !== "idle" || reg.kind !== "interactive" || reg.entrypoint !== "cli") return "busy";
    if (typeof reg.statusUpdatedAt !== "number" || (!asked && now - Math.max(reg.statusUpdatedAt, reg.promptedAt ?? 0) < state.after)) return "recent";
    const l = running(this.deps).find((x) => x.id === id);
    if (l === undefined || l.block === undefined || l.tmux !== undefined || l.put !== undefined) return "place";
    if (l.busy || l.waits || l.background || this.sessions.blocked().some((b) => b.id === id)) return "busy";
    if (!asked && (state.opened[id] ?? []).filter((t) => now - t < OFTEN_MS).length >= OFTEN) return "often";
    let past;
    try { past = this.sessions.one(id); } catch { return "options"; }
    if (past.pinned && !asked) return "pinned";
    const start = await this.deps.start(reg.pid);
    if (start?.id !== id || start.args === undefined || (!asksFirst(start.cwd) && !existsSync(start.cwd))) return "options";
    const had = await this.deps.envOf(reg.pid), has = this.deps.usual();
    if (had === null || has === null || digest(had) !== digest(has)) return "options";
    if (this.hasTimer(id)) return "timer";
    if (await this.others(id)) return "others";
    return this.screen(l.block, asked);
  }
  /** What only the screen tells. Looked at again right before it closes. */
  private async screen(block: string, asked: boolean): Promise<Why | undefined> {
    const at = await this.json<{ session_id: string; block: { window_id: string } }>("rex", "block", "inspect", block, "-s", block, "--json");
    const view = at && await this.json<{ active_window_id?: string }>("rex", "session", "inspect", at.session_id, "--json");
    if (!at || !view) return "place";
    if (!asked && view.active_window_id === at.block.window_id) return "seen";
    const text = await this.json<{ content?: string }>("rex", "block", "call", "-s", block, "-b", block, "format", JSON.stringify({ format: "vt", area: { from: { tag: "active", x: 0, y: 0 } } }));
    return typeof text?.content === "string" && typed(text.content) === false ? undefined : "typed";
  }

  /** Closes it and leaves the placeholder in its tab. */
  async put(id: string, asked = false): Promise<Why | undefined> {
    const why = await this.reason(id, asked);
    if (why !== undefined) return why;
    const reg = this.regs().get(id), l = running(this.deps).find((x) => x.id === id), past = this.sessions.one(id), start = reg && await this.deps.start(reg.pid);
    const at = l?.block && await this.process(l.block);
    if (!reg || !l?.block || !at || at.foreground?.pid !== reg.pid || !start?.args) return "place";
    const direct = at.child?.pid === reg.pid, entry = (await who(this.env, () => this.deps.ocs("who", "--json")))?.entries.find((e) => e.id === addressOf(id));
    const server = await this.server();
    if (entry === undefined || server === undefined) return "place";
    const names = [...new Set([addressOf(id), ...["id", "name", "workspaceAlias", "address"].flatMap((k) => (typeof entry[k] === "string" ? [(entry[k] as string).toLowerCase()] : []))])];
    const { pid: _pid, self: _self, status: _status, ...said } = entry, rested = Math.max(reg.statusUpdatedAt!, reg.promptedAt ?? 0);
    const put: Put = { id, dir: start.cwd, title: past.title, names, entry: said, block: l.block, holder: 0, server, began: this.deps.now(), pid: reg.pid, ...(direct || l.ppid === undefined ? {} : { shell: l.ppid }), tries: 0 };
    this.sessions.history.remember(id, start.cwd, start.args);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    writeFileSync(this.file(id), script(put, start.args, join(this.deps.roots.claude, "sessions"), this.deps.lang), { mode: 0o600 });
    await this.stop(id); // from an earlier time: one conversation, one tab
    // Written down first: whatever happens from here on, the next look finds it.
    changePuts(this.env, (s) => { s.puts = [...s.puts.filter((p) => p.id !== id), put]; });
    const undo = async (): Promise<Why> => { await this.stop(id); this.drop(put); return "failed"; };
    const began = this.deps.now();
    if (direct) {
      const made = await this.json<{ block_ids?: string[] }>("rex", "split", "-s", l.block, "-b", l.block, "--split=below", "--focus=false", "--interactive", "-c", put.dir, "--json", "--", "/bin/sh", this.file(id));
      const block = made?.block_ids?.[0];
      if (block === undefined) return undo();
      put.block = block;
      if (!(await this.holder(put))) { await this.deps.run("rex", "block", "close", block, "-s", block); return undo(); }
    }
    // It may have been given something in the meantime.
    const again = this.regs().get(id);
    if (again?.status !== "idle" || again.statusUpdatedAt !== reg.statusUpdatedAt || again.promptedAt !== reg.promptedAt || (await this.screen(l.block, asked)) !== undefined) return undo();
    // From here on it is on its way out, however long that takes: nothing is undone any more, look() goes on with it.
    put.leaving = this.deps.now();
    this.patch(id, { leaving: put.leaving });
    this.deps.kill(reg.pid);
    this.deps.wake(reg.pid); // one that another program suspended ends only once it goes on
    for (let waited = 0; this.deps.alive(reg.pid); waited += 100) { if (waited >= EXIT_MS) { this.deps.log(addressOf(id) + " has not ended yet"); return "slow"; } await this.deps.sleep(100); }
    put.closed = this.deps.now();
    this.patch(id, { closed: put.closed });
    this.deps.log("put away " + addressOf(id) + ", rested " + Math.round((put.closed - rested) / MINUTE) + " min, took " + (put.closed - began) + " ms");
    return direct || (await this.seat(put)) ? undefined : "failed";
  }
  /** Puts the placeholder where a session started from a shell was: only when that is back at its prompt, where it was. */
  private async seat(put: Put): Promise<boolean> {
    let back = false;
    for (let i = 0; i < 25 && !back; i++) { await this.deps.sleep(200); const p = (await this.process(put.block))?.foreground; back = p !== undefined && p.pid === put.shell && p.cwd === put.dir; }
    if (back && (await this.deps.run("rex", "send", "-s", put.block, "--submit", "-b", put.block, " /bin/sh " + quote(this.file(put.id)))) !== null && (await this.holder(put))) return true;
    this.deps.log("no prompt after " + addressOf(put.id) + ": opened again");
    this.patch(put.id, { opening: this.deps.now() });
    await this.sessions.open(put.id, false, true);
    return false;
  }
  /** Waits until the placeholder runs, and writes down where. */
  private async holder(put: Put): Promise<boolean> {
    for (let i = 0; i < 40; i++) {
      const pid = (await this.process(put.block))?.foreground?.pid;
      if (pid !== undefined && await this.holds({ id: put.id, holder: pid })) { put.holder = pid; this.patch(put.id, { holder: pid, block: put.block }); return true; }
      await this.deps.sleep(150);
    }
    return false;
  }

  /** What waits for it. */
  private waiting(put: Put): Parked[] {
    return parked(this.channels, put, put.closed!, () => { const file = this.talk(put.id); return file === null ? "" : tail(file); }, put.back);
  }
  private async tell(put: Put, text: string): Promise<void> {
    if (put.told) return;
    this.patch(put.id, { told: true });
    await this.deps.tell(put, words[this.deps.lang].title, text).catch((e) => this.deps.log("not told: " + String(e)));
  }

  /** It is open again: hands over what came meanwhile, and is done with it. */
  private async settle(put: Put, reg: Reg, now: number): Promise<void> {
    if (put.back === undefined) {
      put.back = now;
      this.patch(put.id, { back: now });
      this.deps.log(addressOf(put.id) + " open again" + (put.opening ? " after " + (now - put.opening) + " ms" : ""));
      await this.stop(put.id); // opened somewhere else: one conversation, one tab
    }
    if (reg.status !== "idle" || !reg.messagingSocketPath) return;
    const list = this.waiting(put);
    if (list.length === 0) { if (put.sent) this.deps.log(addressOf(put.id) + " has its messages"); return this.drop(put); }
    if (put.sent !== undefined && now - put.sent < HEARD_MS) return;
    if (put.tries >= TRIES) { this.deps.log(addressOf(put.id) + " did not get " + list.length); await this.tell(put, words[this.deps.lang].unheard(put.title, list.length)); return this.drop(put); }
    this.patch(put.id, { sent: now, tries: put.tries + 1 });
    for (const note of notes(list, this.deps.lang)) if (!(await this.deps.dm(addressOf(put.id), note))) { this.patch(put.id, { sent: now - HEARD_MS + 10_000 }); return; }
    this.deps.log(addressOf(put.id) + " was handed " + list.length);
  }

  /** One look at everything that is put away. */
  async look(now = this.deps.now()): Promise<void> {
    const puts = readPuts(this.env).puts;
    if (puts.length === 0) return;
    const regs = this.regs();
    this.channels = channels(ocsHome(this.env));
    let server: string | null | undefined, open = 0;
    const waits: { put: Put; list: Parked[] }[] = [];
    for (const put of puts) {
      const reg = regs.get(put.id);
      if (put.closed === undefined) {
        // Not told to end yet, by a process that ended itself: nothing has happened. Told to, it still ends, unless it was
        // given work since and goes on with it.
        if (reg !== undefined && (put.pid === undefined || reg.pid === put.pid)) {
          const used = put.leaving === undefined || (reg.promptedAt ?? 0) > put.leaving;
          if (used && now - (put.leaving ?? put.began ?? 0) > MINUTE) { await this.stop(put.id); this.drop(put); }
          continue;
        }
        put.closed = now;
        this.patch(put.id, { closed: now });
        this.deps.log(addressOf(put.id) + " has ended");
        if (put.shell !== undefined && put.holder === 0 && reg === undefined) { await this.seat(put); continue; }
      }
      if (reg !== undefined) { await this.settle(put, reg, now); continue; }
      if (put.back !== undefined) {
        // Closed by the user, or it crashed. With messages on their way it is opened once more.
        if (this.waiting(put).length === 0) { this.drop(put); continue; }
        put.holder = 0; delete put.back; delete put.opening;
        changePuts(this.env, (s) => { const p = s.puts.find((x) => x.id === put.id); if (p) { p.holder = 0; delete p.back; delete p.opening; } });
      }
      if (put.opening !== undefined) {
        if (now - put.opening < READY_MS) { open++; continue; }
        if (!put.told) { this.deps.log(addressOf(put.id) + " did not open"); await this.tell(put, words[this.deps.lang].stuck(put.title)); }
        continue;
      }
      if (put.holder > 0 && !this.deps.alive(put.holder)) {
        server ??= (await this.server()) ?? null;
        // Closed by the user in its tab. After a restart of Rex or the Mac it goes on listening without one.
        if (server === null) continue;
        if (server === put.server && this.waiting(put).length === 0) { this.deps.log(addressOf(put.id) + " was closed in its tab"); this.drop(put); continue; }
      }
      const list = this.waiting(put);
      if (list.length === 0 && !asksFirst(put.dir) && !existsSync(put.dir) && !this.followed(put, now)) { this.deps.log(addressOf(put.id) + " is over: its directory is gone"); await this.stop(put.id); this.drop(put); continue; }
      if (list.some((m) => m.level !== "fyi") || (list[0] !== undefined && now - list[0].at >= FYI_MS)) waits.push({ put, list });
    }
    const first = (l: Parked[]) => Math.min(...l.map(urgency));
    waits.sort((a, b) => first(a.list) - first(b.list) || a.list[0]!.at - b.list[0]!.at);
    const most = waits.length + open > AT_ONCE_TIGHT && this.deps.tight() ? AT_ONCE_TIGHT : AT_ONCE;
    for (const { put, list } of waits.slice(0, Math.max(0, most - open))) {
      this.deps.log("opens " + addressOf(put.id) + " for " + list.length);
      changePuts(this.env, (s) => { s.opened[put.id] = [...(s.opened[put.id] ?? []).filter((t) => now - t < OFTEN_MS), now]; });
      if (await enter(put, this.env, this.deps.run, now)) continue;
      this.patch(put.id, { opening: now, holder: 0 });
      try { await this.sessions.open(put.id, false, true); } catch (e) { this.patch(put.id, { opening: now - READY_MS, holder: put.holder }); this.deps.log(addressOf(put.id) + ": " + (e instanceof Trouble ? e.code : String(e))); }
    }
  }

  /** Puts away the one that rested longest, if any may go. */
  async rest(now = this.deps.now()): Promise<void> {
    const state = readPuts(this.env);
    if (!state.on || now - this.looked < LOOK_MS) return;
    this.looked = now;
    const since = (r: Reg) => Math.max(r.statusUpdatedAt ?? now, r.promptedAt ?? 0);
    const due = [...this.regs().values()].filter((r) => r.status === "idle" && now - since(r) >= state.after && !state.puts.some((p) => p.id === r.sessionId) && now >= (this.none.get(r.sessionId) ?? 0)).sort((a, b) => since(a) - since(b));
    for (const r of due) {
      const why = await this.put(r.sessionId);
      if (why === undefined || why === "slow") return;
      // Looked at again later. Once something went wrong, not for a long time.
      this.none.set(r.sessionId, now + (why === "failed" ? 6 * 60 : 5) * MINUTE);
      if (why === "failed") { this.deps.log(addressOf(r.sessionId) + " stays open"); return; }
    }
  }
}

const usual = (() => {
  let at = 0, got: string[] | null = null;
  return (): string[] | null => {
    if (got !== null && Date.now() - at < 10 * MINUTE) return got;
    const shell = process.env.SHELL || "/bin/zsh", user = process.env.USER ?? "";
    const p = Bun.spawnSync([shell, "-ilc", "/usr/bin/env"], { env: { HOME: homedir(), USER: user, LOGNAME: user, SHELL: shell, TERM: "xterm-256color", PATH: "/usr/bin:/bin:/usr/sbin:/sbin" }, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 15_000 });
    at = Date.now();
    return (got = p.exitCode === 0 ? p.stdout.toString().split("\n") : null);
  };
})();
export function keepDeps(env: NodeJS.ProcessEnv): KeepDeps {
  const clean = cleanEnvironment(env, "shikigami"), log = join(larkDir(env), "put-away.log");
  return {
    ...systemDeps(env), argv: argvOf, envOf, usual, lang: detectLang(),
    alive: (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } },
    wake: (pid) => { try { process.kill(pid, "SIGCONT"); } catch { /* it has ended */ } },
    ocs: (...args) => askOcs(env, args),
    // 1 is normal, 2 a warning, 4 critical. What cannot be read counts as normal.
    tight: () => { try { return Number(Bun.spawnSync(["/usr/sbin/sysctl", "-n", "kern.memorystatus_vm_pressure_level"], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 2_000 }).stdout.toString()) > 1; } catch { return false; } },
    dm: async (owner, text) => {
      const run = (...command: string[]) => new Response(Bun.spawn(command, { env: clean, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 60_000 }).stdout).text();
      const wake = dmWake(await dm(run, owner, text, { env: clean }) ?? "");
      return wake === "accepted" || wake === "deferred";
    },
    tell: async (put, title, text) => {
      const [{ Desk }, { tell }] = await Promise.all([import("../platforms/lark/oncall.ts"), import("../platforms/lark/notify.ts")]);
      await tell(new Desk(), text, { tier: "fault", title, body: text, id: "put-away:" + put.id + ":" + put.closed, open: { page: "home", session: addressOf(put.id) } });
    },
    log: (line) => {
      try { if (statSync(log).size > 1 << 20) writeFileSync(log, "", { mode: 0o600 }); } catch { /* the first line */ }
      appendFileSync(log, new Date().toISOString() + " " + line + "\n", { mode: 0o600 });
    },
  };
}

const lockOf = (env: NodeJS.ProcessEnv) => join(larkDir(env), "put-away.pid");
const needed = (env: NodeJS.ProcessEnv): boolean => { const s = readPuts(env); return s.on || s.puts.length > 0; };
/** Starts the process when there is something for it to do. Called by what runs anyway; costs one small file. */
export function ensureKeeper(env: NodeJS.ProcessEnv = process.env): void {
  if (process.platform !== "darwin" || !needed(env)) return;
  try { process.kill(Number(readFileSync(lockOf(env), "utf8")), 0); return; } catch { /* not running */ }
  const [command, ...args] = selfCommand();
  spawnDetached(command!, [...args, PUT_AWAY_COMMAND], { cwd: homedir(), stdio: "ignore", env: cleanEnvironment(env, "shikigami") }).unref();
}
/** The process itself. */
export async function keep(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  mkdirSync(larkDir(env), { recursive: true, mode: 0o700 });
  let unlock: () => void;
  try { unlock = acquireLock(lockOf(env), { ...env, OCS_LOCK_TIMEOUT_MS: "300" }); } catch { return; } // another one runs
  const deps = keepDeps(env), code = codeStamp();
  let stopping = false;
  for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => { stopping = true; });
  try {
    const keeper = new Keeper(deps);
    while (!stopping && needed(env) && codeStamp() === code) {
      try { await keeper.look(); await keeper.rest(); } catch (e) { deps.log("round failed: " + (e instanceof Error ? e.message : String(e))); }
      await Bun.sleep(TICK_MS);
    }
  } finally { unlock(); }
  if (!stopping) ensureKeeper(env); // the program was updated: the new one goes on
}

const FOR = /^(\d+)(m|h)$/;
/** `shikigami put-away on|off|status|now <id>` */
export async function cmdPutAway(args: string[], lang: Locale, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const w = words[lang], json = args.includes("--json"), after = args.indexOf("--after"), [what, ref] = args.filter((a, i) => !a.startsWith("--") && (after < 0 || i !== after + 1));
  process.umask(0o077);
  const say = (text: string, more: object) => { console.log(json ? JSON.stringify(more) : text); };
  const state = () => { const s = readPuts(env); return { on: s.on, minutes: Math.round(s.after / MINUTE), listening: s.puts.map((p) => ({ id: p.id, title: p.title, ...(p.closed ? { since: new Date(p.closed).toISOString() } : {}) })) }; };
  if (what === "on" || what === "off") {
    const m = after < 0 ? undefined : FOR.exec(args[after + 1] ?? ""), ms = m ? Number(m[1]) * (m[2] === "h" ? 60 : 1) * MINUTE : undefined;
    if (after >= 0 && (ms === undefined || ms < 10 * MINUTE)) { console.error(w.usage); return 2; }
    changePuts(env, (s) => { s.on = what === "on"; if (ms !== undefined) s.after = ms; });
    ensureKeeper(env);
    const s = state();
    say(s.on ? w.on(s.minutes) : w.off(s.listening.length), s);
    return 0;
  }
  if (what === "status" || what === undefined) { const s = state(); say([w.is(s.on, s.minutes, s.listening.length), ...s.listening.map((p) => "  " + p.id.slice(0, 8) + "  " + p.title)].join("\n"), s); return 0; }
  if (what !== "now" || ref === undefined) { console.error(w.usage); return 2; }
  const deps = keepDeps(env), sessions = new Sessions(deps);
  let why: Why | undefined, title = ref;
  try { const p = sessions.one(ref); title = p.title; why = await new Keeper(deps, sessions).put(p.id, true); } catch (e) { if (!(e instanceof Trouble)) throw e; why = "gone"; }
  ensureKeeper(env);
  say(why === undefined ? w.done(title) : title + ": " + w.why[why], why === undefined ? { ok: true } : { ok: false, why });
  return why === undefined ? 0 : 1;
}
