// The Mac app beside the command: whether it is here, and bringing it to somebody who has only the command.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { brewed, CASK, hasCask, refreshTap, runBrew } from "./brew.ts";
import { detectLang, type Locale } from "./i18n.ts";

const INSTALLER = "https://github.com/leeguooooo/shikigami/releases/download/app-v0.2.0/install.sh";
const words: Record<Locale, { offer: string; coming: string; here: string; failed: string; usage: string; mac: string; no: string }> = {
  en: { offer: "Shikigami has a Mac app: drafts, decisions and settings in a window. Install it: shikigami app install. This is said only once.", coming: "Installing the Mac app too: drafts, decisions and settings in a window. Without it: shikigami app no", here: "The Mac app is installed and open.", failed: "The Mac app was not installed. On-call works without it. Try again: shikigami app install", usage: "shikigami app | app install | app no", mac: "The app is only for macOS", no: "The app will not be installed or mentioned again" },
  zh: { offer: "式神有 Mac App：看草稿、定事情、改设置都可以在窗口里点。要装就运行 shikigami app install。这句话只说一次。", coming: "接着安装式神的 Mac App，草稿、要定的事和设置都在窗口里点。不想要就运行 shikigami app no", here: "Mac App 装好了，已经打开。", failed: "Mac App 没装上，不影响值班。再试一次：shikigami app install", usage: "shikigami app | app install | app no", mac: "这个 App 只有 macOS 版", no: "以后不装 App，也不再提" },
  ja: { offer: "式神には Mac アプリがあります。下書きの確認、判断、設定をウィンドウで行えます。入れるには shikigami app install を実行してください。この案内は一度だけです。", coming: "続けて Mac アプリを入れます。下書き、判断、設定をウィンドウで扱えます。不要な場合: shikigami app no", here: "Mac アプリを入れて開きました。", failed: "Mac アプリを入れられませんでした。当番はそのまま動きます。もう一度: shikigami app install", usage: "shikigami app | app install | app no", mac: "このアプリは macOS 専用です", no: "今後はアプリを入れず、案内もしません" },
  es: { offer: "Shikigami tiene una app para Mac: borradores, decisiones y ajustes en una ventana. Para instalarla: shikigami app install. Solo se dice una vez.", coming: "Se instala también la app para Mac: borradores, decisiones y ajustes en una ventana. Sin ella: shikigami app no", here: "La app para Mac está instalada y abierta.", failed: "No se instaló la app para Mac. La guardia funciona sin ella. Inténtalo de nuevo: shikigami app install", usage: "shikigami app | app install | app no", mac: "La app es solo para macOS", no: "La app no se instalará ni se volverá a mencionar" },
};
type Env = NodeJS.ProcessEnv;
const mark = (env: Env) => join(env.SHIKIGAMI_HOME ?? join(homedir(), ".shikigami"), "app-offered");
const settle = (env: Env, what = "") => { const f = mark(env); mkdirSync(join(f, ".."), { recursive: true, mode: 0o700 }); writeFileSync(f, (what && what + " ") + new Date().toISOString() + "\n", { mode: 0o600 }); };
type Known = "" | "offered" | "no" | "had" | "tried";
/** What is known of the app here: it was mentioned, refused, there once (who removed it does not get it back), or tried in the last day. */
function known(env: Env, now = Date.now()): Known {
  const f = mark(env);
  if (!existsSync(f)) return "";
  const [word, at] = readFileSync(f, "utf8").trim().split(" ");
  if (word === "no" || word === "had") return word;
  if (word === "tried") return now - Date.parse(at ?? "") < 86_400_000 ? "tried" : "offered";
  // Until 0.84 a no and a mention left the same line. A no came after the mention, and wrote the file a second time.
  const s = statSync(f);
  return s.mtimeMs - s.birthtimeMs > 1000 ? "no" : "offered";
}
export const appPath = (home = homedir()): string | undefined => ["/Applications", join(home, "Applications")].map((d) => join(d, "Shikigami.app")).find((f) => existsSync(f));

