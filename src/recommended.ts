// What goes well with Shikigami and is not here yet, to install in one go: at the first use, on the page of tools, and with
// "shikigami recommend". Each program comes from its own makers and is checked before it is put in place; nothing is passed
// on by us. One that fails leaves the others alone. Signing in, permissions and scanning a code are left to the user.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { homedir, release, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { findAis, type FoundAi } from "./ai.ts";
import { detectLang, type Locale } from "./i18n.ts";
import { BUSY, toolDeps, toolEnv, type ToolDeps } from "./tools.ts";
import { installWacli, noWacli, usableWacli } from "./platforms/index.ts";

type Env = NodeJS.ProcessEnv;
type Text = Record<Locale, string>;
/** What only the programs themselves can tell. */
export interface Programs { ais: FoundAi[]; wacli: boolean }
/** Waits for each of them. */
export const askPrograms = (env: Env = process.env): Programs => ({ ais: findAis(env), wacli: usableWacli(env) !== null });
/** The hidden command that prints it. */
export const ASK_COMMAND = "_programs";
export type ExtraId = "rex" | "codex" | "claude" | "lark-cli" | "dws" | "wacli" | "wechat-use" | "stop-slop" | "chrome-use" | "ocs" | "reminders-use";
/** Why one was not installed. */
export type Fault = "download" | "check" | "failed";
type Percent = (done: number, all: number) => void;

export interface ExtraDeps {
  env: Env; platform: NodeJS.Platform; arch: string;
  /** The version of the system's kernel: 24 is macOS 15. */
  kernel: string;
  /** A program of this name is here. */
  has: (name: string) => boolean;
  /** An app of this name is in one of the folders for apps. */
  app: (...names: string[]) => boolean;
  ais: () => FoundAi[];
  install: Record<ExtraId, (percent: Percent) => Promise<Fault | undefined>>;
  /** What the user was told or said about Rex: nothing yet, "said" once, or "no". */
  rex: () => string;
  settle: (word: "said" | "no") => void;
}
interface Extra {
  id: ExtraId; title: string; line: Text; /** What the user should know before. */ note?: Text;
  /** What comes next, once it is installed. */
  next?: Text;
  /** About how much is downloaded. */
  mb: number; link?: string;
  /** It can be used on this computer. */
  fits: (d: ExtraDeps) => boolean;
  here: (d: ExtraDeps) => boolean;
  /** This user has a use for it, going by what is on the computer. */
  wanted: (d: ExtraDeps, l: Locale) => boolean;
  /** Not ticked: it costs, or carries a risk that only the user can take. */
  asks?: true;
}
const DESKTOPS = { lark: ["Lark", "LarkSuite", "Feishu", "飞书"], dingtalk: ["DingTalk", "钉钉"], whatsapp: ["WhatsApp"], wechat: ["WeChat", "微信"], slack: ["Slack"] };
const mac = (d: ExtraDeps) => d.platform === "darwin", usual = (d: ExtraDeps) => ["arm64", "x64"].includes(d.arch) && ["darwin", "linux", "win32"].includes(d.platform);
/** The user chats there, or nothing tells where they chat. */
const chats = (d: ExtraDeps, names: string[]) => d.app(...names) || !Object.values(DESKTOPS).some((n) => d.app(...n));
const noAi = (d: ExtraDeps) => d.ais().length === 0;

