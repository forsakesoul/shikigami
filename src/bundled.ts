// The Mac app brings this program along (app/cli.sh) and runs it from there with `_place`: it puts itself where install.sh
// would, or in place of an older one. Nothing is loaded from the network. What is there is never made older, what Homebrew
// looks after stays Homebrew's, and on-call goes on running from the usual place, not from inside the app.
import { existsSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { working } from "./auto-update.ts";
import { brewed } from "./brew.ts";
import { compareVersions, installedBinary, OTHER_RUNS, parseVersion, versionOf } from "./upgrade.ts";
import { alone, type Env } from "./update-state.ts";

export const PLACE_COMMAND = "_place";
/** Exit codes that the app knows (app/desk/link/bundled.go), besides OTHER_RUNS. */
export const OF_BREW = 76, NOT_OLDER = 77;

export interface PlaceDeps { env?: Env; execPath?: string; err?: (s: string) => void; working?: () => boolean; /** How long to wait for another installation, and for a quiet moment. */ wait?: number; pause?: number }

/** `_place [--quietly] [the shikigami that is there]`. Quietly: not while on-call writes or sends, or a task runs. */
export async function cmdPlace(version: string, args: readonly string[], deps: PlaceDeps = {}): Promise<number> {
  const env = deps.env ?? process.env, self = deps.execPath ?? process.execPath, err = deps.err ?? console.error;
  const usual = join(env.HOME || homedir(), ".local", "bin", "shikigami"), asked = args.find((a) => !a.startsWith("--")) ?? usual;
  const own = parseVersion(version);
  if (!own || !installedBinary(self)) { err("only a released program places itself"); return 2; }
  if (brewed(asked)) return OF_BREW;
  const bin = isThere(asked) ? installedBinary(asked) : asked;
  if (!bin || basename(bin) !== "shikigami") { err(asked + " is not an installed shikigami"); return 2; }
  const wait = deps.wait ?? 5 * 60_000;
  const code = await alone(env, wait, () => {}, async () => {
    const there = existsSync(bin), have = there ? parseVersion(versionOf(bin, env)) : null;
    if (there && !have) { err("cannot determine installed version"); return 2; }
    if (have && compareVersions(have, own) >= 0) return NOT_OLDER;
    if (args.includes("--quietly")) for (const until = Date.now() + wait; (deps.working ?? (() => working(env)))(); await Bun.sleep(deps.pause ?? 2000)) if (Date.now() >= until) return OTHER_RUNS;
    const dir = dirname(bin), next = join(dir, ".shikigami." + crypto.randomUUID());
    let created = false;
    try {
      mkdirSync(dir, { recursive: true });
      // Written anew instead of copied: a copy would also take over the mark of a download, and macOS ask about it.
      writeFileSync(next, readFileSync(self), { mode: 0o755, flag: "wx" });
      created = true;
      const got = versionOf(next, env);
      if (got !== version) throw Error("the copy says " + (got || "nothing"));
      renameSync(next, bin); // in one step: there is always one that runs
    } catch (e) {
      if (created) try { rmSync(next, { force: true }); } catch { /* it does no harm */ }
      err(e instanceof Error ? e.message : String(e));
      return 2;
    }
    // From here on it is installed, and what does not work now has a command of its own.
    const run = (...a: string[]) => spawnSync(bin, a, { stdio: ["ignore", "inherit", "inherit"], timeout: 10 * 60_000, env: { ...env, SHIKIGAMI_NO_UPDATE_CHECK: "1" } }).status === 0;
    if (there && !run("lark", "_refresh")) err("the services were not restarted");
    if (!isThere(join(dir, "shiki")) && !Bun.which("shiki", { PATH: env.PATH ?? "" })) try { symlinkSync("shikigami", join(dir, "shiki")); } catch { /* only a short name */ }
    if (env.SHIKIGAMI_INSTALL_SKILL !== "0" && !run("skill", "install")) err("the skill was not installed");
    return 0;
  });
  return code ?? OTHER_RUNS;
}
/** Also a link that leads nowhere is somebody's. */
const isThere = (path: string): boolean => { if (existsSync(path)) return true; try { readlinkSync(path); return true; } catch { return false; } };
