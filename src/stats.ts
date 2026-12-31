// The anonymous count: once a day at most this computer says what stats/fields.ts lists, and nothing else. It starts a
// day after the user saw what it says, never where that did not happen, and stops at once when they say no. The app
// and the command share one file, so a computer counts once. site/privacy.ts promises all of this: change both.
import { Database } from "bun:sqlite";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { version } from "../package.json";
import { CHATS, checked, FAULTS, FIRST_WEEK, SINCE, STEPS, VERSION, week, type Report } from "../stats/fields.ts";
import { choiceOf } from "./ai.ts";
import { askedSince } from "./ai-use.ts";
import { spawnDetached } from "./detach.ts";
import { CHAT_APPS, detectLang, LOCALES, type Locale } from "./i18n.ts";
import { selfCommand } from "./idle.ts";
import { forgetLately, happened, type Kind } from "./lately.ts";
import { appPath } from "./mac-app.ts";
import { autoUpdates, readFound, shikigamiHome, type Env } from "./update-state.ts";
import { installedBinary } from "./upgrade.ts";

export const STATS_COMMAND = "_stats";
export const ADDRESS = "https://shikigami-stats.leeguoo.com/v1";
const HOUR = 3_600_000, DAY = 24 * HOUR, TIMEOUT = 5_000;
/** The explanation that is shown now. Raise it (VERSION) with every field that is added, and give the field that number in
 * SINCE: whoever agreed to an earlier one sees the new one first, and until a day after that the field is not sent. */
export const ASKED = VERSION;
export { SINCE };

// ---- what the user wants ---------------------------------------------------------------------------------------

/** Off keeps nothing but itself, and "environment" when a variable did it. before: the explanation that still holds on the day after a new
 * one was seen. step: the furthest that was reported. */
type State = { on: false; by?: "environment" } | { on: true; asked: number; seen: number; before?: number; day?: string; week?: string; month?: string; step?: Report["step"] };
export const statePath = (env: Env = process.env): string => join(shikigamiHome(env), "stats.json");

/** undefined: the user was not asked yet. Whatever cannot be read or understood is off. */
export function readState(env: Env = process.env): State | undefined {
  let text: string;
  try { text = readFileSync(statePath(env), "utf8"); } catch (error) { return (error as { code?: string }).code === "ENOENT" ? undefined : { on: false }; }
  try {
    const s = JSON.parse(text), word = (x: unknown) => x === undefined || typeof x === "string";
    if (s?.on === true && Number.isInteger(s.asked) && s.asked >= 1 && Number.isFinite(s.seen) && s.seen > 0 && word(s.day) && word(s.week) && word(s.month) && word(s.step) && (s.before === undefined || Number.isInteger(s.before))) return s;
    return { on: false, ...(s?.on === false && s.by === "environment" ? { by: s.by } : {}) };
  } catch { return { on: false }; }
}
function writeState(env: Env, s: State) {
  mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 });
  const next = statePath(env) + "." + process.pid + ".tmp";
  writeFileSync(next, JSON.stringify(s) + "\n", { mode: 0o600 });
  renameSync(next, statePath(env));
  if (!s.on) forgetLately(env);
}