export const EXTRAS: readonly Extra[] = [
  { id: "rex", title: "Rex", mb: 55, link: "https://www.superlogical.com/terms",
    line: { zh: "放 AI 会话的终端。有了它，式神能给接管的聊天和要办的邮件各开一个会话，你点一下就到；关了窗口照样在跑，闲着的能收起来省内存", en: "A terminal for AI sessions. With it Shikigami opens a session for a covered chat or a mail to deal with, one click away. They go on with the window closed, and idle ones can be put away to free memory", ja: "AI セッション用のターミナル。式神が、任せたチャットや対応するメールごとにセッションを開き、クリックひとつで移れます。ウィンドウを閉じても動き続け、使っていないものはしまってメモリを空けられます", es: "Un terminal para sesiones de IA. Con él, Shikigami abre una sesión para un chat a su cargo o un correo por resolver, a un clic. Siguen con la ventana cerrada, y las inactivas se pueden guardar para liberar memoria" },
    next: { zh: "下一步：打开 Rex。想从式神直接跳到对应的标签，要在 Rex 的 Settings > General > Client Info 里打开 Remote Control，这一步只能你自己点", en: "Next: open Rex. For Shikigami to take you straight to a tab, turn on Remote Control in Rex under Settings > General > Client Info. Only you can do that", ja: "次は Rex を開いてください。式神から目的のタブへ直接移るには、Rex の Settings > General > Client Info で Remote Control をオンにします。これはご自身で行ってください", es: "Ahora abre Rex. Para que Shikigami te lleve directo a una pestaña, activa Remote Control en Rex, en Settings > General > Client Info. Solo puedes hacerlo tú" },
    note: { zh: "免费，由 Superlogical 提供。安装就表示同意它的使用条款", en: "Free, made by Superlogical. By installing it you accept its terms", ja: "無料、Superlogical 製。インストールすると利用規約に同意したことになります", es: "Gratis, de Superlogical. Al instalarlo aceptas sus condiciones" },
    fits: (d) => mac(d) && d.arch === "arm64" && Number(d.kernel.split(".")[0]) >= 24, here: (d) => d.app("Rex") || d.has("rex"), wanted: () => true },
  { id: "codex", title: "Codex", mb: 140,
    line: { zh: "替你写回复的 AI，OpenAI 出的", en: "The AI that writes your replies, from OpenAI", ja: "返信を書く AI。OpenAI 製", es: "La IA que redacta tus respuestas, de OpenAI" },
    note: { zh: "这台电脑上还没有能用的 AI。装好后要登录 ChatGPT 账号", en: "There is no AI on this computer yet. Afterwards you sign in with a ChatGPT account", ja: "このパソコンにはまだ AI がありません。入れたあと ChatGPT アカウントでログインします", es: "Este equipo aún no tiene ninguna IA. Después entras con una cuenta de ChatGPT" },
    fits: usual, here: (d) => d.ais().some((a) => a.id === "codex"), wanted: noAi },
  { id: "claude", title: "Claude Code", mb: 340, asks: true,
    line: { zh: "也能写回复的 AI，Anthropic 出的", en: "Another AI that can write them, from Anthropic", ja: "返信を書ける別の AI。Anthropic 製", es: "Otra IA que puede redactarlas, de Anthropic" },
    note: { zh: "要付费的 Claude 账号，装好后登录。有一个 AI 就够了", en: "Needs a paid Claude account, which you sign in with afterwards. One AI is enough", ja: "有料の Claude アカウントが必要で、入れたあとログインします。AI は 1 つで足ります", es: "Requiere una cuenta de Claude de pago, con la que entras después. Con una IA basta" },
    fits: usual, here: (d) => d.ais().some((a) => a.id === "claude"), wanted: noAi },
  { id: "lark-cli", title: "lark-cli", mb: 16,
    line: { zh: "飞书官方的命令行，式神靠它收发飞书消息", en: "Lark's own command line, which Shikigami reads and sends with", ja: "Lark 公式のコマンド。式神が Lark の送受信に使います", es: "La línea de comandos de Lark, con la que Shikigami lee y envía" },
    note: { zh: "登录在后面连接飞书时进行", en: "You sign in later, when you connect Lark", ja: "ログインは、あとで Lark を接続するときに行います", es: "Entras más tarde, al conectar Lark" },
    fits: usual, here: (d) => d.has("lark-cli"), wanted: (d) => chats(d, DESKTOPS.lark) },
  { id: "dws", title: "dws", mb: 21,
    line: { zh: "钉钉官方的命令行，式神靠它收发钉钉消息", en: "DingTalk's own command line, which Shikigami reads and sends with", ja: "DingTalk 公式のコマンド。式神が DingTalk の送受信に使います", es: "La línea de comandos de DingTalk, con la que Shikigami lee y envía" },
    note: { zh: "装好后要登录钉钉，有的公司要管理员同意", en: "You sign in to DingTalk afterwards. In some companies an admin has to agree", ja: "入れたあと DingTalk にログインします。会社によっては管理者の同意が必要です", es: "Después entras en DingTalk. En algunas empresas debe aceptarlo un administrador" },
    fits: usual, here: (d) => d.has("dws"), wanted: (d) => chats(d, DESKTOPS.dingtalk) },
  { id: "wacli", title: "wacli", mb: 9,
    line: { zh: "式神靠它连接 WhatsApp", en: "Shikigami connects to WhatsApp with it", ja: "式神が WhatsApp への接続に使います", es: "Con ella Shikigami se conecta a WhatsApp" },
    note: { zh: "不是 WhatsApp 官方的。装好后用手机扫码", en: "Not from WhatsApp itself. Afterwards you scan a code with your phone", ja: "WhatsApp 公式のものではありません。入れたあとスマホでコードを読み取ります", es: "No es de WhatsApp. Después escaneas un código con el móvil" },
    fits: (d) => noWacli(d.platform, d.arch, d.kernel) === undefined, here: (d) => d.has("wacli"), wanted: (d) => chats(d, DESKTOPS.whatsapp) },
  { id: "wechat-use", title: "wechat-use", mb: 41, asks: true, link: "https://github.com/leeguooooo/wechat-use",
    line: { zh: "式神替你回微信就靠它", en: "What Shikigami answers WeChat with", ja: "式神が WeChat に返信するために使います", es: "Con esto responde Shikigami en WeChat" },
    note: { zh: "不是腾讯的工具。微信把自动回复和账号多开列为外挂，账号可能被处置，重要的号别用。要申请激活码，人工审核 1 到 24 小时，只能个人研究用", en: "Not a Tencent tool. WeChat counts automatic replies and a second WeChat as banned tools and may penalise the account: do not use one that matters to you. It needs an activation code that a person approves within 1 to 24 hours, and is for personal research only", ja: "Tencent のツールではありません。WeChat は自動返信と複数起動を不正ツールとしており、アカウントが処分されるおそれがあります。大切なアカウントでは使わないでください。有効化コードの審査に 1〜24 時間かかり、個人の研究用途のみです", es: "No es de Tencent. WeChat considera herramientas prohibidas las respuestas automáticas y un segundo WeChat, y puede sancionar la cuenta: no uses una que te importe. Requiere un código que una persona aprueba en 1 a 24 horas, y es solo para investigación personal" },
    fits: (d) => mac(d) && d.arch === "arm64", here: (d) => d.has("wechat-use") || d.has("wechat"), wanted: (d) => chats(d, DESKTOPS.wechat) },
  { id: "stop-slop", title: "stop-slop", mb: 1,
    line: { zh: "发中文回复前查一遍，读起来不像 AI 写的。没有它，中文回复不会自动发出", en: "Checks Chinese replies before they go out. Without it they wait for you", ja: "中国語の返信を送る前に確認します。ないと自動では送られません", es: "Revisa las respuestas en chino antes de enviarlas. Sin él, esperan por ti" },
    fits: (d) => mac(d) || d.platform === "win32" && d.arch === "x64", here: (d) => d.has("stop-slop"), wanted: (_, l) => l === "zh" },
  { id: "chrome-use", title: "chrome-use", mb: 38,
    line: { zh: "让 AI 用你自己的 Chrome 上网办事，登录过的网站直接能用", en: "Lets your AI get things done in your own Chrome, on sites you are signed in to", ja: "AI がいつもの Chrome で、ログイン済みのサイトを使って用事を片づけます", es: "Tu IA hace gestiones en tu propio Chrome, en los sitios donde ya entraste" },
    note: { zh: "装好后要你在 Chrome 商店里点一下，加上扩展", en: "Afterwards you add its extension in the Chrome store", ja: "入れたあと、Chrome ストアで拡張機能を追加します", es: "Después añades su extensión en la tienda de Chrome" },
    fits: usual, here: (d) => d.has("chrome-use"), wanted: () => true },
  { id: "ocs", title: "ocs", mb: 68,
    line: { zh: "让几个 AI 会话互相传话，有人回了能叫醒会话", en: "Lets AI sessions talk to each other, and wakes one when somebody replies", ja: "AI のセッション同士で連絡でき、返信が来るとセッションを起こします", es: "Permite que las sesiones de IA se hablen y despierta a una cuando alguien responde" },
    fits: (d) => mac(d) && d.arch === "arm64", here: (d) => d.has("ocs"), wanted: () => true },
  { id: "reminders-use", title: "reminders-use", mb: 1,
    line: { zh: "把邮件里要你办的事同步到「提醒事项」，手机上也能看、能勾", en: "Puts what your mail wants you to do into Reminders, so it is on your phone too", ja: "メールで頼まれたことを「リマインダー」に入れ、スマホでも確認できます", es: "Lleva a Recordatorios lo que te piden por correo, y así también al móvil" },
    note: { zh: "装好后要你在 macOS 里允许一次。先在「待办」页打开才会用到", en: "Afterwards you allow it once in macOS. It is used once you turn on To-dos", ja: "入れたあと、macOS で一度許可します。「やること」をオンにすると使われます", es: "Después lo permites una vez en macOS. Se usa cuando actives Pendientes" },
    // Made for macOS 14. Only of use to who reads mail here.
    fits: (d) => mac(d) && Number(d.kernel.split(".")[0]) >= 23, here: (d) => d.has("reminders-use"), wanted: (d) => d.has("mail-use") },
];

