// Shikigami from Homebrew. Homebrew puts each version into a folder of its own and removes the old one with an upgrade, and a
// program sees itself there even when it was started by the link in bin. What outlives a version has to name the link.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import type { Env } from "./update-state.ts";

const TAP = "leeguooooo/tap";
export const FORMULA = TAP + "/shikigami", CASK = TAP + "/shikigami-app";

export interface Brewed { prefix: string; /** The link that every version keeps. */ bin: string; brew: string; /** All versions. */ keg: string }
const at = (prefix: string): Brewed => ({ prefix, bin: join(prefix, "bin", "shikigami"), brew: join(prefix, "bin", "brew"), keg: join(prefix, "Cellar", "shikigami") });
const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };

/** Where Homebrew has this program; null when it came another way. Also right once that version was removed. */
export function brewed(execPath = process.execPath): Brewed | null {
  const m = /^(.*)\/Cellar\/shikigami\/[^/]+\/bin\/shikigami$/.exec(real(execPath));
  return m ? at(m[1]!) : null;
}
/** The path of this program for whatever outlives a version: login items, hooks, processes that are started later. */
export function program(execPath = process.execPath, home = homedir()): string {
  const b = brewed(execPath);
  if (!b) return execPath;
  // Who came from the installer keeps the old place as a link, and what names it stays right.
  const old = join(home, ".local", "bin", "shikigami");
  try { if (readlinkSync(old) === b.bin) return old; } catch { /* no link */ }
  return b.bin;
}
/** Set while a move between two places is taken back: the place that is left. */
export const MOVED_FROM = "SHIKIGAMI_MOVED_FROM";
/** Do both lead to one program? */
export const sameProgram = (a: string, b: string): boolean => a === b || real(a) === real(b) || (!!process.env[MOVED_FROM] && a === process.env[MOVED_FROM]);

