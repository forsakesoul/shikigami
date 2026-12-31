// The anonymous count: once a day at most this computer says what stats/fields.ts lists, and nothing else. It starts a
// day after the user said yes, never without that, and stops at once when they say no. The app
// and the command share one file, so a computer counts once. site/privacy.ts promises all of this: change both.
import { Database } from "bun:sqlite";
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isatty } from "node:tty";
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

/** SHIKIGAMI_APP_DIR is where install.sh looks for it instead, for tests. */
const hasApp = (env: Env): boolean => (env.SHIKIGAMI_APP_DIR ? existsSync(join(env.SHIKIGAMI_APP_DIR, "Shikigami.app")) : process.platform === "darwin" && appPath(env.HOME || homedir()) !== undefined);
/** Until 0.91 a terminal that had shown the explanation counted as a yes, and that was the first one. Only the app had a button for it, so
 * without the app nobody said yes: such a computer stops, and is asked as if for the first time. */
const unsaid = (s: State | undefined, env: Env): boolean => s?.on === true && s.asked === 1 && !hasApp(env);
/** Gone for good, so that an app that is installed later does not take it for a yes. */
function forgetUnsaid(env: Env) { if (unsaid(stored(env), env)) rmSync(statePath(env), { force: true }); }
/** undefined: the user was not asked yet. Whatever cannot be read or understood is off. */
export const readState = (env: Env = process.env): State | undefined => { const s = stored(env); return unsaid(s, env) ? undefined : s; };
function stored(env: Env): State | undefined {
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
  forgetUnsaid(env);
  if (!says(env.DO_NOT_TRACK) && !says(env.SHIKIGAMI_NO_STATS)) return;
  const s = readState(env);
  if (s?.on !== false) writeState(env, { on: false, by: "environment" });
}

/** Tests, CI and shikigami from its source are nobody's computer. */
export const counts = (env: Env = process.env, execPath = process.execPath): boolean => !env.CI && !env.SHIKIGAMI_HOME && installedBinary(execPath) !== null;

/** The user read the explanation and said yes. A day passes before anything is sent. */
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
  if (!counts(env, execPath)) return false;
  forgetUnsaid(env);
  if (banned(env, admin)) return false;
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

/** items: everything that is reported, a line each; the last NEW are what the newest explanation adds. again: for whoever agreed
 * before and has not answered to those. kept: how it stands until then. app/words/stats.go says the same. */