const says = (x: string | undefined) => x !== undefined && !/^(?:|0|false|no|off)$/i.test(x.trim());
/** Is there such a file? Not being allowed to look counts as yes. */
const there = (path: string) => { try { statSync(path); return true; } catch (error) { return !["ENOENT", "ENOTDIR"].includes((error as { code?: string }).code ?? ""); } };
/** An empty file does. It is outside ~/.shikigami, so that neither a new installation nor deleting all data ends it. */
export const ownBan = (env: Env = process.env): string => join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config"), "shikigami", "no-stats");
/** The same for every user of the computer, for whoever manages it. */
export const adminBan = (env: Env = process.env, platform: NodeJS.Platform = process.platform): string => (platform === "win32" ? join(env.ProgramData || "C:\\ProgramData", "Shikigami", "no-stats") : "/etc/shikigami/no-stats");
export type Ban = "admin" | "file" | "environment";
export function banned(env: Env = process.env, admin = adminBan(env)): Ban | undefined {
  return there(admin) ? "admin" : there(ownBan(env)) ? "file" : says(env.DO_NOT_TRACK) || says(env.SHIKIGAMI_NO_STATS) ? "environment" : undefined;
}
/** The app and the services do not see the variables of a terminal. So the first command that sees one turns it off for them too. */
export function heed(env: Env = process.env): void {
  if (!says(env.DO_NOT_TRACK) && !says(env.SHIKIGAMI_NO_STATS)) return;
  const s = readState(env);
  if (s?.on !== false) writeState(env, { on: false, by: "environment" });
}

/** Tests, CI and shikigami from its source are nobody's computer. */
export const counts = (env: Env = process.env, execPath = process.execPath): boolean => !env.CI && !env.SHIKIGAMI_HOME && installedBinary(execPath) !== null;

/** The user saw the explanation and did not mind. A day passes before anything is sent. */
export function agree(env: Env = process.env, now = Date.now(), told = ASKED): void {
  const s = readState(env);
  // New fields wait a day like the first ones did. What was agreed to before goes on, unless its own day is not over.
  writeState(env, s?.on ? (s.asked >= told ? s : { ...s, asked: told, seen: now, before: now >= s.seen + DAY ? s.asked : undefined }) : { on: true, asked: told, seen: now });
}
export const refuse = (env: Env = process.env): void => writeState(env, { on: false });

// ---- what is said ----------------------------------------------------------------------------------------------

const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);
/** When the next one may go: a day after the explanation, and not twice on a day in UTC. */
const nextAt = (s: State & { on: true }, now: number): number => {
  const from = s.before === undefined ? Math.max(now, s.seen + DAY) : now;
  return s.day !== undefined && s.day >= utcDay(from) ? Date.parse(s.day + "T00:00:00Z") + DAY : from;
};
/** The explanation that a report goes by at that moment. */
const agreed = (s: State & { on: true }, at: number): number => (s.before !== undefined && at < s.seen + DAY ? s.before : s.asked);
const local = (path: string, key: string): unknown => {
  if (!existsSync(path)) return undefined;
  try { const db = new Database(path, { readonly: true }); try { return JSON.parse((db.query("select v from local where k=?").get(key) as { v: string } | null)?.v ?? "null"); } finally { db.close(); } } catch { return undefined; }
};
function appVersion(app: string | undefined): string {
  try { return /<key>CFBundleShortVersionString<\/key>\s*<string>(\d+\.\d+\.\d+)<\/string>/.exec(readFileSync(join(app!, "Contents", "Info.plist"), "utf8"))?.[1] ?? ""; } catch { return ""; }
}
/** The week in which ~/.shikigami was made. */
function installed(env: Env, now: number): string {
  try { const born = statSync(shikigamiHome(env)).birthtimeMs, w = born > 0 && born <= now ? week(born) : ""; return w >= FIRST_WEEK ? w : "before"; } catch { return "before"; }
}