/** Homebrew on this computer. */
export function findBrew(env: Env = process.env): Brewed | null {
  const dirs = [...(env.PATH ?? "").split(":").filter(Boolean), ...(env.SHIKIGAMI_NO_USUAL_PLACES ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin"])];
  const dir = dirs.find((d) => existsSync(join(d, "brew")));
  return dir ? at(dirname(dir)) : null;
}
export const hasFormula = (b: Brewed): boolean => existsSync(b.keg);
export const hasCask = (b: Brewed): boolean => existsSync(join(b.prefix, "Caskroom", "shikigami-app"));

const LONG = 10 * 60_000;
/** Runs Homebrew for our packages only: no question, no password, nothing else updated or cleaned up. */
export function runBrew(b: Brewed, args: string[], env: Env, show = true) {
  return spawnSync(b.brew, args, { encoding: "utf8", timeout: LONG, stdio: ["ignore", show ? "inherit" : "pipe", show ? "inherit" : "pipe"], env: brewEnv(b, env) });
}
/** All processes, by ID: whose child each is, its group, and when it began, as IDs are used again. */
function processes(): Map<number, { parent: number; group: number; began: string }> {
  const out = String(spawnSync("/bin/ps", ["-axo", "pid=,ppid=,pgid=,lstart="], { encoding: "utf8", env: { LC_ALL: "C" }, maxBuffer: 32 * 1024 * 1024 }).stdout ?? "");
  return new Map(out.split("\n").flatMap((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(l); return m ? [[Number(m[1]), { parent: Number(m[2]), group: Number(m[3]), began: m[4]! }] as const] : []; }));
}
/** A process with a group of its own, and all that it started: by its parent, or by its group when the parent has ended. `look` now and then
 * finds in time what left for another group. */
function family(pid: number) {
  const all = new Map<number, string>(), groups = new Set([pid]);
  const look = (): number[] => {
    const now = processes(), first = now.get(pid);
    if (first && all.size === 0) all.set(pid, first.began);
    const child = (p: { parent: number }) => all.has(p.parent) && now.get(p.parent)?.began === all.get(p.parent);
    for (let more = true; more; ) { more = false; for (const [id, p] of now) if (!all.has(id) && (child(p) || groups.has(p.group))) { all.set(id, p.began); if (p.group === id) groups.add(id); more = true; } }
    return [...all].filter(([id, began]) => now.get(id)?.began === began).map(([id]) => id);
  };
  const tell = (ids: number[], signal: NodeJS.Signals) => { for (const id of ids) try { process.kill(id, signal); } catch { /* it has ended */ } };
  return { look, async end(grace: number): Promise<void> {
    tell(look(), "SIGTERM");
    for (const until = Date.now() + grace; Date.now() < until && look().length > 0; ) await Bun.sleep(100);
    tell(look(), "SIGKILL");
  } };
}
type Ended = "ok" | "failed" | "late" | "stopped";
/** Runs Homebrew for so long at most, and leaves nothing of it running unless it went well. Told to stop meanwhile, this process ends
 * Homebrew first and then goes on, to put things right. */
async function runBrewFor(b: Brewed, args: string[], env: Env, ms: number, grace = 5_000): Promise<Ended> {
  const run = spawn(b.brew, args, { detached: true, stdio: ["ignore", "inherit", "inherit"], env: brewEnv(b, env) as NodeJS.ProcessEnv }), its = run.pid === undefined ? null : family(run.pid);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  let end = (_: Ended) => {};
  const ended = new Promise<Ended>((done) => { end = done; }), stop = () => end("stopped"), timer = setTimeout(() => end("late"), ms), watch = setInterval(() => its?.look(), 1000);
  run.once("error", () => end("failed")); run.once("exit", (code) => end(code === 0 ? "ok" : "failed"));
  for (const s of signals) process.on(s, stop);
  try {
    const how = await ended;
    clearInterval(watch);
    if (how !== "ok") await its?.end(grace);
    return how;
  } finally { clearTimeout(timer); clearInterval(watch); for (const s of signals) process.off(s, stop); }
}
/** Downloads first, for which there is time. The rest is a matter of seconds: what takes longer waits for an answer that does not come (#533). */
async function fetched(b: Brewed, what: string[], env: Env): Promise<boolean> { return (await runBrewFor(b, ["fetch", ...what], env, DOWNLOAD)) === "ok"; }
/** All of it stays within the ten minutes that the app gives an update. Homebrew goes on with a download where it was cut off. */
const DOWNLOAD = 5 * 60_000, SOON = 2 * 60_000; // a slow computer may need more than a minute
export async function installWith(b: Brewed, what: string[], env: Env): Promise<boolean> {
  const had = kegs(b), ok = (await fetched(b, what.filter((w) => w !== "--adopt"), env)) && (await runBrewFor(b, ["install", ...what], env, SOON)) === "ok";
  if (!ok) dropParts(b, had);
  return ok;
}
const ask = (b: Brewed, env: Env, ...args: string[]): string => String(runBrew(b, args, env, false).stdout ?? "").trim();
/** All that our formula does to install. */
const INSTALLS = 'def install bin.install "shikigami" bin.install_symlink "shikigami" => "shiki" end';
/** Puts the version that Homebrew has fetched and checked where Homebrew would, with its receipt, so that Homebrew goes on looking after it.
 * `brew upgrade` does this in a sandbox that denies most services of macOS, and macOS reports each denial through sandboxd. While all threads
 * of sandboxd wait for something else, the denied process gets no answer and stands still for good, in any version of Homebrew
 * (Homebrew/brew#24235, #555). That comes and goes within seconds or stays for weeks, so neither a look before nor another try helps. Here
 * nothing of the formula runs, which needs no sandbox, and the command is there all the time. False: all is as it was, also when Homebrew
 * does not know the version afterwards. */
function place(b: Brewed, env: Env, was: string): boolean {
  const name = basename(b.keg), before = dirname(dirname(was)), v = offered(b, env)?.version ?? "", keg = join(b.keg, v), bin = join(keg, "bin", name);
  // An upgrade that somebody started and that hangs would take the new version away when it is ended.
  const lock = join(b.prefix, "var", "homebrew", "locks", name + ".formula.lock");
  const free = !existsSync(lock) || spawnSync(process.platform === "darwin" ? "/usr/bin/lockf" : "flock", process.platform === "darwin" ? ["-k", "-s", "-t", "0", lock, "/usr/bin/true"] : ["-n", lock, "true"], { stdio: "ignore" }).status === 0;
  if (!/^\d+(\.\d+)+$/.test(v) || !free) return false;
  let dir = "", made = false;
  try {
    const formula = join(ask(b, env, "--repository", TAP), "Formula", name + ".rb");
    if (!readFileSync(formula, "utf8").replace(/\s+/g, " ").includes(INSTALLS)) return false;
    if (!existsSync(keg)) {
      const temp = join(b.prefix, "var", "homebrew", "tmp"), now = Math.floor(Date.now() / 1000);
      const receipt = JSON.parse(readFileSync(join(before, "INSTALL_RECEIPT.json"), "utf8"));
      mkdirSync(temp, { recursive: true });
      dir = mkdtempSync(join(temp, name + "-"));
      for (const d of ["bin", ".brew"]) mkdirSync(join(dir, d));
      if (spawnSync("tar", ["-xzf", ask(b, env, "--cache", "--formula", FORMULA), "-C", join(dir, "bin"), name], { stdio: "ignore", timeout: 60_000 }).status !== 0 || !says(join(dir, "bin", name), env, v)) return false;
      symlinkSync(name, join(dir, "bin", "shiki"));
      copyFileSync(formula, join(dir, ".brew", name + ".rb"));
      const head = String(spawnSync("git", ["-C", dirname(formula), "rev-parse", "HEAD"], { encoding: "utf8", env: brewEnv(b, env) }).stdout ?? "").trim();
      writeFileSync(join(dir, "INSTALL_RECEIPT.json"), JSON.stringify({ ...receipt, time: now, source_modified_time: now, source: { ...receipt.source, tap_git_head: head || null, versions: { ...receipt.source?.versions, stable: v } } }, null, 2));
      renameSync(dir, keg);
      made = true;
    }
    if (says(bin, env, v)) {
      relink(b, bin);
      if (says(b.bin, env, v) && knows(b, env, v)) return true;
      relink(b, was);
    }
    if (made) rmSync(keg, { recursive: true, force: true });
    return false;
  } catch { return false; } finally { if (dir) rmSync(dir, { recursive: true, force: true }); }
}
/** Does Homebrew take this version for installed, linked and current? */
const knows = (b: Brewed, env: Env, v: string): boolean => {
  try {
    const f = JSON.parse(ask(b, env, "info", "--json=v2", "--formula", FORMULA)).formulae[0];
    return f.linked_keg === v && f.outdated === false && f.installed.some((i: { version: string }) => i.version === v);
  } catch { return false; } // no answer is no yes
};
const says = (bin: string, env: Env, v?: string): boolean => {
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 30_000, env: { ...env, SHIKIGAMI_NO_UPDATE_CHECK: "1" } });
  return r.status === 0 && (v === undefined || r.stdout.trim() === "shikigami " + v);
};
const kegs = (b: Brewed): string[] => { try { return readdirSync(b.keg); } catch { return []; } };
/** A part of a new version, without the receipt that Homebrew writes at the end, would pass for the newest one, and for an installed one. */
function dropParts(b: Brewed, had: string[]): void {
  for (const v of kegs(b)) if (!had.includes(v) && !existsSync(join(b.keg, v, "INSTALL_RECEIPT.json"))) rmSync(join(b.keg, v), { recursive: true, force: true });
  if (had.length === 0 && existsSync(b.keg) && kegs(b).length === 0) rmSync(b.keg, { recursive: true });
}
/** Upgrades this package. A formula that installs in another way than this version knows is left to Homebrew. That takes the link away before
 * the new version is there: where it ends in between, the link to the version that was in use comes back. */