// ---- fetching ---------------------------------------------------------------------------------------------------

const MOST_BYTES = 400 * 1024 * 1024;
const get = async (url: string, ms = 30_000): Promise<string> => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Error("HTTP " + r.status); return r.text(); };
/** Writes a download to a file and returns its SHA-256. */
export async function download(url: string, to: string, percent: Percent, size = 0, from: typeof fetch = fetch): Promise<string> {
  const r = await from(url, { signal: AbortSignal.timeout(20 * 60_000) });
  if (!r.ok || !r.body) throw Error("HTTP " + r.status);
  const all = size || Number(r.headers.get("content-length") ?? 0), sum = createHash("sha256"), file = openSync(to, "wx", 0o600);
  let done = 0;
  try {
    for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
      done += part.length;
      if (done > MOST_BYTES) throw Error("too large");
      sum.update(part); writeSync(file, part); percent(done, all);
    }
  } finally { closeSync(file); }
  if (size && done !== size) throw Error("cut off");
  return sum.digest("hex");
}
const ok = (cmd: string, args: string[], ms = 120_000) => spawnSync(cmd, args, { stdio: "ignore", timeout: ms, windowsHide: true }).status === 0;
/** Signed by this team. A checksum from the same place as the file says nothing about who made it. */
const signedBy = (path: string, team: string, id = "") => ok("/usr/bin/codesign", ["--verify", "--deep", "--strict", '-R=anchor apple generic and certificate leaf[subject.OU] = "' + team + '"' + (id && ' and identifier "' + id + '"'), path]);
async function inFolder<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "shikigami-get-"));
  try { return await work(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export interface Release { repo: string; program: string; /** The team that signs it for macOS. */ team?: string; file: (version: string, platform: NodeJS.Platform, arch: string) => string; sums: (file: string) => string; /** The folder in it that has the program. */ inside?: (file: string) => string }
export const RELEASES: Record<"lark-cli" | "dws" | "stop-slop" | "gh", Release> = {
  "lark-cli": { repo: "larksuite/cli", program: "lark-cli", team: "JBRN9C6V7T", sums: () => "checksums.txt", file: (v, p, a) => "lark-cli-" + v + "-" + (p === "win32" ? "windows" : p) + "-" + (a === "x64" ? "amd64" : a) + (p === "win32" ? ".zip" : ".tar.gz") },
  dws: { repo: "DingTalk-Real-AI/dingtalk-workspace-cli", program: "dws", team: "XN6U3EV979", sums: () => "checksums.txt", file: (_, p, a) => "dws-" + (p === "win32" ? "windows" : p) + "-" + (a === "x64" ? "amd64" : a) + (p === "win32" ? ".zip" : ".tar.gz") },
  gh: { repo: "cli/cli", program: "gh", team: "VEKTX9H2N7", sums: (f) => f.replace(/^(gh_[^_]+)_.*$/, "$1_checksums.txt"), inside: (f) => f.replace(/\.(?:zip|tar\.gz)$/, "") + "/bin", file: (v, p, a) => "gh_" + v + "_" + (p === "win32" ? "windows" : p === "darwin" ? "macOS" : p) + "_" + (a === "x64" ? "amd64" : a) + (p === "linux" ? ".tar.gz" : ".zip") },
  "stop-slop": { repo: "leeguooooo/stop-slop-zh", program: "stop-slop", sums: (f) => f + ".sha256", file: (_, p, a) => "stop-slop-" + (a === "x64" ? "x86_64" : "aarch64") + (p === "win32" ? "-pc-windows-msvc.zip" : "-apple-darwin.tar.gz") },
};
/** The checksum of a file in a list of them, or in a list for it alone. */
export const sumOf = (sums: string, file: string): string | undefined => sums.split("\n").map((x) => x.trim().split(/\s+\*?/)).find(([s, f]) => /^[0-9a-f]{64}$/.test(s ?? "") && (f === undefined || f === file))?.[0];
/** The newest release of a program on GitHub, checked and put beside the user's other programs. */
async function fromGitHub(r: Release, d: Pick<ExtraDeps, "env" | "platform" | "arch">, percent: Percent): Promise<Fault | undefined> {
  return inFolder(async (dir) => {
    const at = "https://github.com/" + r.repo + "/releases/", name = r.program + (d.platform === "win32" ? ".exe" : "");
    let file = "", sum = "", want: string | undefined;
    try {
      const page = await fetch(at + "latest", { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(30_000) }), tag = /\/releases\/tag\/(v[\w.-]+)$/.exec(page.headers.get("location") ?? "")?.[1];
      if (!tag) return "download";
      file = r.file(tag.slice(1), d.platform, d.arch);
      want = sumOf(await get(at + "download/" + tag + "/" + r.sums(file)), file);
      sum = await download(at + "download/" + tag + "/" + file, join(dir, file), percent);
    } catch { return "download"; }
    if (!want || sum !== want) return "check";
    const out = join(dir, "out"), inside = d.platform === "win32" ? undefined : r.inside?.(file);
    let got = join(out, ...(inside ? inside.split("/") : []), name);
    mkdirSync(out);
    // Windows has bsdtar, which reads zip files too.
    if (!ok("tar", ["-xf", join(dir, file), "-C", out])) return "check";
    if (!existsSync(got) && r.inside) got = join(out, "bin", name); // gh for Windows has no folder of its own around it
    if (!existsSync(got)) return "check";
    if (d.platform === "darwin" && r.team && !signedBy(got, r.team)) return "check";
    const to = programsDir(d), part = join(to, "." + name + "." + process.pid + ".part");
    mkdirSync(to, { recursive: true });
    try { await Bun.write(part, Bun.file(got)); chmodSync(part, 0o755); renameSync(part, join(to, name)); } finally { rmSync(part, { force: true }); }
    return undefined;
  });
}
const programsDir = (d: Pick<ExtraDeps, "env" | "platform">) => (d.platform === "win32" ? dirname(process.execPath) : join(d.env.HOME || homedir(), ".local", "bin"));

const REX_FEED = "https://blob.superlogical.com/public/rex-app/stable-arm64/";
/** The newest Rex in its own list of updates, which only names files beside it. */
export function newestRex(feed: string): { url: string; size: number } | undefined {
  const m = /<enclosure\s[^>]*>/.exec(feed)?.[0] ?? "", url = /\burl="([^"]+)"/.exec(m)?.[1] ?? "", size = Number(/\blength="(\d+)"/.exec(m)?.[1]);
  return url.startsWith(REX_FEED) && /^Rex-[\w.-]+\.dmg$/.test(url.slice(REX_FEED.length)) && size > 0 ? { url, size } : undefined;
}
async function rex(env: Env, percent: Percent): Promise<Fault | undefined> {
  return inFolder(async (dir) => {
    const image = join(dir, "Rex.dmg"), disk = join(dir, "disk");
    try {
      const it = newestRex(await get(REX_FEED + "appcast.xml"));
      if (!it) return "download";
      await download(it.url, image, percent, it.size);
    } catch { return "download"; }
    mkdirSync(disk);
    if (!ok("/usr/bin/hdiutil", ["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", disk, image])) return "check";
    try {
      const app = join(disk, "Rex.app");
      if (!signedBy(app, "AG92C3PT77", "com.superlogical.rex") || !ok("/usr/sbin/spctl", ["--assess", "--type", "execute", app])) return "check";
      // Whoever may not write into /Applications has a folder of their own.
      for (const to of ["/Applications", join(env.HOME || homedir(), "Applications")]) {
        const part = join(to, ".Rex.app." + process.pid + ".part");
        try {
          mkdirSync(to, { recursive: true });
          if (!ok("/usr/bin/ditto", [app, part])) continue;
          renameSync(part, join(to, "Rex.app"));
          return undefined;
        } catch { /* the next folder */ } finally { rmSync(part, { recursive: true, force: true }); }
      }
      return "failed";
    } finally { ok("/usr/bin/hdiutil", ["detach", "-force", disk]); }
  });
}
/** An AI comes with the installer of its makers, which checks what it downloads. */
async function byScript(url: string, d: Pick<ExtraDeps, "env" | "platform">): Promise<Fault | undefined> {
  return inFolder(async (dir) => {
    const win = d.platform === "win32", at = join(dir, win ? "install.ps1" : "install.sh");
    try { await Bun.write(at, await get(url + (win ? ".ps1" : ".sh"))); } catch { return "download"; }
    const p = Bun.spawn(win ? ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", at] : ["/bin/bash", at],
      { env: { ...toolEnv(d.env), CODEX_NON_INTERACTIVE: "1" }, cwd: d.env.HOME || homedir(), stdin: "ignore", stdout: "ignore", stderr: "ignore", timeout: 20 * 60_000, windowsHide: true });
    return (await p.exited) === 0 ? undefined : "failed";
  });
}
/** One of the "use" family, by their own manager. */
export async function byUse(id: string, env: Env, t: Pick<ToolDeps, "use" | "bring" | "now" | "wait"> = toolDeps(env), what: "install" | "upgrade" = "install"): Promise<Fault | undefined> {
  // One from before its list does not know --agents: a newer one is brought first.
  if ((await t.use(15_000)?.(["catalog", "--help"]))?.code !== 0 && !(await t.bring())) return "download";
  for (const until = t.now() + 10 * 60_000; ; await t.wait(5_000)) {
    const code = (await t.use(9 * 60_000)?.(what === "install" ? ["install", id, "--agents", "--json"] : ["upgrade", id, "--json"]))?.code;
    if (code === 0) return undefined;
    if (code !== BUSY || t.now() > until) return "failed";
  }
}

