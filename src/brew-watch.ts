// Homebrew changes the program under services that run, without telling them: the user ran `brew upgrade` or `brew uninstall`.
// Each service looks at itself now and then.
import { existsSync, lstatSync, statSync } from "node:fs";
import { spawnDetached } from "./detach.ts";
import { brewed, program, type Brewed } from "./brew.ts";
import { selfCommand } from "./idle.ts";
import { installing } from "./update-state.ts";

export type Change = "same" | "replaced" | "gone";
const SETTLED = 60_000, GONE = 10 * 60_000;
/** Longer between two looks, and the Mac slept: what was seen before does not count. */
const NAP = 2 * 60_000;
const linked = (path: string) => { try { lstatSync(path); return true; } catch { return false; } };
const stamp = (path: string) => { try { const s = statSync(path); return s.ino + " " + s.mtimeMs; } catch { return ""; } };

/** "gone" only when both the link and every version have been away for ten minutes: an upgrade that was cut short leaves one of them. */
export function watchProgram(deps: { here?: Brewed | null; now?: () => number; busy?: () => boolean } = {}): () => Change {
  const here = deps.here === undefined ? brewed() : deps.here, now = deps.now ?? Date.now, busy = deps.busy ?? (() => installing());
  if (!here) return () => "same";
  const began = stamp(here.bin);
  let looked = 0, since = 0, was: Change = "same";
  return () => {
    const at = now(), slept = at - looked > NAP;
    looked = at;
    const file = stamp(here.bin), is: Change = file !== "" ? (file === began || began === "" ? "same" : "replaced") : linked(here.bin) || existsSync(here.keg) ? "same" : "gone";
    if (is !== was || slept) { was = is; since = at; }
    if (is === "same" || busy()) return "same";
    return at - since >= (is === "gone" ? GONE : SETTLED) ? is : "same";
  };
}
/** Can this program be started right now? Not for a moment during an upgrade. */
export const startable = (): boolean => existsSync(program());

let followed = 0;
/** Has the new version move the services to itself, as an upgrade by Shikigami does. */
export function follow(now = Date.now()): void {
  if (now - followed < 10 * 60_000) return;
  followed = now;
  const [command, ...args] = selfCommand();
  spawnDetached(command!, [...args, "lark", "_refresh"], { stdio: "ignore", env: { ...process.env, SHIKIGAMI_NO_UPDATE_CHECK: "1" } }).unref();
}