export async function upgradeFormula(b: Brewed, env: Env, execPath = process.execPath, ms = SOON): Promise<boolean> {
  const was = real(existsSync(b.bin) ? b.bin : execPath), ours = existsSync(was) && brewed(was)?.keg === b.keg;
  const had = kegs(b);
  if (await fetched(b, ["--formula", FORMULA], env)) {
    if ((ours && place(b, env, was)) || (await runBrewFor(b, ["upgrade", "--formula", FORMULA], env, ms)) === "ok") return true;
    dropParts(b, had);
  }
  if (!existsSync(b.bin) && ours) {
    await runBrewFor(b, ["link", "--formula", FORMULA], env, Math.min(ms, 30_000));
    // Homebrew takes the newest version, of which there may be only a part.
    if (!says(b.bin, env)) relink(b, was);
  }
  return false;
}
/** The links as Homebrew makes them, and its note of them: without that the next upgrade would take the link for somebody else's. */
function relink(b: Brewed, bin: string): void {
  const keg = dirname(dirname(bin)), name = basename(b.keg), short = join(b.prefix, "bin", "shiki"), links = [[b.bin, bin], [join(b.prefix, "opt", name), keg], [join(b.prefix, "var", "homebrew", "linked", name), keg]];
  let theirs = false; // somebody else's `shiki` stays
  try { theirs = !lstatSync(short).isSymbolicLink() || !readlinkSync(short).includes("Cellar/" + name + "/"); } catch { /* none */ }
  if (existsSync(join(keg, "bin", "shiki")) && !theirs) links.push([short, join(keg, "bin", "shiki")]);
  for (const [link, to] of links as [string, string][]) try {
    const next = link + ".back";
    mkdirSync(dirname(link), { recursive: true });
    rmSync(next, { force: true });
    symlinkSync(relative(dirname(link), to), next);
    renameSync(next, link);
  } catch { /* the caller looks whether the command is there */ }
}
const brewEnv = (b: Brewed, env: Env) => ({
  ...env, PATH: [join(b.prefix, "bin"), env.PATH, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].filter(Boolean).join(":"),
  HOMEBREW_NO_AUTO_UPDATE: "1", HOMEBREW_NO_ASK: "1", HOMEBREW_NO_INSTALL_CLEANUP: "1", HOMEBREW_NO_AUTOREMOVE: "1", HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK: "1", HOMEBREW_NO_ENV_HINTS: "1", GIT_TERMINAL_PROMPT: "0",
});
/** Fetches our tap alone; `brew update` would do all of them. */
export function refreshTap(b: Brewed, env: Env): boolean {
  const dir = String(runBrew(b, ["--repository", TAP], env, false).stdout ?? "").trim();
  if (!dir || !existsSync(dir)) return false;
  return spawnSync("git", ["-C", dir, "pull", "-q", "--ff-only"], { stdio: ["ignore", "ignore", "inherit"], timeout: 120_000, env: brewEnv(b, env) }).status === 0;
}
/** What the tap has. */
export function offered(b: Brewed, env: Env): { version: string; pinned: boolean } | null {
  try {
    const f = JSON.parse(String(runBrew(b, ["info", "--json=v2", "--formula", FORMULA], env, false).stdout)).formulae[0];
    return typeof f.versions.stable === "string" ? { version: f.versions.stable, pinned: f.pinned === true } : null;
  } catch { return null; }
}