/** What this computer would say at that moment. null: something here is not on the list, and then nothing is said. */
export function report(env: Env, s: State & { on: true }, at: number, current = version, app = process.platform === "darwin" ? appPath(env.HOME || homedir()) : undefined): Partial<Report> | null {
  const home = join(shikigamiHome(env), "oncall"), desk = (a: string) => join(home, a === "lark" ? "" : a, "desk.sqlite"), now = Date.now(), v = agreed(s, at);
  const spoken = local(desk("lark"), "locale"), beat = Number(local(desk("lark"), "heartbeat") ?? 0);
  const plans = CHAT_APPS.filter((a) => (CHATS as readonly string[]).includes(a)).map((a) => [a, local(desk(a), "plan") as Plan | null | undefined] as const).filter(([, p]) => p);
  const all = {
    v, shikigami: current, app: appVersion(app), system: process.platform === "win32" ? "windows" : process.platform, chip: process.arch,
    language: LOCALES.find((l) => l === spoken) ?? detectLang(env as NodeJS.ProcessEnv), chats: plans.map(([a]) => a),
    oncall: now - beat < 2 * 60_000, first_this_week: s.week !== week(at), first_this_month: s.month !== utcDay(at).slice(0, 7), installed: installed(env, at),
    step: furthest(s.step, plans.some(([, p]) => covers(p!)) ? "oncall" : plans.length > 0 ? "connected" : "installed"), ...lastDay(env, now),
  };
  return checked(allowed(all as Report, v), at);
}
type Plan = { allSince?: number; targets?: object };
/** Is on-call told to answer anywhere? */
const covers = (p: Plan) => (p.allSince ?? 0) > 0 || Object.keys(p.targets ?? {}).length > 0;
const furthest = (a: Report["step"], b: NonNullable<Report["step"]>) => (a !== undefined && STEPS.indexOf(a) > STEPS.indexOf(b) ? a : b);
/** What happened in the 24 hours until now: yes or no, and which kinds. */
function lastDay(env: Env, now: number) {
  const did = (kind: Kind) => happened(kind, env) > now - DAY, e = env as NodeJS.ProcessEnv, asked = askedSince(e, now - DAY, now), mine = choiceOf(e)?.id;
  const [claude, codex] = (["claude", "codex"] as const).map((id) => mine === id || asked.has(id));
  return {
    sent: did("sent"), drafted: did("drafted"), faults: FAULTS.filter((f) => (f === "update" ? autoUpdates(env) && (readFound(env).fails ?? 0) > 0 : did(f))),
    ai: claude && codex ? "both" : claude ? "claude" : codex ? "codex" : "none",
  };
}
/** Only what the user was told of. */
export const allowed = (r: Report, asked: number, since: Record<string, number> = SINCE): Partial<Report> => Object.fromEntries(Object.entries(r).filter(([k]) => (since[k] ?? Infinity) <= asked)) as Partial<Report>;
/** The very text that goes out, and that "stats show" and the app print. */
export const letter = (r: Partial<Report>): string => JSON.stringify(r, null, 2);

// ---- sending ---------------------------------------------------------------------------------------------------

/** Cheap enough for every round of a service. */
export function due(env: Env = process.env, now = Date.now(), execPath = process.execPath, admin = adminBan(env)): boolean {
  if (!counts(env, execPath) || banned(env, admin)) return false;
  const s = readState(env);
  return s?.on === true && nextAt(s, now) <= now;
}
export function keepCounted(env: Env = process.env, self = selfCommand()): void {
  try { if (due(env)) spawnDetached(self[0]!, [...self.slice(1), STATS_COMMAND], { stdio: "ignore", env: env as NodeJS.ProcessEnv }).unref(); } catch { /* nobody has to know */ }
}

type Send = (url: string, init: RequestInit) => Promise<{ ok: boolean }>;
/** One try a day. What fails is not made up for and not mentioned. */
export async function sendDaily(env: Env = process.env, now = Date.now(), { send = fetch as Send, execPath = process.execPath, admin = adminBan(env), current = version } = {}): Promise<boolean> {
  const lock = statePath(env) + ".lock";
  try {
    if (!due(env, now, execPath, admin)) return false;
    try { if (Date.now() - statSync(lock).mtimeMs > 60_000) rmSync(lock); } catch { /* none */ }
    try { closeSync(openSync(lock, "wx", 0o600)); } catch { return false; } // another process is at it
    try {
      const s = readState(env);
      if (!s?.on || !due(env, now, execPath, admin)) return false;
      const body = report(env, s, now, current);
      if (!body) return false;
      writeState(env, { ...s, day: utcDay(now) }); // first: rather never than twice
      const ok = (await send(ADDRESS, { method: "POST", body: letter(body), headers: { "content-type": "application/json", "user-agent": "shikigami" }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT) })).ok;
      const after = readState(env); // turned off meanwhile: it stays off
      if (ok && after?.on) writeState(env, { ...after, week: week(now), month: utcDay(now).slice(0, 7), ...(body.step ? { step: body.step } : {}) });
      return ok;
    } finally { rmSync(lock, { force: true }); }
  } catch { return false; }
}