/** GitHub's own program, for the notes: src/notes.ts. */
export const getGh = (env: Env): Promise<Fault | undefined> => fromGitHub(RELEASES.gh, { env, platform: process.platform, arch: process.arch }, () => {});

export function extraDeps(env: Env = process.env): ExtraDeps {
  const d = { env, platform: process.platform, arch: process.arch as string }, home = env.HOME || homedir();
  const mark = join(home, ".shikigami", "rex-offered");
  return {
    ...d, kernel: release(),
    rex: () => { try { return readFileSync(mark, "utf8").trim(); } catch { return ""; } },
    settle: (word) => { mkdirSync(dirname(mark), { recursive: true, mode: 0o700 }); writeFileSync(mark, word + "\n", { mode: 0o600 }); },
    has: (name) => (name === "wacli" ? usableWacli(env) !== null : name === "stop-slop" && d.platform === "win32" && existsSync(join(programsDir(d), "stop-slop.exe")) || Bun.which(name, { PATH: toolEnv(env).PATH }) !== null),
    app: (...names) => d.platform === "darwin" && names.some((n) => ["/Applications", join(home, "Applications")].some((dir) => existsSync(join(dir, n + ".app")))),
    ais: () => findAis(env),
    install: {
      rex: (p) => rex(env, p),
      codex: () => byScript("https://chatgpt.com/codex/install", d), claude: () => byScript("https://claude.ai/install", d),
      "lark-cli": (p) => fromGitHub(RELEASES["lark-cli"], d, p), dws: (p) => fromGitHub(RELEASES.dws, d, p), "stop-slop": (p) => fromGitHub(RELEASES["stop-slop"], d, p),
      wacli: async () => { const r = await installWacli(env); return "bin" in r ? undefined : r.lacks === "download" ? "download" : r.lacks === "checksum" || r.lacks === "broken" ? "check" : "failed"; },
      "wechat-use": () => byUse("wechat-use", env), "chrome-use": () => byUse("chrome-use", env), "reminders-use": () => byUse("reminders-use", env), ocs: () => byUse("ocs", env),
    },
  };
}