const run = (cmd: string, ...args: string[]) => String(spawnSync(cmd, args, { encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] }).stdout ?? "").trim();
const here = {
  mac: process.platform === "darwin",
  /** The installed program, not the source under Bun. */
  installed: !/^bun/i.test(basename(process.execPath)),
  app: () => appPath() !== undefined,
  /** Somebody sits in front of it, and the app runs on this macOS. */
  screen: () => run("launchctl", "managername") === "Aqua" && Number(run("sw_vers", "-productVersion").split(".")[0]) >= 13,
  /** The app is open from another folder, such as Downloads. */
  open: () => run("osascript", "-e", 'application id "com.leeguooooo.shikigami.app" is running') === "true",
  install: (env: Env) => installApp(env),
  say: (s: string) => { process.stderr.write(s + "\n"); },
};
type Here = typeof here;
/** On-call commands of any chat app, from a person or their session. The service and the app itself run others, and updates none. */
const said = (args: readonly string[], ops: readonly string[], env: Env, deps: Here) =>
  deps.mac && args[1] === "oncall" && ops.includes(args[2] ?? "status") && !env.CI && !env.SSH_CONNECTION && !env.SHIKIGAMI_NO_UPDATE_CHECK && env.SHIKIGAMI_INSTALL_APP !== "0";

/** Who only asks how it stands hears of the app once on a computer. Noted before it is said: rather never than twice. */
export function offerApp(args: readonly string[], env: Env = process.env, deps: Here = here): void {
  if (!said(args, ["status"], env, deps)) return;
  try {
    if (known(env) || deps.app()) return;
    settle(env);
    deps.say(words[detectLang()].offer);
  } catch { /* no reason to fail a command */ }
}
/** Who switches on-call on gets the app too, after the command has done its work. Whatever happens here does not fail it. */
export function bringApp(args: readonly string[], env: Env = process.env, deps: Here = here): void {
  if (!said(args, ["install", "cover", "resume", "live"], env, deps) || !deps.installed) return;
  try {
    const before = known(env), w = words[detectLang()];
    if (before === "no" || before === "had") return;
    if (deps.app()) { settle(env, "had"); return; }
    if (before === "tried" || !deps.screen() || deps.open()) return;
    settle(env, "tried"); // also keeps a second session from doing the same
    deps.say(w.coming);
    if (deps.install(env) !== 0) { deps.say(w.failed); return; }
    settle(env, "had");
    deps.say(w.here);
  } catch { /* no reason to fail a command */ }
}

/** Installs the app and opens it, by Homebrew when that looks after the command. One that is there is only opened: it updates itself, while
 * Homebrew writing into it has macOS ask for permission, and waits for the answer (#533). All it says goes to stderr: stdout may be read by a program. */
export function installApp(env: Env, execPath = process.execPath, open = () => { spawnSync("open", ["-b", "com.leeguooooo.shikigami.app"], { stdio: "ignore" }); }, there = appPath() !== undefined): number {
  if (there) { open(); return 0; }
  const b = brewed(execPath);
  if (b) {
    refreshTap(b, env); // without it the tap that is there will do
    const r = runBrew(b, [hasCask(b) ? "reinstall" : "install", "--cask", "--adopt", CASK], env, false);
    if (r.status !== 0) { process.stderr.write(String(r.stderr ?? "")); return r.status ?? 1; }
    open();
    return 0;
  }
  // Its installer checks the signature of what it downloads, and opens the app.
  const { SHIKIGAMI_INSTALL_DIR: _, ...rest } = env;
  return spawnSync("sh", ["-c", 'set -e; f=$(mktemp); trap \'rm -f "$f"\' EXIT; curl -fsSL "$1" -o "$f"; sh "$f"', "sh", INSTALLER], { stdio: ["ignore", 2, 2], timeout: 10 * 60_000, env: rest }).status ?? 1;
}

export function cmdApp(args: readonly string[], env: Env = process.env): number {
  const w = words[detectLang()];
  if (args.length === 0) { console.log(JSON.stringify({ installed: appPath() ?? null, offered: known(env) !== "" })); return 0; }
  if (args.length > 1 || (args[0] !== "install" && args[0] !== "no")) { console.error(w.usage); return 2; }
  if (args[0] === "no") { settle(env, "no"); console.log(w.no); return 0; }
  if (process.platform !== "darwin") { console.error(w.mac); return 2; }
  const code = installApp(env);
  if (code === 0) settle(env, "had");
  return code;
}
