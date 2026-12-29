// The Mac app beside the command: whether it is here, and one offer of it to somebody who has only the command.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { detectLang, type Locale } from "./i18n.ts";

const INSTALLER = "https://github.com/leeguooooo/shikigami/releases/download/app-v0.2.0/install.sh";
const words: Record<Locale, { offer: string; usage: string; mac: string; no: string }> = {
  en: { offer: "Shikigami has a Mac app: drafts, decisions and settings in a window. Install it: shikigami app install. This is said only once.", usage: "shikigami app | app install | app no", mac: "The app is only for macOS", no: "It will not be offered again" },
  zh: { offer: "式神有 Mac App：看草稿、定事情、改设置都可以在窗口里点。要装就运行 shikigami app install。这句话只说一次。", usage: "shikigami app | app install | app no", mac: "这个 App 只有 macOS 版", no: "以后不再提" },
  ja: { offer: "式神には Mac アプリがあります。下書きの確認、判断、設定をウィンドウで行えます。入れるには shikigami app install を実行してください。この案内は一度だけです。", usage: "shikigami app | app install | app no", mac: "このアプリは macOS 専用です", no: "今後は案内しません" },
  es: { offer: "Shikigami tiene una app para Mac: borradores, decisiones y ajustes en una ventana. Para instalarla: shikigami app install. Solo se dice una vez.", usage: "shikigami app | app install | app no", mac: "La app es solo para macOS", no: "No se volverá a ofrecer" },
};
type Env = NodeJS.ProcessEnv;
const mark = (env: Env) => join(env.SHIKIGAMI_HOME ?? join(homedir(), ".shikigami"), "app-offered");
const settle = (env: Env) => { const f = mark(env); mkdirSync(join(f, ".."), { recursive: true, mode: 0o700 }); writeFileSync(f, new Date().toISOString() + "\n", { mode: 0o600 }); };
export const appPath = (home = homedir()): string | undefined => ["/Applications", join(home, "Applications")].map((d) => join(d, "Shikigami.app")).find((f) => existsSync(f));

/** Commands a person or their session runs to see to on-call. The service and the app itself run others. */
const SAID_WITH = new Set(["status", "install", "cover", "resume", "live"]);
/** Offers the app, once on a computer whoever hears it. Noted before it is said: rather never than twice. */
export function offerApp(args: readonly string[], env: Env = process.env, deps = { mac: process.platform === "darwin", app: () => appPath() !== undefined, say: (s: string) => { process.stderr.write(s + "\n"); } }): void {
  if (!deps.mac || args[1] !== "oncall" || !SAID_WITH.has(args[2] ?? "status") || env.CI || env.SSH_CONNECTION || env.SHIKIGAMI_NO_UPDATE_CHECK) return;
  try {
    if (existsSync(mark(env)) || deps.app()) return;
    settle(env);
    deps.say(words[detectLang()].offer);
  } catch { /* no reason to fail a command */ }
}

export function cmdApp(args: readonly string[], env: Env = process.env): number {
  const w = words[detectLang()];
  if (args.length === 0) { console.log(JSON.stringify({ installed: appPath() ?? null, offered: existsSync(mark(env)) })); return 0; }
  if (args.length > 1 || (args[0] !== "install" && args[0] !== "no")) { console.error(w.usage); return 2; }
  if (args[0] === "no") { settle(env); console.log(w.no); return 0; }
  if (process.platform !== "darwin") { console.error(w.mac); return 2; }
  // Its installer checks the signature of what it downloads, and opens the app.
  const { SHIKIGAMI_INSTALL_DIR: _, ...rest } = env;
  return spawnSync("sh", ["-c", 'set -e; f=$(mktemp); trap \'rm -f "$f"\' EXIT; curl -fsSL "$1" -o "$f"; sh "$f"', "sh", INSTALLER], { stdio: ["ignore", "inherit", "inherit"], env: rest }).status ?? 1;
}