// ---- the list ---------------------------------------------------------------------------------------------------

type State = "missing" | "waits" | "works" | "here" | "failed";
/** Lists what is recommended here, and installs what the user leaves ticked, one after the other. */
export class Recommended {
  private rows = new Map<ExtraId, { state: State; percent?: number; fault?: Fault }>();
  private looked = false;
  private busy: Promise<void> | undefined;
  changed: () => void = () => {};
  constructor(private deps: ExtraDeps = extraDeps()) {}

  /** Looks at what is on this computer. What was installed here stays on the list, so that the user sees it done. */
  look(l: Locale, asked?: Programs): void {
    if (this.busy) return;
    const ais = asked?.ais ?? this.deps.ais(), d = { ...this.deps, ais: () => ais, has: (name: string) => (asked && name === "wacli" ? asked.wacli : this.deps.has(name)) };
    for (const x of EXTRAS) {
      const was = this.rows.get(x.id);
      if (x.here(d)) { if (was) this.rows.set(x.id, { state: "here" }); }
      else if (was?.state === "failed") continue;
      else if (was || x.fits(d) && x.wanted(d, l)) this.rows.set(x.id, { state: "missing" });
    }
    this.looked = true;
    this.changed();
  }
  view(l: Locale): { looked: boolean; busy: boolean; items: object[] } {
    return { looked: this.looked, busy: this.busy !== undefined, items: EXTRAS.flatMap((x) => {
      const r = this.rows.get(x.id);
      return r ? [{ id: x.id, title: x.title, line: x.line[l], ...(x.note ? { note: x.note[l] } : {}), mb: x.mb, ...(x.link ? { link: x.link } : {}), ...(x.next ? { next: x.next[l] } : {}), ...(x.id === "rex" ? { best: true, ...(this.deps.rex() === "no" ? { declined: true } : {}) } : {}), on: !x.asks, ...r }] : [];
    }) };
  }
  /** Starts on these; false when nothing of them can be installed. Only what is on the list ever is. */
  install(ids: readonly string[]): boolean {
    const todo = EXTRAS.filter((x) => ids.includes(x.id) && ["missing", "failed"].includes(this.rows.get(x.id)?.state ?? ""));
    if (this.busy || todo.length === 0) return false;
    for (const x of todo) this.rows.set(x.id, { state: "waits" });
    this.busy = this.work(todo).finally(() => { this.busy = undefined; this.changed(); });
    this.changed();
    return true;
  }
  /** The user does not want Rex: it is not brought up again. It stays on the list, for whoever looks there. */
  no(): void { this.deps.settle("no"); this.changed(); }
  /** What a session may say about Rex: once on a computer, and never after a no. Noted before it is said. */
  offer(l: Locale): string | undefined {
    const x = EXTRAS[0]!;
    if (this.deps.rex() !== "" || this.rows.get("rex")?.state !== "missing") return undefined;
    this.deps.settle("said");
    return x.title + ": " + x.line[l] + "\n" + x.note![l] + " " + x.link;
  }
  /** Resolves when nothing is being installed. */
  async done(): Promise<void> { await this.busy; }
  private async work(todo: Extra[]): Promise<void> {
    for (const x of todo) {
      const set = (r: { state: State; percent?: number; fault?: Fault }) => { this.rows.set(x.id, r); this.changed(); };
      set({ state: "works" });
      let fault: Fault | undefined, last = -1;
      try { fault = await this.deps.install[x.id]((done, all) => { const n = all > 0 ? Math.min(99, Math.floor((done / all) * 100)) : -1; if (n > last) set({ state: "works", percent: (last = n) }); }); } catch { fault = "failed"; }
      // An installer that ended well and left nothing did not work, whatever it said.
      if (!fault && !x.here(this.deps)) fault = "failed";
      set(fault ? { state: "failed", fault } : { state: "here" });
    }
  }
}

