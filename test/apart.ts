// Keeps what is tried out here away from the Shikigami of the person at this computer: the service that runs there follows
// its files, and once put made-up appointments of a script into a real calendar.
//
// `bun test` is kept apart by preload.ts. For any other script that calls code of src: `bun test/apart.ts <script> [arguments]`.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { placeOf } from "../src/ai.ts";
import { dailyPath } from "../src/daily.ts";
import { ocsHome } from "../src/store.ts";
import { shikigamiHome } from "../src/update-state.ts";
import { platformDir } from "../src/wake.ts";

type Env = NodeJS.ProcessEnv;
/** With its links followed, also when the end of it is not there yet. */
const real = (path: string): string => { const p = resolve(path); return existsSync(p) ? realpathSync(p) : dirname(p) === p ? p : join(real(dirname(p)), basename(p)); };
const within = (path: string, dir: string): boolean => { const p = real(path), d = real(dir); return p === d || p.startsWith(d + sep); };
/** Where the account has its home. Bun's userInfo() goes by HOME, which may say anything. */
let account: string | undefined;
export function accountHome(): string {
  if (account !== undefined) return account;
  if (process.platform === "win32") return (account = userInfo().homedir);
  const got = spawnSync("/bin/sh", ["-c", 'eval "echo ~$(id -un)"'], { encoding: "utf8" }).stdout?.trim() ?? "";
  if (!isAbsolute(got)) throw Error("The home directory of this account was not found");
  return (account = got);
}
/** What belongs to the person. */
const theirs = (home = accountHome()): string[] => [".ocs", ".shikigami"].map((d) => join(home, d));

/** The directories that code would use with these settings and that are the person's own. */
export function reaches(env: Env, home?: string): string[] {
  const used = [ocsHome(env), platformDir(env, "dates"), shikigamiHome(env), placeOf(env), dailyPath(env), join(homedir(), ".ocs"), join(homedir(), ".shikigami")];
  return [...new Set(used)].filter((p) => theirs(home).some((d) => within(p, d)));
}
/** Ends the program when it would touch them. */
export function insist(env: Env = process.env): void {
  const bad = reaches(env);
  if (bad.length === 0) return;
  console.error("This would use the real files of " + bad.join(", ") + ". Run it with: bun test/apart.ts <script>");
  process.exit(1);
}
/** Settings with a home of their own in `root`. */
export function apart(root: string, env: Env = process.env): Env {
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  return { ...env, HOME: home, OCS_HOME: join(root, "ocs"), SHIKIGAMI_HOME: join(root, "shikigami"), CLAUDE_CONFIG_DIR: join(root, "claude"), CODEX_HOME: join(root, "codex"), OCS_WECHAT_CLI: join(root, "no-wechat-use") };
}

if (import.meta.main) {
  const root = mkdtempSync(join(tmpdir(), "shikigami-apart-"));
  let code = 1;
  try { code = spawnSync(process.execPath, ["--preload", join(import.meta.dir, "insist.ts"), ...process.argv.slice(2)], { env: apart(root), stdio: "inherit" }).status ?? 1; } finally { rmSync(root, { recursive: true, force: true }); }
  process.exit(code);
}