interface Words { title: string; why: string; free: string; never: [string, string]; list: string; items: string[]; rules: string; how: string; note: string; prompt: string; skipped: string; again: { title: string; why: string; free: string; rules: string; note: string }; kept: string; on: string; waits(t: string): string; off: string; admin: string; ban: string; by: Record<Ban, string>; ask: string; next(t: string): string; none: string; usage: string; self: string; yours: string }
export const words: Record<Locale, Words> = {
  zh: {
    title: "我们想统计这些数据，你愿意吗？", why: "想知道有多少台电脑在用式神，用得顺不顺。", free: "不愿意也什么都能用，以后不再问。",
    never: ["不收聊天内容","名字、账号、文件和报错原文也不收"], list: "要统计的是这些：",
    items: [
      "式神和 App 的版本",
      "系统和芯片",
      "界面语言",
      "连了哪几种聊天软件",
      "值班开没开",
      "哪一周装的，是不是本周、本月第一次报",
      "设置走到了哪一步：装好、连上聊天软件、开了值班",
      "前一天有没有发过消息，有没有写过草稿",
      "前一天出过哪类故障：登录过期、读不到、发不出、AI 用不了、更新失败",
      "用的是 Claude、Codex，还是都用",
    ],
    rules: "每天最多报一次，只用来统计。愿意的话，24 小时以后才报第一次。服务器用网络地址认出是哪个国家，地址不存。",
    again: {
      title: "我们想多统计四项数据，你愿意吗？", why: "你之前同意过每天报一次匿名统计。",
      free: "不愿意的话，原来那些也会停，功能照样都能用，以后不再问。",
      rules: "只用来统计。愿意的话，24 小时以后才报新的四项。服务器用网络地址认出是哪个国家，地址不存。",
      note: "愿意的话，运行 shikigami stats on。不愿意，运行 shikigami stats off，原来那些也会停。",
    },
    how: "看要发的原文：shikigami stats show。以后想改：shikigami stats on 或 shikigami stats off",
    note: "愿意的话，运行 shikigami stats on。不愿意，运行 shikigami stats off。没选就不发。",
    prompt: "你愿意吗？输入 y 是愿意，直接回车是不愿意，30 秒没回答就跳过：", skipped: "没有回答，什么都不发",
    kept: "匿名统计开着，只报原来那些。新加的几项，等你同意才报",
    on: "匿名统计开着，每天最多报一次", waits: (t) => "匿名统计开着，" + t + " 以后报第一次", off: "匿名统计关着，什么都不发", admin: "匿名统计已由管理员禁止", ban: "匿名统计已禁止",
    by: { admin: "文件", file: "文件", environment: "环境变量 DO_NOT_TRACK 或 SHIKIGAMI_NO_STATS" }, ask: "你还没有选，所以什么都没发", next: (t) => "下一次在 " + t + " 以后，发到 " + ADDRESS + "：", none: "现在什么都不会发",
    usage: "用法: shikigami stats [show | on | off]", self: "这是测试环境、CI 或源码运行，不计入", yours: "没有打开。要由你本人打开：在你自己的终端里运行 shikigami stats on，或者用 Mac App",
  },
  en: {
    title: "May we count these things?", why: "We would like to know how many computers use Shikigami and whether it runs well there.", free: "If you would rather not, everything still works and we will not ask again.",
    never: ["Nothing from your chats","No names, accounts, files or error messages either"], list: "This is what we would count:",
    items: [
      "The versions of Shikigami and its app",
      "System and chip",
      "Language",
      "Which kinds of chat app are connected",
      "Whether on-call is on",
      "The week it was installed in, and whether this is the first report this week and this month",
      "How far the setup got: installed, a chat app connected, on-call switched on",
      "Whether anything was sent and whether anything was drafted in the last day",
      "Which kinds of fault there were in the last day: login expired, cannot read, cannot send, AI not available, update failed",
      "Whether it uses Claude, Codex or both",
    ],
    rules: "Once a day at most, for statistics only. If you are fine with it, the first report goes out after 24 hours. The server tells the country from the network address and does not store the address.",
    again: {
      title: "May we count four more things?", why: "You agreed to an anonymous count once a day.",
      free: "If you would rather not, that one stops too. Everything still works, and we will not ask again.",
      rules: "For statistics only. If you are fine with it, the four new ones are reported after 24 hours. The server tells the country from the network address and does not store the address.",
      note: "If you are fine with it, run shikigami stats on. If not, run shikigami stats off, and the earlier ones stop too.",
    },
    how: "See the very text: shikigami stats show. Change it later: shikigami stats on or shikigami stats off",
    note: "If you are fine with it, run shikigami stats on. If not, run shikigami stats off. Nothing is sent until you choose.",
    prompt: "Is that fine with you? Type y for yes, press Return for no. Skipped after 30 seconds: ", skipped: "No answer, so nothing is sent",
    kept: "The anonymous count is on and reports what it did before. What is new waits until you agree",
    on: "The anonymous count is on, once a day at most", waits: (t) => "The anonymous count is on. The first report goes out after " + t, off: "The anonymous count is off. Nothing is sent", admin: "The anonymous count is blocked by your administrator", ban: "The anonymous count is blocked",
    by: { admin: "file", file: "file", environment: "the variable DO_NOT_TRACK or SHIKIGAMI_NO_STATS" }, ask: "You have not chosen yet, so nothing has been sent", next: (t) => "Next, after " + t + ", to " + ADDRESS + ":", none: "Nothing will be sent now",
    usage: "Usage: shikigami stats [show | on | off]", self: "This is a test, CI or a run from source, which is not counted", yours: "Not turned on. That is for you to do: run shikigami stats on in your own terminal, or use the Mac app",
  },
  ja: {
    title: "次のデータを集計してもよいですか？", why: "式神が何台のパソコンで使われ、問題なく動いているかを知るためです。", free: "断ってもすべて使えます。今後は確認しません。",
    never: ["チャットの内容は集めません","名前、アカウント、ファイル、エラーの文面も集めません"], list: "集計するのは次の項目です：",
    items: [
      "式神とアプリのバージョン",
      "OS とチップ",
      "表示言語",
      "接続しているチャットアプリの種類",
      "当番がオンかどうか",
      "インストールした週と、今週・今月で最初の送信かどうか",
      "設定がどこまで進んだか：インストール、チャットアプリの接続、当番オン",
      "直近 1 日に送信したかどうか、下書きを作ったかどうか",
      "直近 1 日に起きた不具合の種類：ログイン切れ、読み取れない、送信できない、AI が使えない、更新の失敗",
      "Claude と Codex のどちらを使っているか、または両方か",
    ],
    rules: "1 日 1 回まで、集計にだけ使います。同意した場合、最初に送るのは 24 時間後です。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。",
    again: {
      title: "あと 4 項目、集計してもよいですか？", why: "1 日 1 回の匿名の集計には、以前に同意しています。",
      free: "断った場合は、これまでの項目も送りません。それでもすべて使え、今後は確認しません。",
      rules: "集計にだけ使います。同意した場合、新しい 4 項目を送るのは 24 時間後です。国はサーバーがネットワークアドレスから判断し、アドレスは保存しません。",
      note: "かまわない場合は shikigami stats on、断る場合は shikigami stats off を実行してください。断ると、これまでの項目も止まります。",
    },
    how: "送る内容の原文：shikigami stats show。あとから変更：shikigami stats on または shikigami stats off",
    note: "かまわない場合は shikigami stats on、断る場合は shikigami stats off を実行してください。選ぶまでは何も送りません。",
    prompt: "集計してもよいですか？ よければ y、Enter だけなら断ります。30 秒たつと次へ進みます：", skipped: "回答がなかったため、何も送りません",
    kept: "匿名の集計はオンで、これまでの項目だけを送ります。新しい項目は、同意したあとに送ります",
    on: "匿名の集計はオンです。1 日 1 回まで送ります", waits: (t) => "匿名の集計はオンです。最初に送るのは " + t + " 以降です", off: "匿名の集計はオフです。何も送りません", admin: "匿名の集計は管理者が禁止しています", ban: "匿名の集計は禁止されています",
    by: { admin: "ファイル", file: "ファイル", environment: "環境変数 DO_NOT_TRACK または SHIKIGAMI_NO_STATS" }, ask: "まだ選んでいないため、何も送っていません", next: (t) => "次は " + t + " 以降に、" + ADDRESS + " へ送ります：", none: "今は何も送りません",
    usage: "使い方: shikigami stats [show | on | off]", self: "テスト、CI、ソースからの実行は数えません", yours: "オンにしていません。本人の操作が必要です。自分のターミナルで shikigami stats on を実行するか、Mac アプリを使ってください",
  },
  es: {
    title: "¿Te parece bien que contemos estos datos?", why: "Queremos saber en cuántos ordenadores se usa Shikigami y si funciona bien.", free: "Si prefieres que no, todo sigue funcionando y no te lo volveremos a preguntar.",
    never: ["Nada de tus chats","Tampoco nombres, cuentas, archivos ni el texto de los errores"], list: "Esto es lo que contaríamos:",
    items: [
      "Las versiones de Shikigami y de su app",
      "El sistema y el chip",
      "El idioma",
      "Qué tipos de app de chat están conectados",
      "Si la guardia está activa",
      "La semana en que se instaló y si es el primer envío de esta semana y de este mes",
      "Hasta dónde llegó la configuración: instalado, una app de chat conectada, guardia activada",
      "Si en el último día se envió algo y si se escribió algún borrador",
      "Qué tipos de fallo hubo en el último día: sesión caducada, leer, enviar, IA, actualización",
      "Si usa Claude, Codex o ambos",
    ],
    rules: "Como mucho una vez al día, solo para estadísticas. Si te parece bien, el primer envío sale pasadas 24 horas. El servidor deduce el país de la dirección de red y no guarda la dirección.",
    again: {
      title: "¿Te parece bien que contemos cuatro datos más?", why: "Ya aceptaste un recuento anónimo, una vez al día.",
      free: "Si prefieres que no, ese también se detiene. Todo sigue funcionando y no te lo volveremos a preguntar.",
      rules: "Solo para estadísticas. Si te parece bien, los cuatro datos nuevos se envían pasadas 24 horas. El servidor deduce el país de la dirección de red y no guarda la dirección.",
      note: "Si te parece bien, ejecuta shikigami stats on. Si no, ejecuta shikigami stats off, y lo de antes también se detiene.",
    },
    how: "Ver el texto exacto: shikigami stats show. Para cambiarlo: shikigami stats on o shikigami stats off",
    note: "Si te parece bien, ejecuta shikigami stats on. Si no, ejecuta shikigami stats off. Hasta que elijas no se envía nada.",
    prompt: "¿Te parece bien? Escribe s para sí; con Intro es que no. A los 30 segundos se omite: ", skipped: "Sin respuesta, así que no se envía nada",
    kept: "El recuento anónimo está activo y envía lo mismo que antes. Lo nuevo espera a que lo aceptes",
    on: "El recuento anónimo está activo, como mucho una vez al día", waits: (t) => "El recuento anónimo está activo. El primer informe sale después del " + t, off: "El recuento anónimo está desactivado. No se envía nada", admin: "Tu administrador ha bloqueado el recuento anónimo", ban: "El recuento anónimo está bloqueado",
    by: { admin: "archivo", file: "archivo", environment: "la variable DO_NOT_TRACK o SHIKIGAMI_NO_STATS" }, ask: "Aún no has elegido, así que no se ha enviado nada", next: (t) => "El próximo, después del " + t + ", a " + ADDRESS + ":", none: "Ahora no se enviará nada",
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

export const NEW = 4;
/** What it is about, before the choice. */
export function explained(w: Words, again: boolean): string {
  const { title, why, free, rules } = again ? w.again : w;
  return [title, why, free, "", w.never[0], w.never[1], "", w.list, ...(again ? w.items.slice(-NEW) : w.items).map((x) => "  - " + x), "", rules].join("\n");
}

/** Which explanation the app's window, or a terminal, has shown. One that got no answer is not shown again. */
type Place = "app" | "terminal";
const shownPath = (env: Env, where: Place) => join(shikigamiHome(env), "stats-asked-" + where);
const shown = (env: Env, where: Place): number => { try { return Number(readFileSync(shownPath(env, where), "utf8")) || 0; } catch { return 0; } };
const setShown = (env: Env, where: Place, told: number) => { mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 }); writeFileSync(shownPath(env, where), told + "\n", { mode: 0o600 }); };
/** Is there something that this user has to answer? Never after a no. */
const open = (s: State | undefined, told = ASKED): boolean => !s || (s.on && s.asked < told);

