// `shikigami upgrade`, per the use-family convention
// (leeguooooo/plugins docs/upgrade.md): upgrade / upgrade --check / upgrade --json, exit 2 when the check or
// download fails. The upgrade reruns install.sh pinned to the checked tag, into the directory this binary runs
// from; companions (ocs, lark-use, …) are upgraded by the use manager, not here. Mostly nobody runs it by hand:
// auto-update.ts does.
import { Database } from "bun:sqlite";
import { spawnSync } from "node:child_process";
import { existsSync, linkSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { skillPlaces } from "./skill.ts";
import { detectLang, type Locale } from "./i18n.ts";
import { brewed, CASK, findBrew, FORMULA, hasCask, hasFormula, installWith, MOVED_FROM, offered, refreshTap, runBrew, upgradeFormula, type Brewed } from "./brew.ts";
import { appPath } from "./mac-app.ts";
import { makeCopy } from "./backup.ts";
import { alone, autoUpdates, chooseAuto, noteFound, shikigamiHome, steadyUpdates, type Env, type How } from "./update-state.ts";
import { published } from "./published.ts";
import { ask, brings } from "./whats-new.ts";

interface Words {
  unchecked(why: string): string; current(v: string): string; source: string; serve: string; failed(exit: string): string; other(bin: string, got: string): string; done(v: string): string;
  later(v: string): string; pinned: string; tap: string; brewFailed(v: string): string; unlinked(v: string): string; noBrew: string; already: string; moved(v: string): string; older(have: string, tap: string): string; kept(why: string): string; app: string;
  busy: string; still: string; on: string; off: string; first: string; steady: string; help: string; gone(v: string): string; usage: string; days(n: number): string; all: string;
}
const words: Record<Locale, Words> = {
  en: {
    later: (v) => v + " is not in Homebrew yet; it is tried again later", pinned: "Homebrew holds this version (brew pin); it is not updated", tap: "could not fetch leeguooooo/tap for Homebrew", brewFailed: (v) => "Homebrew could not install " + v + "; the installed version still works", unlinked: (v) => "Homebrew could not install " + v + ", and the shikigami command is missing now. Run: brew link shikigami",
    noBrew: "Homebrew is not on this computer; nothing was changed", already: "already comes from Homebrew", moved: (v) => "Homebrew looks after Shikigami now (" + v + "). Settings and covered chats are as they were", older: (have, tap) => "Homebrew has " + tap + ", older than " + have + "; nothing was changed, try again later", kept: (why) => "not moved to Homebrew (" + why + "); the program you had goes on", app: "the app stays as it is; Homebrew does not know it yet",
    unchecked: (why) => "could not check the latest release (" + why + ")", current: (v) => v + " is up to date", source: "running from source; update it with git pull",
    serve: "a running shikigami serve switches to the new version once no task is running", failed: (exit) => "upgrade failed (installer exit " + exit + "); the installed binary is unchanged",
    other: (bin, got) => "installer finished but " + bin + " reports " + (got || "nothing"), done: (v) => "upgraded to " + v,
    busy: "another update is running; waiting for it", still: "another update is still running; try again later", on: "updates itself from now on", first: "updates itself from now on, as one of the first", steady: "updates itself from now on, with versions that have been out for three days. A repair of something serious comes at once", help: "Computers install a new version by themselves one after the other, within three hours. --auto first: this one does not wait. --auto steady: only versions that have been out for three days and were not taken back, and at once what repairs something serious. --auto on: back to normal.", gone: (v) => v + " was taken back; nothing was changed", off: "does not update itself any more; run shikigami upgrade when you want a new version", days: (n) => "(" + n + (n === 1 ? " day" : " days") + " behind)", all: "all changes", usage: "usage: shikigami upgrade [--check | --json | --auto on|off|steady|first | --brew]",
  },
  zh: {
    later: (v) => "Homebrew 那边还没有 " + v + "，过会儿再试", pinned: "Homebrew 里固定了这个版本（brew pin），不更新", tap: "没能更新 Homebrew 里的 leeguooooo/tap", brewFailed: (v) => "Homebrew 没装上 " + v + "，现在的版本照常能用", unlinked: (v) => "Homebrew 没装上 " + v + "，shikigami 命令也不见了。请运行：brew link shikigami",
    noBrew: "这台电脑没有 Homebrew，什么都没动", already: "本来就是 Homebrew 装的", moved: (v) => "以后由 Homebrew 更新式神（" + v + "）。设置和接管范围都没变", older: (have, tap) => "Homebrew 里是 " + tap + "，比现在的 " + have + " 旧，什么都没动，过会儿再试", kept: (why) => "没换到 Homebrew（" + why + "），原来的程序照常运行", app: "App 保持原样，Homebrew 还没接管它",
    unchecked: (why) => "查不到最新版本（" + why + "）", current: (v) => v + " 已是最新", source: "现在是从源码运行，用 git pull 更新",
    serve: "正在运行的 shikigami serve 会在没有任务时换到新版本", failed: (exit) => "升级失败（安装脚本退出码 " + exit + "），原来的程序没动",
    other: (bin, got) => "安装脚本跑完了，但 " + bin + " 报的版本是 " + (got || "空的"), done: (v) => "已升级到 " + v,
    busy: "已经有一个更新在进行，等它完成", still: "另一个更新还没完成，过会儿再试", on: "以后会自动更新", first: "以后会自动更新，新版一出就装", steady: "以后会自动更新，只装发布满 3 天的版本。严重问题的修复不等，马上装", help: "新版发布后，各台电脑在三小时内错开自动安装。--auto first：这台不等，先装。--auto steady：发布满 3 天没撤回的才装，严重问题的修复马上装。--auto on：改回平常的方式。", gone: (v) => v + " 已经撤回，什么都没动", off: "以后不自动更新了，想更新时运行 shikigami upgrade", days: (n) => "（落后 " + n + " 天）", all: "全部改动", usage: "用法: shikigami upgrade [--check | --json | --auto on|off|steady|first | --brew]",
  },
  ja: {
    later: (v) => v + " はまだ Homebrew にありません。後でもう一度試します", pinned: "Homebrew でこの版が固定されています（brew pin）。更新しません", tap: "Homebrew の leeguooooo/tap を取得できませんでした", brewFailed: (v) => "Homebrew で " + v + " を入れられませんでした。今の版はそのまま使えます", unlinked: (v) => "Homebrew で " + v + " を入れられず、shikigami コマンドもなくなりました。実行してください: brew link shikigami",
    noBrew: "このパソコンに Homebrew がありません。何も変更していません", already: "すでに Homebrew から入れたものです", moved: (v) => "今後は Homebrew が式神を更新します（" + v + "）。設定と対応範囲はそのままです", older: (have, tap) => "Homebrew の版は " + tap + " で、今の " + have + " より古いため、何も変更していません。後でお試しください", kept: (why) => "Homebrew に移せませんでした（" + why + "）。元のプログラムがそのまま動きます", app: "アプリはそのままです。Homebrew の管理には入っていません",
    unchecked: (why) => "最新リリースを確認できませんでした（" + why + "）", current: (v) => v + " は最新です", source: "ソースから実行中です。git pull で更新してください",
    serve: "動作中の shikigami serve は、実行中のタスクがなくなった時点で新しい版に切り替わります", failed: (exit) => "アップグレードに失敗しました（インストーラーの終了コード " + exit + "）。元のバイナリはそのままです",
    other: (bin, got) => "インストーラーは完了しましたが、" + bin + " のバージョンは " + (got || "不明") + " です", done: (v) => v + " にアップグレードしました",
    busy: "別の更新が進行中です。完了を待っています", still: "別の更新がまだ終わっていません。後でもう一度お試しください", on: "今後は自動で更新します", first: "今後は自動で更新し、新しい版が出たらすぐに入れます", steady: "今後は自動で更新し、公開から 3 日たった版だけを入れます。重大な問題の修正はすぐに入れます", help: "新しい版は、パソコンごとに時間をずらして 3 時間以内に自動で入ります。--auto first: このパソコンは待たずに入れます。--auto steady: 公開から 3 日たち、取り下げられていない版だけを入れます。重大な問題の修正はすぐに入れます。--auto on: 通常に戻します。", gone: (v) => v + " は取り下げられました。何も変更していません", off: "今後は自動で更新しません。更新するときは shikigami upgrade を実行してください", days: (n) => "（" + n + " 日遅れ）", all: "すべての変更", usage: "使い方: shikigami upgrade [--check | --json | --auto on|off|steady|first | --brew]",
  },
  es: {
    later: (v) => "la " + v + " aún no está en Homebrew; se intentará más tarde", pinned: "Homebrew mantiene fija esta versión (brew pin); no se actualiza", tap: "no se pudo actualizar leeguooooo/tap de Homebrew", brewFailed: (v) => "Homebrew no pudo instalar la " + v + "; la versión instalada sigue funcionando", unlinked: (v) => "Homebrew no pudo instalar la " + v + " y ahora falta el comando shikigami. Ejecuta: brew link shikigami",
    noBrew: "no hay Homebrew en este ordenador; no se cambió nada", already: "ya viene de Homebrew", moved: (v) => "ahora Homebrew se encarga de Shikigami (" + v + "). Los ajustes y los chats cubiertos siguen igual", older: (have, tap) => "Homebrew tiene la " + tap + ", anterior a la " + have + "; no se cambió nada, inténtalo más tarde", kept: (why) => "no se pasó a Homebrew (" + why + "); el programa que tenías sigue en marcha", app: "la app queda como está; Homebrew aún no la gestiona",
    unchecked: (why) => "no se pudo consultar la última versión (" + why + ")", current: (v) => v + " está al día", source: "se ejecuta desde el código fuente; actualízalo con git pull",
    serve: "un shikigami serve en marcha pasa a la versión nueva cuando no haya tareas en curso", failed: (exit) => "falló la actualización (salida del instalador: " + exit + "); el programa instalado no cambió",
    other: (bin, got) => "el instalador terminó, pero " + bin + " indica " + (got || "nada"), done: (v) => "actualizado a " + v,
    busy: "ya hay otra actualización en marcha; esperando a que termine", still: "la otra actualización aún no ha terminado; inténtalo más tarde", on: "a partir de ahora se actualiza por su cuenta", first: "a partir de ahora se actualiza por su cuenta, entre los primeros", steady: "a partir de ahora se actualiza por su cuenta, con versiones publicadas hace tres días. Lo que arregla algo grave llega enseguida", help: "Los ordenadores instalan solos una versión nueva, uno tras otro, en un plazo de tres horas. --auto first: este no espera. --auto steady: solo versiones publicadas hace tres días y no retiradas, y enseguida lo que arregla algo grave. --auto on: vuelve a lo normal.", gone: (v) => "la " + v + " se retiró; no se cambió nada", off: "ya no se actualiza por su cuenta; ejecuta shikigami upgrade cuando quieras una versión nueva", days: (n) => "(" + n + (n === 1 ? " día" : " días") + " de retraso)", all: "todos los cambios", usage: "uso: shikigami upgrade [--check | --json | --auto on|off|steady|first | --brew]",
  },
};

export const NAME = "shikigami";
export const REPO = "leeguooooo/shikigami";
export const INSTALL_URL = `https://raw.githubusercontent.com/${REPO}/main/install.sh`;
const LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
/** The public page redirects to /releases/tag/<tag>. It is asked first: it counts against no hourly limit, and no cache
 * keeps the old answer for a minute after a release, as the API's does. */
const LATEST_PAGE_URL = `https://github.com/${REPO}/releases/latest`;
export const LATEST_PAGE_URL_ENV = "SHIKIGAMI_UPGRADE_LATEST_PAGE_URL";
/** Tests: a local release endpoint and a local installer script instead of GitHub. */
export const LATEST_URL_ENV = "SHIKIGAMI_UPGRADE_LATEST_URL";
export const INSTALLER_ENV = "SHIKIGAMI_UPGRADE_INSTALLER";
export const UPDATE_CHECK_COMMAND = "_update-check";
const CHANGES = "https://shikigami.leeguoo.com/changelog/";
export type Version = [number, number, number];

export function parseVersion(raw: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(raw.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

/** Newest non-prerelease tag; never throws. Where GitHub gives no answer, the website may. */
export async function fetchLatest(env: Env = process.env, timeoutMs = 6000): Promise<{ tag: string } | { error: string }> {
  const got = await fromGitHub(env, timeoutMs);
  if ("tag" in got) return got;
  const latest = (await ask(env))?.latest;
  return latest ? { tag: "v" + latest } : got;
}
async function fromGitHub(env: Env, timeoutMs: number): Promise<{ tag: string } | { error: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const page = env[LATEST_PAGE_URL_ENV] || (env[LATEST_URL_ENV] ? "" : LATEST_PAGE_URL);
    if (page) {
      const res = await fetch(page, { signal: ctl.signal, method: "HEAD", redirect: "manual" }).catch(() => null);
      const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/tag\/([^/?#]+)$/.exec(res?.headers.get("location") ?? "");
      if (m && m[1] === REPO && parseVersion(m[2])) return { tag: m[2] };
    }
    const token = env.GITHUB_TOKEN || env.GH_TOKEN;
    const res = await fetch(env[LATEST_URL_ENV] || LATEST_URL, {
      signal: ctl.signal,
      headers: { "user-agent": NAME + "-upgrade", accept: "application/vnd.github+json", ...(token ? { authorization: "Bearer " + token } : {}) },
    });
    if (!res.ok) return { error: "HTTP " + res.status };
    const tag = ((await res.json()) as { tag_name?: unknown })?.tag_name;
    if (typeof tag !== "string" || !parseVersion(tag)) return { error: "unexpected release payload" };
    return { tag };
  } catch (e) {
    return { error: (e as Error).name === "AbortError" ? "timed out after " + timeoutMs + "ms" : String((e as Error).message ?? e) };
  } finally { clearTimeout(timer); }
}

/** The installed binary to replace; null when running from source under bun (upgrade with git pull). For Homebrew it is the link that stays. */
export function installedBinary(execPath = process.execPath): string | null {
  const b = brewed(execPath);
  if (b) return b.bin;
  let p = execPath;
  try { p = realpathSync(execPath); } catch {}
  return /^bun(\.exe)?$/i.test(basename(p)) ? null : p;
}

export interface UpgradeDeps { env?: Env; /** This version instead of the newest one. */ to?: string; execPath?: string; log?: (s: string) => void; err?: (s: string) => void; lang?: Locale; /** How long to wait for another update. */ wait?: number; /** How long Homebrew may take for an upgrade. */ patience?: number }

/** The version that the program on disk says, "" when it says none. */
export function versionOf(bin: string, env: Env): string {
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", windowsHide: true, env: { ...env, SHIKIGAMI_NO_UPDATE_CHECK: "1" } });
  return /^shikigami (\S+)/.exec(String(r.stdout ?? "").trim())?.[1] ?? "";
}

/** `shikigami upgrade --help`. */
export const upgradeHelp = (lang: Locale = detectLang()): string => words[lang].usage + "\n" + words[lang].help;

/** `shikigami upgrade --auto on|off|steady|first`, the same switch as in the app's settings. */
export function cmdAuto(value: string | undefined, deps: UpgradeDeps = {}): number {
  const w = words[deps.lang ?? detectLang()];
  if (value !== "on" && value !== "off" && value !== "first" && value !== "steady") { (deps.err ?? console.error)(w.usage); return 1; }
  chooseAuto(value satisfies How, deps.env);
  (deps.log ?? console.log)(NAME + " " + w[value]);
  return 0;
}

/** What Shikigami keeps is copied before a new version gets at it. Without room for that the update goes on. */
const copyFirst = (env: Env, err: (s: string) => void): void => { try { makeCopy("update", env as NodeJS.ProcessEnv); } catch (e) { err(NAME + ": backup: " + String(e).slice(0, 200)); } };
/** Exit code while another update is running. */
export const OTHER_RUNS = 75;

/** Returns the exit code. */
export async function cmdUpgrade(current: string, flags: { check: boolean; json: boolean }, deps: UpgradeDeps = {}): Promise<number> {
  const env = deps.env ?? process.env, w = words[deps.lang ?? detectLang()];
  const log = deps.log ?? ((s) => process.stdout.write(s + "\n"));
  const err = deps.err ?? ((s) => process.stderr.write(s + "\n"));
  const latest = deps.to ? { tag: "v" + deps.to } : await fetchLatest(env);
  const latestV = "tag" in latest ? latest.tag.replace(/^v/, "") : null;
  if (latestV && !deps.to) noteFound(env, { checked_at: Math.floor(Date.now() / 1000), latest: latestV });
  const cur = parseVersion(current), lat = latestV ? parseVersion(latestV) : null;
  const behind = !!(cur && lat && compareVersions(cur, lat) < 0);
  const lang = deps.lang ?? detectLang(), said = behind && (flags.json || flags.check) ? brings((await ask(env)) ?? { versions: {} }, current, latestV!) : undefined;
  if (flags.json) {
    log(JSON.stringify({ name: NAME, current, latest: latestV, update_available: behind, ...(said ? { days_behind: said.days, brings: said.titles.map((x) => x[lang]), versions: said.all.map((x) => ({ version: x.version, day: x.day, title: x.title[lang] })), news: said.news.map((x) => ({ version: x.version, text: x.line[lang] })) } : {}), auto: autoUpdates(env), steady: steadyUpdates(env), skills: skillPlaces(env).filter((p) => p.state !== "missing").map((p) => ({ channel: p.state === "yours" ? "own" : "installer", path: p.path, update: p.state === "yours" ? "" : "shikigami skill install" })), ...("error" in latest ? { error: latest.error } : {}) }, null, 2));
    return "error" in latest ? 2 : 0;
  }
  if ("error" in latest) { err(NAME + ": " + w.unchecked(latest.error)); return 2; }
  if (flags.check) {
    log(behind ? `${NAME} ${current} -> ${latestV}` + (said!.days > 0 ? " " + w.days(said!.days) : "") : NAME + " " + w.current(current));
    for (const x of said?.all ?? []) log("- " + x.version + "  " + x.title[lang]);
    if (behind) log(w.all + ": " + CHANGES);
    return 0;
  }
  if (!behind) {
    log(NAME + " " + w.current(current));
    // Upgraded with Homebrew itself: on-call moves on by itself after a minute (brew-watch.ts). Whoever asks need not wait for that.
    const b = brewed(deps.execPath);
    if (b && startedBefore(b, env)) await alone(env, 0, () => {}, async () => takeOver(b.bin, env));
    return 0;
  }
  const bin = installedBinary(deps.execPath);
  if (!bin) { err(NAME + ": " + w.source); return 2; }
  const code = await alone(env, deps.wait ?? 10 * 60_000, () => log(NAME + ": " + w.busy), async () => {
    // Whoever had the lock may have installed it already.
    const there = parseVersion(versionOf(bin, env));
    if (there && compareVersions(there, lat!) >= 0) { log(NAME + " " + w.done(there.join("."))); return 0; }
    // A release can be taken back while it is fetched. That is no failure: the next look finds the one before it.
    const failed = async (say: () => void): Promise<number> => {
      const list = deps.to ? await published(env) : null, again = list ? null : await fetchLatest(env), v = again && "tag" in again ? parseVersion(again.tag) : null;
      if (Array.isArray(list) ? !list.some((x) => x.version === deps.to) : v && compareVersions(v, lat!) < 0) { err(NAME + ": " + w.gone(latestV!)); return OTHER_RUNS; }
      say();
      return 2;
    };
    const b = brewed(deps.execPath);
    if (b) return withBrew(b, there ? there.join(".") : current, latestV!, { env, w, log, err }, failed, deps);
    log(NAME + ": " + w.serve);
    log(`${NAME} ${current} -> ${latestV}`);
    copyFirst(env, err);
    const local = env[INSTALLER_ENV];
    const windows = process.platform === "win32" && (!local || local.endsWith(".ps1"));
    const run = spawnSync(windows?"powershell.exe":"sh", windows ?
      local ? ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", local] : ["-NoProfile","-NonInteractive","-Command",`irm https://raw.githubusercontent.com/${REPO}/main/install.ps1 | iex`] : local ? [local] : ["-c", 'curl -fsSL "$1" | sh', "sh", INSTALL_URL], {
      stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
      // The installer is the one on main. Whatever else it sets up for a new user, an update in the background must not.
      env: { ...env, SHIKIGAMI_VERSION: latest.tag, SHIKIGAMI_INSTALL_DIR: dirname(bin), SHIKIGAMI_INSTALL_APP: "0" },
    });
    if (run.status !== 0) return failed(() => err(NAME + ": " + w.failed(String(run.status ?? "spawn-failed"))));
    // Read the version back from what was installed: a zero exit that left the old binary is a failure.
    const got = versionOf(bin, env);
    if (got !== latestV) { err(NAME + ": " + w.other(bin, got)); return 2; }
    log(NAME + " " + w.done(latestV!));
    return 0;
  });
  if (code === null) { err(NAME + ": " + w.still); return OTHER_RUNS; }
  if (code === 0) noteFound(env, { fails: 0, error: "", waits: 0 });
  return code;
}

// ---- Homebrew -------------------------------------------------------------------------------------------------

interface Say { env: Env; w: Words; log: (s: string) => void; err: (s: string) => void }
const quiet = (env: Env) => ({ ...env, SHIKIGAMI_NO_UPDATE_CHECK: "1" });
/** The new version sees to the services and the skill, as after install.sh. */
const takeOver = (bin: string, env: Env): boolean => spawnSync(bin, ["lark", "_refresh"], { stdio: ["ignore", "inherit", "inherit"], timeout: 10 * 60_000, windowsHide: true, env: quiet(env) }).status === 0;

/** Does on-call run since before Homebrew put this version in place? */
function startedBefore(b: Brewed, env: Env): boolean {
  try {
    const db = new Database(join(shikigamiHome(env), "oncall", "desk.sqlite"), { readonly: true });
    try { const r = db.query("select v from local where k='started'").get() as { v: string } | null; return r !== null && Number(r.v) < lstatSync(b.bin).mtimeMs; } finally { db.close(); }
  } catch { return false; } // no on-call here
}

/** An upgrade by Homebrew, of this one package. OTHER_RUNS while the tap does not have the version yet. */
async function withBrew(b: Brewed, have: string, latest: string, { env, w, log, err }: Say, failed: (say: () => void) => Promise<number>, deps: UpgradeDeps): Promise<number> {
  if (!refreshTap(b, env)) { err(NAME + ": " + w.tap); return 2; }
  const there = offered(b, env), v = there && parseVersion(there.version);
  if (!there || !v) { err(NAME + ": " + w.tap); return 2; }
  noteFound(env, { pinned: there.pinned ? latest : "" });
  if (there.pinned) { log(NAME + ": " + w.pinned); return 0; }
  // The tap follows within minutes. Until then it still names a release that was taken back, whose files are gone.
  if (compareVersions(v, parseVersion(latest)!) > 0) { log(NAME + ": " + w.gone(there.version)); return OTHER_RUNS; }
  if (compareVersions(parseVersion(have) ?? [0, 0, 0], v) >= 0) { log(NAME + ": " + w.later(latest)); return OTHER_RUNS; }
  log(NAME + ": " + w.serve);
  log(`${NAME} ${have} -> ${there.version}`);
  copyFirst(env, err);
  const ok = await upgradeFormula(b, env, deps.execPath, deps.patience), now = versionOf(b.bin, env);
  if (!ok || now !== there.version) return failed(() => err(NAME + ": " + (now === "" ? w.unlinked : w.brewFailed)(there.version)));
  takeOver(b.bin, env); // it says itself what did not start
  runBrew(b, ["cleanup", FORMULA], env, false); // the old version goes only now that nothing starts from it
  log(NAME + " " + w.done(there.version));
  return 0;
}

/** `shikigami upgrade --brew`: from the installer's place to Homebrew. Until the new program has taken over, the old one can come back at any step. */
export async function cmdToBrew(current: string, deps: UpgradeDeps & { app?: () => boolean } = {}): Promise<number> {
  const env = deps.env ?? process.env, w = words[deps.lang ?? detectLang()];
  const log = deps.log ?? ((s) => process.stdout.write(s + "\n")), err = deps.err ?? ((s) => process.stderr.write(s + "\n"));
  if (brewed(deps.execPath)) { log(NAME + " " + w.already); return 0; }
  const bin = installedBinary(deps.execPath), b = findBrew(env);
  if (!bin) { err(NAME + ": " + w.source); return 2; }
  if (!b || process.platform === "win32") { err(NAME + ": " + w.noBrew); return 2; }
  const code = await alone(env, deps.wait ?? 10 * 60_000, () => log(NAME + ": " + w.busy), async () => {
    const fail = (why: string) => { err(NAME + ": " + w.kept(why)); return 2; };
    if (hasFormula(b)) { if (!refreshTap(b, env)) return fail(w.tap); await upgradeFormula(b, env, deps.execPath, deps.patience); }
    else {
      refreshTap(b, env); // one that was added long ago may not have Shikigami yet; without any, the installation adds it
      if (!(await installWith(b, ["--formula", FORMULA], env))) return fail("brew install");
    }
    const got = versionOf(b.bin, env), v = parseVersion(got), have = parseVersion(versionOf(bin, env)) ?? parseVersion(current);
    if (!v) return fail("shikigami --version");
    if (have && compareVersions(v, have) < 0) { err(NAME + ": " + w.older(have.join("."), got)); return 2; }
    // The place always holds a program that runs: the link comes in one step, and the old program stays beside it until the end.
    const old = bin + ".before-brew", link = bin + ".to-brew";
    try {
      rmSync(old, { force: true }); rmSync(link, { force: true });
      linkSync(bin, old);
      symlinkSync(b.bin, link);
      renameSync(link, bin);
    } catch (e) { for (const f of [link, old]) try { rmSync(f, { force: true }); } catch { /* it does no harm */ } return fail(e instanceof Error ? e.message : String(e)); }
    if (!takeOver(b.bin, env)) {
      renameSync(old, bin);
      takeOver(bin, { ...env, [MOVED_FROM]: b.bin });
      return fail("shikigami lark _refresh");
    }
    try { rmSync(old, { force: true }); } catch { /* it does no harm */ }
    log(NAME + ": " + w.moved(got));
    if ((deps.app ?? (() => appPath() !== undefined))() && !hasCask(b) && !(await installWith(b, ["--cask", "--adopt", CASK], env))) log(NAME + ": " + w.app);
    return 0;
  });
  if (code === null) { err(NAME + ": " + w.still); return OTHER_RUNS; }
  return code;
}

const two: Record<Locale, (bin: string) => string> = {
  en: (b) => "Shikigami is on this computer twice: this one, and " + b + " from Homebrew. To keep only that one, with settings and covered chats as they are: shikigami upgrade --brew. This is said only once.",
  zh: (b) => "这台电脑上有两份式神：现在这份，和 Homebrew 装的 " + b + "。只留 Homebrew 那份就运行 shikigami upgrade --brew，设置和接管范围不变。这句话只说一次。",
  ja: (b) => "このパソコンには式神が 2 つあります。今のものと、Homebrew の " + b + " です。Homebrew の方だけにするには shikigami upgrade --brew を実行してください。設定と対応範囲はそのままです。この案内は一度だけです。",
  es: (b) => "Shikigami está dos veces en este ordenador: este y " + b + ", de Homebrew. Para quedarte solo con ese, sin cambiar ajustes ni chats cubiertos: shikigami upgrade --brew. Solo se dice una vez.",
};
/** Says once that there are two of them. Both keep themselves current, and the login item decides which one runs. */
export function tellTwo(cmd: string | undefined, env: Env = process.env, execPath = process.execPath, say = (s: string) => { process.stderr.write(s + "\n"); }): void {
  if (env.CI || env.SHIKIGAMI_NO_UPDATE_CHECK || cmd === undefined || cmd.startsWith("_") || ["serve", "once", "version", "help", "--version", "--help"].includes(cmd)) return;
  try {
    if (!installedBinary(execPath) || brewed(execPath)) return;
    const b = findBrew(env), mark = join(shikigamiHome(env), "brew-offered");
    if (!b || !hasFormula(b) || existsSync(mark)) return;
    mkdirSync(shikigamiHome(env), { recursive: true, mode: 0o700 });
    writeFileSync(mark, new Date().toISOString() + "\n", { mode: 0o600 });
    say(two[detectLang()](b.bin));
  } catch { /* no reason to fail a command */ }
}

// ---- serve picks up an upgraded binary ------------------------------------------------------------------------

/** Identity of the installed binary on disk (install.sh replaces it with a new file); null when running from source. */
export function binaryStamp(execPath = process.execPath): string | null {
  const bin = installedBinary(execPath);
  if (!bin) return null;
  try { const st = statSync(bin); return [bin, st.ino, st.size, st.mtimeMs].join(":"); } catch { return null; }
}