// ---- telling the user ------------------------------------------------------------------------------------------

/** again: for whoever takes part already and has not seen what is new. kept: how it stands until then. */
interface Words { title: string; text: string; how: string; again: { title: string; text: string }; kept: string; on: string; waits(t: string): string; off: string; admin: string; ban: string; by: Record<Ban, string>; ask: string; next(t: string): string; none: string; usage: string; self: string; yours: string }
export const words: Record<Locale, Words> = {
  zh: {
    title: "每天报一次匿名统计",
    text: "我们想知道有多少台电脑在用式神。每台每天最多报一次：式神和 App 的版本、系统和芯片、界面语言、连了哪几种聊天软件、值班开没开、哪一周装的、是不是本周和本月第一次。还有设置走到了哪一步，前一天有没有发过消息、有没有写过草稿，出过哪类故障，用的是 Claude 还是 Codex。没有编号、账号、名字、聊天内容和报错原文。国家由服务器从网络地址认出来，地址不存。24 小时以后才报第一次。",
    again: { title: "匿名统计想多报几项", text: "你已经在参加每天一次的匿名统计。这个版本想多报四项：设置走到了哪一步（装好、连上聊天软件、开了值班）；前一天有没有发过消息、有没有写过草稿；出过哪类故障；用的是 Claude 还是 Codex。只报有没有和是哪一类，不带聊天内容和报错原文。看过 24 小时以后才报新的几项，这之前照旧报原来那些。" },
    kept: "匿名统计开着，只报原来那些。新加的几项，你看过说明以后才报",
    how: "随时能用 shikigami stats off 关掉。看报什么：shikigami stats show",
    on: "匿名统计开着，每天最多报一次", waits: (t) => "匿名统计开着，" + t + " 以后报第一次", off: "匿名统计关着，什么都不发", admin: "匿名统计已由管理员禁止", ban: "匿名统计已禁止",
    by: { admin: "文件", file: "文件", environment: "环境变量 DO_NOT_TRACK 或 SHIKIGAMI_NO_STATS" }, ask: "还没有给你看过说明，所以什么都没发", next: (t) => "下一次在 " + t + " 以后，发到 " + ADDRESS + "：", none: "现在什么都不会发",
    usage: "用法: shikigami stats [show | on | off]", self: "这是测试环境、CI 或源码运行，不计入", yours: "没有打开。要由你本人打开：在你自己的终端里运行 shikigami stats on，或者用 Mac App",
  },
  en: {
    title: "An anonymous count, once a day",
    text: "We would like to know how many computers use Shikigami. Each one reports once a day at most: the versions of Shikigami and its app, system and chip, language, which kinds of chat app are connected, whether on-call is on, the week it was installed in, and whether this is the first time this week and this month. Also how far the setup got, whether anything was sent and whether anything was drafted in the last day, which kinds of fault there were, and whether it uses Claude or Codex. No id, no account, no names, nothing from your chats, and not what an error said. The server tells the country from the network address and does not store the address. The first report goes out after 24 hours.",
    again: { title: "The anonymous count would like to say a little more", text: "You already take part in the anonymous count, once a day. This version would like to add four things: how far the setup got (installed, a chat app connected, on-call switched on), whether anything was sent and whether anything was drafted in the last day, which kinds of fault there were, and whether it uses Claude or Codex. Only yes or no and the kind, nothing from your chats and not what an error said. The new ones are reported from 24 hours after you saw this. Until then it stays as it was." },
    kept: "The anonymous count is on and reports what it did before. What is new waits until you have seen the explanation",
    how: "Turn it off at any time: shikigami stats off. See what is reported: shikigami stats show",
    on: "The anonymous count is on, once a day at most", waits: (t) => "The anonymous count is on. The first report goes out after " + t, off: "The anonymous count is off. Nothing is sent", admin: "The anonymous count is blocked by your administrator", ban: "The anonymous count is blocked",
    by: { admin: "file", file: "file", environment: "the variable DO_NOT_TRACK or SHIKIGAMI_NO_STATS" }, ask: "You have not seen the explanation yet, so nothing has been sent", next: (t) => "Next, after " + t + ", to " + ADDRESS + ":", none: "Nothing will be sent now",
    usage: "Usage: shikigami stats [show | on | off]", self: "This is a test, CI or a run from source, which is not counted", yours: "Not turned on. That is for you to do: run shikigami stats on in your own terminal, or use the Mac app",
  },
  ja: {
    title: "1 日 1 回の匿名の集計",
    text: "式神が何台のパソコンで使われているかを知るためのものです。1 台につき 1 日 1 回まで、次の内容を送ります：式神とアプリのバージョン、OS とチップ、表示言語、接続しているチャットアプリの種類、当番がオンかどうか、インストールした週、今週と今月で最初かどうか。ほかに、設定がどこまで進んだか、直近 1 日に送信したかどうか、下書きを作ったかどうか、起きた不具合の種類、Claude と Codex のどちらを使っているか。番号、アカウント、名前、チャットの内容、エラーの文面は送りません。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。最初に送るのは 24 時間たってからです。",
    again: { title: "匿名の集計で送る項目を増やします", text: "1 日 1 回の匿名の集計に参加中です。このバージョンでは 4 つの項目を加えます：設定がどこまで進んだか（インストール、チャットアプリの接続、当番オン）、直近 1 日に送信したかどうかと下書きを作ったかどうか、起きた不具合の種類、Claude と Codex のどちらを使っているか。送るのは有無と種類だけで、チャットの内容やエラーの文面は含みません。新しい項目を送るのは、この説明を見てから 24 時間たったあとです。それまではこれまでどおりです。" },
    kept: "匿名の集計はオンで、これまでの項目だけを送ります。新しい項目は、説明を見たあとに送ります",
    how: "shikigami stats off でいつでもオフにできます。送る内容の確認：shikigami stats show",
    on: "匿名の集計はオンです。1 日 1 回まで送ります", waits: (t) => "匿名の集計はオンです。最初に送るのは " + t + " 以降です", off: "匿名の集計はオフです。何も送りません", admin: "匿名の集計は管理者が禁止しています", ban: "匿名の集計は禁止されています",
    by: { admin: "ファイル", file: "ファイル", environment: "環境変数 DO_NOT_TRACK または SHIKIGAMI_NO_STATS" }, ask: "まだ説明を表示していないため、何も送っていません", next: (t) => "次は " + t + " 以降に、" + ADDRESS + " へ送ります：", none: "今は何も送りません",
    usage: "使い方: shikigami stats [show | on | off]", self: "テスト、CI、ソースからの実行は数えません", yours: "オンにしていません。本人の操作が必要です。自分のターミナルで shikigami stats on を実行するか、Mac アプリを使ってください",
  },
  es: {
    title: "Un recuento anónimo, una vez al día",
    text: "Queremos saber en cuántos ordenadores se usa Shikigami. Cada uno informa como mucho una vez al día de esto: las versiones de Shikigami y de su app, el sistema y el chip, el idioma, qué tipos de app de chat están conectados, si la guardia está activa, la semana en que se instaló y si es la primera vez en esta semana y en este mes. También hasta dónde llegó la configuración, si en el último día se envió algo y si se escribió algún borrador, qué tipos de fallo hubo y si usa Claude o Codex. Sin identificador, cuentas, nombres, nada de tus chats ni el texto de los errores. El servidor deduce el país de la dirección de red y no guarda la dirección. El primer informe sale pasadas 24 horas.",
    again: { title: "El recuento anónimo quiere añadir algo", text: "Ya participas en el recuento anónimo, una vez al día. Esta versión quiere añadir cuatro cosas: hasta dónde llegó la configuración (instalado, una app de chat conectada, guardia activada), si en el último día se envió algo y si se escribió algún borrador, qué tipos de fallo hubo y si usa Claude o Codex. Solo sí o no y el tipo, sin nada de tus chats ni el texto de los errores. Lo nuevo se envía a partir de 24 horas después de que veas esto. Hasta entonces todo sigue igual." },
    kept: "El recuento anónimo está activo y envía lo mismo que antes. Lo nuevo espera a que veas la explicación",
    how: "Desactívalo cuando quieras: shikigami stats off. Para ver qué se envía: shikigami stats show",
    on: "El recuento anónimo está activo, como mucho una vez al día", waits: (t) => "El recuento anónimo está activo. El primer informe sale después del " + t, off: "El recuento anónimo está desactivado. No se envía nada", admin: "Tu administrador ha bloqueado el recuento anónimo", ban: "El recuento anónimo está bloqueado",
    by: { admin: "archivo", file: "archivo", environment: "la variable DO_NOT_TRACK o SHIKIGAMI_NO_STATS" }, ask: "Aún no has visto la explicación, así que no se ha enviado nada", next: (t) => "El próximo, después del " + t + ", a " + ADDRESS + ":", none: "Ahora no se enviará nada",
    usage: "Uso: shikigami stats [show | on | off]", self: "Esto es una prueba, CI o una ejecución desde el código fuente, y no se cuenta", yours: "No se ha activado. Tienes que hacerlo tú: ejecuta shikigami stats on en tu propia terminal o usa la app para Mac",
  },
};