/** For every command. Says once, on stderr, that there is a choice, to a person who has no app that would ask. It is not an answer. */
export function explain(args: readonly string[], env: Env = process.env, { person = inPerson(env), app = hasApp(env), execPath = process.execPath, admin = adminBan(env), say = (s: string) => { process.stderr.write(s + "\n"); } } = {}): void {
  try {
    if (!counts(env, execPath)) return;
    heed(env);
    if (!person || app || banned(env, admin) || args.some((a) => a === "--json" || a.startsWith("--format") || a === "--jq")) return;
    const s = readState(env);
    if (!open(s) || shown(env, "terminal") >= ASKED) return;
    const w = words[detectLang(env as NodeJS.ProcessEnv)];
    say("\n" + explained(w, !!s) + "\n" + (s ? w.again.note : w.note) + "\n");
    setShown(env, "terminal", ASKED);
  } catch { /* no reason to fail a command, and nothing is sent */ }
}

/** Reading from a terminal in the background would stop the installer for good. */
function foreground(): boolean {
  try {
    if (process.platform === "win32") return true;
    if (process.platform === "linux") { const [, , group, , , front] = readFileSync("/proc/self/stat", "utf8").split(") ").pop()!.split(" "); return group === front; }
    return String(spawnSync("ps", ["-o", "stat=", "-p", String(process.pid)], { encoding: "utf8", timeout: 5_000 }).stdout).includes("+");
  } catch { return false; }
}
/** A line from the terminal, undefined when none came. What was typed before the question is no answer to it. On a Mac, Bun cannot read
 * /dev/tty itself, which is all that an installer in a pipe has, so `cat` does. */
