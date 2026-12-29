// `shikigami upgrade`, per the use-family convention
// (leeguooooo/plugins docs/upgrade.md): upgrade / upgrade --check / upgrade --json, exit 2 when the check or
// download fails. The upgrade reruns install.sh pinned to the checked tag, into the directory this binary runs
// from; companions (ocs, lark-cli-ext, …) are upgraded by the use manager, not here. Mostly nobody runs it by hand:
// auto-update.ts does.
import { spawnSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { basename, dirname } from "node:path";
import { skillPlaces } from "./skill.ts";
import { detectLang, type Locale } from "./i18n.ts";
import { alone, autoUpdates, chooseAuto, noteFound, type Env } from "./update-state.ts";

interface Words {
  unchecked(why: string): string; current(v: string): string; source: string; serve: string; failed(exit: string): string; other(bin: string, got: string): string; done(v: string): string;
  busy: string; still: string; on: string; off: string; usage: string;
}
const words: Record<Locale, Words> = {
  en: {
    unchecked: (why) => "could not check the latest release (" + why + ")", current: (v) => v + " is up to date", source: "running from source; update it with git pull",
    serve: "a running shikigami serve switches to the new version once no task is running", failed: (exit) => "upgrade failed (installer exit " + exit + "); the installed binary is unchanged",
    other: (bin, got) => "installer finished but " + bin + " reports " + (got || "nothing"), done: (v) => "upgraded to " + v,
    busy: "another update is running; waiting for it", still: "another update is still running; try again later", on: "updates itself from now on", off: "does not update itself any more; run shikigami upgrade when you want a new version", usage: "usage: shikigami upgrade [--check | --json | --auto on|off]",
  },
  zh: {
    unchecked: (why) => "查不到最新版本（" + why + "）", current: (v) => v + " 已是最新", source: "现在是从源码运行，用 git pull 更新",
    serve: "正在运行的 shikigami serve 会在没有任务时换到新版本", failed: (exit) => "升级失败（安装脚本退出码 " + exit + "），原来的程序没动",
    other: (bin, got) => "安装脚本跑完了，但 " + bin + " 报的版本是 " + (got || "空的"), done: (v) => "已升级到 " + v,
    busy: "已经有一个更新在进行，等它完成", still: "另一个更新还没完成，过会儿再试", on: "以后会自动更新", off: "以后不自动更新了，想更新时运行 shikigami upgrade", usage: "用法: shikigami upgrade [--check | --json | --auto on|off]",
  },
  ja: {
    unchecked: (why) => "最新リリースを確認できませんでした（" + why + "）", current: (v) => v + " は最新です", source: "ソースから実行中です。git pull で更新してください",
    serve: "動作中の shikigami serve は、実行中のタスクがなくなった時点で新しい版に切り替わります", failed: (exit) => "アップグレードに失敗しました（インストーラーの終了コード " + exit + "）。元のバイナリはそのままです",
    other: (bin, got) => "インストーラーは完了しましたが、" + bin + " のバージョンは " + (got || "不明") + " です", done: (v) => v + " にアップグレードしました",
    busy: "別の更新が進行中です。完了を待っています", still: "別の更新がまだ終わっていません。後でもう一度お試しください", on: "今後は自動で更新します", off: "今後は自動で更新しません。更新するときは shikigami upgrade を実行してください", usage: "使い方: shikigami upgrade [--check | --json | --auto on|off]",
  },
  es: {
    unchecked: (why) => "no se pudo consultar la última versión (" + why + ")", current: (v) => v + " está al día", source: "se ejecuta desde el código fuente; actualízalo con git pull",
    serve: "un shikigami serve en marcha pasa a la versión nueva cuando no haya tareas en curso", failed: (exit) => "falló la actualización (salida del instalador: " + exit + "); el programa instalado no cambió",
    other: (bin, got) => "el instalador terminó, pero " + bin + " indica " + (got || "nada"), done: (v) => "actualizado a " + v,
    busy: "ya hay otra actualización en marcha; esperando a que termine", still: "la otra actualización aún no ha terminado; inténtalo más tarde", on: "a partir de ahora se actualiza por su cuenta", off: "ya no se actualiza por su cuenta; ejecuta shikigami upgrade cuando quieras una versión nueva", usage: "uso: shikigami upgrade [--check | --json | --auto on|off]",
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
export type Version = [number, number, number];

export function parseVersion(raw: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(raw.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

/** Newest non-prerelease tag; never throws. */
export async function fetchLatest(env: Env = process.env, timeoutMs = 6000): Promise<{ tag: string } | { error: string }> {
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

/** The installed binary to replace; null when running from source under bun (upgrade with git pull). */
export function installedBinary(execPath = process.execPath): string | null {
  let p = execPath;
  try { p = realpathSync(execPath); } catch {}
  return /^bun(\.exe)?$/i.test(basename(p)) ? null : p;
}

export interface UpgradeDeps { env?: Env; execPath?: string; log?: (s: string) => void; err?: (s: string) => void; lang?: Locale; /** How long to wait for another update. */ wait?: number }

/** The version that the program on disk says, "" when it says none. */
function versionOf(bin: string, env: Env): string {
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", windowsHide: true, env: { ...env, SHIKIGAMI_NO_UPDATE_CHECK: "1" } });
  return /^shikigami (\S+)/.exec(String(r.stdout ?? "").trim())?.[1] ?? "";
}

/** `shikigami upgrade --auto on|off`, the same switch as in the app's settings. */
export function cmdAuto(value: string | undefined, deps: UpgradeDeps = {}): number {
  const w = words[deps.lang ?? detectLang()];
  if (value !== "on" && value !== "off") { (deps.err ?? console.error)(w.usage); return 1; }
  chooseAuto(value === "on", deps.env);
  (deps.log ?? console.log)(NAME + " " + w[value]);
  return 0;
}

/** Exit code while another update is running. */
export const OTHER_RUNS = 75;

/** Returns the exit code. */
export async function cmdUpgrade(current: string, flags: { check: boolean; json: boolean }, deps: UpgradeDeps = {}): Promise<number> {
  const env = deps.env ?? process.env, w = words[deps.lang ?? detectLang()];
  const log = deps.log ?? ((s) => process.stdout.write(s + "\n"));
  const err = deps.err ?? ((s) => process.stderr.write(s + "\n"));
  const latest = await fetchLatest(env);
  const latestV = "tag" in latest ? latest.tag.replace(/^v/, "") : null;
  if (latestV) noteFound(env, { checked_at: Math.floor(Date.now() / 1000), latest: latestV });
  const cur = parseVersion(current), lat = latestV ? parseVersion(latestV) : null;
  const behind = !!(cur && lat && compareVersions(cur, lat) < 0);
  if (flags.json) {
    log(JSON.stringify({ name: NAME, current, latest: latestV, update_available: behind, auto: autoUpdates(env), skills: skillPlaces(env).filter((p) => p.state !== "missing").map((p) => ({ channel: p.state === "yours" ? "own" : "installer", path: p.path, update: p.state === "yours" ? "" : "shikigami skill install" })), ...("error" in latest ? { error: latest.error } : {}) }, null, 2));
    return "error" in latest ? 2 : 0;
  }
  if ("error" in latest) { err(NAME + ": " + w.unchecked(latest.error)); return 2; }
  if (flags.check) { log(behind ? `${NAME} ${current} -> ${latestV}` : NAME + " " + w.current(current)); return 0; }
  if (!behind) { log(NAME + " " + w.current(current)); return 0; }
  const bin = installedBinary(deps.execPath);
  if (!bin) { err(NAME + ": " + w.source); return 2; }
  const code = await alone(env, deps.wait ?? 10 * 60_000, () => log(NAME + ": " + w.busy), async () => {
    // Whoever had the lock may have installed it already.
    const there = parseVersion(versionOf(bin, env));
    if (there && compareVersions(there, lat!) >= 0) { log(NAME + " " + w.done(there.join("."))); return 0; }
    log(NAME + ": " + w.serve);
    log(`${NAME} ${current} -> ${latestV}`);
    const local = env[INSTALLER_ENV];
    const windows = process.platform === "win32" && (!local || local.endsWith(".ps1"));
    const run = spawnSync(windows?"powershell.exe":"sh", windows ?
      local ? ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", local] : ["-NoProfile","-NonInteractive","-Command",`irm https://raw.githubusercontent.com/${REPO}/main/install.ps1 | iex`] : local ? [local] : ["-c", 'curl -fsSL "$1" | sh', "sh", INSTALL_URL], {
      stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
      // The installer is the one on main. Whatever else it sets up for a new user, an update in the background must not.
      env: { ...env, SHIKIGAMI_VERSION: latest.tag, SHIKIGAMI_INSTALL_DIR: dirname(bin), SHIKIGAMI_INSTALL_APP: "0" },
    });
    if (run.status !== 0) { err(NAME + ": " + w.failed(String(run.status ?? "spawn-failed"))); return 2; }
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

// ---- serve picks up an upgraded binary ------------------------------------------------------------------------

/** Identity of the installed binary on disk (install.sh replaces it with a new file); null when running from source. */
export function binaryStamp(execPath = process.execPath): string | null {
  const bin = installedBinary(execPath);
  if (!bin) return null;
  try { const st = statSync(bin); return [bin, st.ino, st.size, st.mtimeMs].join(":"); } catch { return null; }
}