/** What only an agent's session sets. Not CODEX_HOME and the like, which people set for themselves. app/desk/link/stats.go has the same. */
const AGENTS = /^(?:CLAUDECODE|CLAUDE_CODE_(?:MESSAGING_SOCKET|ENTRYPOINT)|AI_AGENT|GEMINI_CLI|OPENCODE|ANTIGRAVITY_.+|CURSOR_AGENT|CURSOR_REQUEST_ID|HERMES_SESSION_SOURCE|.+_(?:SESSION|THREAD|CONVERSATION)_ID)$/;
const TERMINALS = ["TERM_SESSION_ID", "ITERM_SESSION_ID", "XDG_SESSION_ID"];
export const inSession = (env: Env = process.env): boolean => Object.keys(env).some((k) => AGENTS.test(k) && !TERMINALS.includes(k));
/** A person's own terminal: not a session, a script or a pipe. */
export const inPerson = (env: Env = process.env, tty = !!process.stdin.isTTY && !!process.stdout.isTTY && !!process.stderr.isTTY): boolean =>
  tty && env.TERM !== "dumb" && !inSession(env);

/** For every command. Explains it once, on stderr, to a person who has no app that would. That is when the day begins. */
export function explain(args: readonly string[], env: Env = process.env, { person = inPerson(env), app = process.platform === "darwin" && appPath(env.HOME || homedir()) !== undefined, now = Date.now(), execPath = process.execPath, admin = adminBan(env), say = (s: string) => { process.stderr.write(s + "\n"); } } = {}): void {
  try {
    if (!counts(env, execPath)) return;
    heed(env);
    if (!person || app || banned(env, admin) || args.some((a) => a === "--json" || a.startsWith("--format") || a === "--jq")) return;
    const s = readState(env);
    if (s && (!s.on || s.asked >= ASKED)) return;
    const w = words[detectLang(env as NodeJS.ProcessEnv)];
    const { title, text } = s ? w.again : w;
    say("\n" + title + "\n" + text + "\n" + w.how + "\n");
    agree(env, now); // after it was shown
  } catch { /* no reason to fail a command, and nothing is sent */ }
}