// ---- shikigami recommend ----------------------------------------------------------------------------------------

const words: Record<Locale, { usage: string; none: string; how: string; later: string; works: (t: string) => string; here: string; failed: Record<Fault, string>; again: (ids: string) => string; best: string; no: string; offer: string; unknown: (id: string) => string }> = {
  en: { usage: "shikigami recommend [--json] | recommend install [<name> …] | recommend offer|no", none: "Nothing is missing that Shikigami would recommend here.", how: "Install all that are ticked: shikigami recommend install. Only some: name them.", later: "only when named", works: (t) => "Installing " + t + "…", here: "installed", failed: { download: "could not be downloaded", check: "is not what its makers signed or published; nothing was installed", failed: "was not installed" }, again: (ids) => "Try again: shikigami recommend install " + ids, best: "strongly recommended", no: "Rex will not be brought up again. It stays under: shikigami recommend", offer: "Install it on the Overview of the app, or with: shikigami recommend install rex. Not wanted: shikigami recommend no", unknown: (id) => id + " is not on the list" },
  zh: { usage: "shikigami recommend [--json] | recommend install [<名字> …] | recommend offer|no", none: "推荐的都已经有了，没有要装的。", how: "把打勾的都装上：shikigami recommend install。只装几样就写上名字。", later: "写了名字才装", works: (t) => "正在装 " + t + "…", here: "装好了", failed: { download: "没下载成功", check: "和官方签名或公布的校验值对不上，没有安装", failed: "没装上" }, again: (ids) => "再试一次：shikigami recommend install " + ids, best: "强烈推荐", no: "以后不再提 Rex。想装时看 shikigami recommend", offer: "在 App 的「总览」里点一下就能装，或者运行 shikigami recommend install rex。不要就运行 shikigami recommend no", unknown: (id) => "推荐里没有 " + id },
  ja: { usage: "shikigami recommend [--json] | recommend install [<名前> …] | recommend offer|no", none: "おすすめのものはすべて入っています。", how: "チェック済みのものをすべて入れる: shikigami recommend install。一部だけなら名前を書いてください。", later: "名前を書いたときだけ", works: (t) => t + " を入れています…", here: "入りました", failed: { download: "ダウンロードできませんでした", check: "公式の署名またはチェックサムと一致しないため、入れていません", failed: "入れられませんでした" }, again: (ids) => "もう一度: shikigami recommend install " + ids, best: "強くおすすめ", no: "Rex のことはもうお知らせしません。入れたいときは shikigami recommend をご覧ください", offer: "アプリのホームか shikigami recommend install rex で入れられます。不要なら shikigami recommend no", unknown: (id) => id + " はおすすめにありません" },
  es: { usage: "shikigami recommend [--json] | recommend install [<nombre> …] | recommend offer|no", none: "Ya está todo lo que Shikigami recomienda aquí.", how: "Instalar todo lo marcado: shikigami recommend install. Solo algunos: indica sus nombres.", later: "solo si lo nombras", works: (t) => "Instalando " + t + "…", here: "instalado", failed: { download: "no se pudo descargar", check: "no coincide con la firma o la suma oficial; no se instaló nada", failed: "no se instaló" }, again: (ids) => "Inténtalo de nuevo: shikigami recommend install " + ids, best: "muy recomendado", no: "No se volverá a mencionar Rex. Sigue en: shikigami recommend", offer: "Se instala desde el Resumen de la app o con: shikigami recommend install rex. Si no lo quieres: shikigami recommend no", unknown: (id) => id + " no está en la lista" },
};
type Row = { id: string; title: string; line: string; note?: string; next?: string; best?: boolean; link?: string; mb: number; on: boolean; state: State; fault?: Fault };
/** Returns the exit code. */
export async function cmdRecommend(args: string[], l: Locale = detectLang(), r = new Recommended(), log: (s: string) => void = console.log, err: (s: string) => void = console.error): Promise<number> {
  const w = words[l], rows = () => r.view(l).items as Row[], [op, ...ids] = args;
  if (args.includes("--help") || args.includes("-h")) { log(w.usage); return 0; }
  if (op === "no" && ids.length === 0) { r.no(); log(w.no); return 0; }
  if (op !== undefined && op !== "install" && !(op === "offer" && ids.length === 0) && !(op === "--json" && ids.length === 0)) { err(w.usage); return 2; }
  r.look(l);
  if (op === "--json") { log(JSON.stringify(rows())); return 0; }
  if (op === "offer") { const it = r.offer(l); if (it !== undefined) log(it + "\n" + w.offer); return 0; }
  const all = rows();
  if (op === undefined) {
    if (all.length === 0) { log(w.none); return 0; }
    for (const x of all) log((x.on ? "[x] " : "[ ] ") + x.id + "  ~" + x.mb + " MB" + (x.best ? "  " + w.best : "") + (x.on ? "" : "  (" + w.later + ")") + "\n    " + x.line + (x.note ? "\n    " + x.note + (x.link ? "  " + x.link : "") : ""));
    log(w.how);
    return 0;
  }
  const odd = ids.filter((id) => !EXTRAS.some((x) => x.id === id) || !all.some((x) => x.id === id));
  if (odd.length > 0) { for (const id of odd) err(w.unknown(id)); return 2; }
  const wants = ids.length > 0 ? ids : all.filter((x) => x.on).map((x) => x.id);
  if (wants.length === 0) { log(w.none); return 0; }
  const told = new Map<string, State>();
  r.changed = () => { for (const x of rows()) if (wants.includes(x.id) && told.get(x.id) !== x.state) { told.set(x.id, x.state); if (x.state === "works") log(w.works(x.title)); else if (x.state === "here") log("  " + w.here); else if (x.state === "failed") err("  " + x.title + " " + w.failed[x.fault ?? "failed"]); } };
  r.install(wants);
  await r.done();
  const now = rows().filter((x) => wants.includes(x.id)), bad = now.filter((x) => x.state === "failed");
  for (const x of now) if (x.state === "here" && (x.next ?? x.note)) log(x.title + " · " + (x.next ?? x.note));
  if (bad.length > 0) err(w.again(bad.map((x) => x.id).join(" ")));
  return bad.length > 0 ? 1 : 0;
}