async function line(prompt: string, say: (s: string) => void, wait = 30_000): Promise<string | undefined> {
  const cat = process.platform === "win32" ? undefined : spawn("cat", [], { stdio: [0, "pipe", "ignore"] }), input = cat?.stdout ?? process.stdin;
  let text = "", asked = false, done = (_: string | undefined) => {};
  const answer = new Promise<string | undefined>((resolve) => { done = resolve; });
  input.setEncoding("utf8");
  input.on("data", (x) => { if (!asked) return; text += x; if (text.includes("\n")) done(text.split("\n")[0]!); });
  input.on("end", () => done(undefined)); input.on("error", () => done(undefined)); cat?.on("error", () => done(undefined));
  await Bun.sleep(200);
  asked = true; say(prompt);
  const timer = setTimeout(() => done(undefined), wait), got = await answer;
  clearTimeout(timer); input.pause(); cat?.kill("SIGKILL");
  if (got === undefined) say("\n");
  return got;
}
const YES = /^(?:y|yes|ok|s|si|sí|是|好|可以|愿意|はい)$/i;
/** The installer's last step, where no app asks: only a person at a terminal is asked, once. Return is no. No answer within 30 seconds is
 * none, and nothing is sent. It must never keep an installation from ending. */
export async function askHere(env: Env = process.env, { person = inPerson(env, isatty(0) && isatty(1)) && foreground(), app = hasApp(env), now = Date.now(), execPath = process.execPath, admin = adminBan(env), say = (s: string) => { writeSync(1, s); }, read = line } = {}): Promise<void> {
  try {
    if (!counts(env, execPath)) return;
    heed(env);
    const s = readState(env);
    if (!person || app || banned(env, admin) || !open(s) || shown(env, "terminal") >= ASKED) return;
    const w = words[detectLang(env as NodeJS.ProcessEnv)];
    say("\n" + explained(w, !!s) + "\n" + w.how + "\n\n");
    const got = await read(w.prompt, say);
    setShown(env, "terminal", ASKED);
    if (got === undefined) { say((s ? w.kept : w.skipped) + "\n"); return; }
    if (YES.test(got.trim())) agree(env, now); else refuse(env);
    const v = view(env, now, admin);
    say((v.state === "waits" ? w.waits(when(v.at!)) : v.state === "on" ? w.on : w.off) + "\n");
  } catch { /* nothing is sent */ }
}
const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** For the app and for "stats": how it stands. ask: the explanation is still to be shown. again: only that of what is new, and `next` goes
 * out meanwhile, without it. like: what it would be with it. pop: the app's window has not asked yet. */
