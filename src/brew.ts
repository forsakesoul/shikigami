// Shikigami from Homebrew. Homebrew puts each version into a folder of its own and removes the old one with an upgrade, and a
// program sees itself there even when it was started by the link in bin. What outlives a version has to name the link.
import { spawnSync } from "node:child_process";
import { existsSync, readlinkSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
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