/** For the app and for "stats": how it stands. ask: the explanation is still to be shown. again: only that of what is new, and `next` goes
 * out meanwhile, without it. like: what it would be with it. */
export interface View { state: "ask" | "waits" | "on" | "off" | "banned"; by?: Ban; path?: string; why?: string; at?: number; next?: string; again?: true; like?: string }
export function view(env: Env = process.env, now = Date.now(), admin = adminBan(env), told = ASKED): View {
  const lang = detectLang(env as NodeJS.ProcessEnv), by = banned(env, admin), s = readState(env);
  const no = (b: Ban): View => { const path = b === "admin" ? admin : b === "file" ? ownBan(env) : undefined; return { state: "banned", by: b, ...(path ? { path } : {}), why: words[lang].by[b] + (path ? " " + path : "") }; };
  if (by) return no(by);
  if (s?.on === false) return s.by ? no(s.by) : { state: "off" };
  // Before the explanation: what it would say, so that somebody can look before choosing.
  const as: State & { on: true } = s ?? { on: true, asked: told, seen: now }, at = nextAt(as, now), r = report(env, as, at);
  const again = s !== undefined && s.asked < told, like = again ? report(env, { ...s, asked: told }, at) : null;
  return {
    state: !s || again ? "ask" : s.before === undefined && now < s.seen + DAY ? "waits" : "on", at, ...(r ? { next: letter(r) } : {}),
    ...(again ? { again } : {}), ...(like ? { like: letter(like) } : {}),
  };
}