export interface View { state: "ask" | "waits" | "on" | "off" | "banned"; by?: Ban; path?: string; why?: string; at?: number; next?: string; again?: true; like?: string; pop?: true }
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
    ...(again ? { again } : {}), ...(like ? { like: letter(like) } : {}), ...(open(s, told) && shown(env, "app") < told ? { pop: true as const } : {}),
  };
}

/** Which explanation the app has to show. One from before there were two says nothing, and a yes in it is a yes to the first. */
export const EXPLAINS = "SHIKIGAMI_EXPLAINS";
/** "shikigami stats". With --json for the app, which says "ok" and "off" for its two buttons, and "shown" when its window was closed. */
export function cmdStats(args: readonly string[], env: Env = process.env, { now = Date.now(), execPath = process.execPath, admin = adminBan(env), person = inPerson(env), out = (s: string) => { console.log(s); } } = {}): number {
  const json = args.includes("--json"), [what = "", ...more] = args.filter((a) => a !== "--json"), w = words[detectLang(env as NodeJS.ProcessEnv)], told = json ? Math.max(1, Math.min(ASKED, Math.floor(Number(env[EXPLAINS])) || 1)) : ASKED;
  if (more.length || !["", "show", "on", "ok", "off", ...(json ? ["shown"] : [])].includes(what)) { console.error(w.usage); return 2; }
  if (what === "off") refuse(env);
  else heed(env);
  if (what === "shown" && !inSession(env)) setShown(env, "app", told);
  if ((what === "on" || what === "ok") && !banned(env, admin)) {
    // Yes is the user's own word: in their terminal, or in the app, which asks with --json. A session cannot say it for them,
    // least of all after they said no.
    const s = readState(env);
    if (!(s?.on && s.asked >= told) && (json ? inSession(env) : !person)) { console.error(w.yours); return 1; }
    if (!json) out(explained(w, !!s?.on) + "\n" + w.how + "\n");
    agree(env, now, told);
  }
  const v = view(env, now, admin, told), counted = counts(env, execPath);
  if (json) { out(JSON.stringify({ ...v, counted })); return 0; }
  if (!counted) out(w.self);
  out(v.state === "banned" ? (v.by === "admin" ? w.admin : w.ban) + " (" + v.why + ")" : v.again ? w.kept : v.state === "ask" ? w.ask : v.state === "off" ? w.off : v.state === "waits" ? w.waits(when(v.at!)) : w.on);
  if (what === "show") out(v.next !== undefined && (v.state !== "ask" || v.again) ? "\n" + w.next(when(v.at!)) + "\n" + v.next : v.next !== undefined ? "\n" + v.next : "\n" + w.none);
  return 0;
}