/** Which explanation the app has to show. One from before there were two says nothing, and a yes in it is a yes to the first. */
export const EXPLAINS = "SHIKIGAMI_EXPLAINS";
/** "shikigami stats". With --json for the app, which says "ok" and "off" for its two buttons. */
export function cmdStats(args: readonly string[], env: Env = process.env, { now = Date.now(), execPath = process.execPath, admin = adminBan(env), person = inPerson(env), out = (s: string) => { console.log(s); } } = {}): number {
  const json = args.includes("--json"), [what = "", ...more] = args.filter((a) => a !== "--json"), w = words[detectLang(env as NodeJS.ProcessEnv)], told = json ? Math.max(1, Math.min(ASKED, Math.floor(Number(env[EXPLAINS])) || 1)) : ASKED;
  if (more.length || !["", "show", "on", "ok", "off"].includes(what)) { console.error(w.usage); return 2; }
  if (what === "off") refuse(env);
  else heed(env);
  if ((what === "on" || what === "ok") && !banned(env, admin)) {
    // Yes is the user's own word: in their terminal, or in the app, which asks with --json. A session cannot say it for them,
    // least of all after they said no.
    const s = readState(env);
    if (!(s?.on && s.asked >= told) && (json ? inSession(env) : !person)) { console.error(w.yours); return 1; }
    if (!json) out(w.title + "\n" + w.text + "\n" + w.how + "\n");
    agree(env, now, told);
  }
  const v = view(env, now, admin, told), counted = counts(env, execPath);
  if (json) { out(JSON.stringify({ ...v, counted })); return 0; }
  const time = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  if (!counted) out(w.self);
  out(v.state === "banned" ? (v.by === "admin" ? w.admin : w.ban) + " (" + v.why + ")" : v.again ? w.kept : v.state === "ask" ? w.ask : v.state === "off" ? w.off : v.state === "waits" ? w.waits(time(v.at!)) : w.on);
  if (what === "show") out(v.next !== undefined && (v.state !== "ask" || v.again) ? "\n" + w.next(time(v.at!)) + "\n" + v.next : v.next !== undefined ? "\n" + v.next : "\n" + w.none);
  return 0;
}
