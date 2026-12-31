// What happened on this computer lately, for the anonymous count (stats.ts): which kind of thing, and when it last did. Not in
// which chat, not with whom, not what an error said. Kept only while the user takes part, and only on this computer.
import { mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { shikigamiHome, type Env } from "./update-state.ts";

export type Kind = "sent" | "drafted" | "login" | "read" | "send" | "ai";
const dirOf = (env: Env) => join(shikigamiHome(env), "lately"), HARDLY = 10 * 60_000;

/** One empty file for each kind, and its time says when. Never in the way of what it is about. */
export function lately(kind: Kind, env: Env = process.env, now = Date.now()): void {
  try {
    const home = shikigamiHome(env);
    if (process.env.NODE_ENV === "test" && home === join(userInfo().homedir, ".shikigami")) return; // bun test never writes to the real home
    if (now - happened(kind, env) < HARDLY) return;
    const s = JSON.parse(readFileSync(join(home, "stats.json"), "utf8"));
    if (s?.on !== true || !(s.asked >= 2)) return; // the first explanation did not name this
    mkdirSync(dirOf(env), { recursive: true, mode: 0o700 });
    writeFileSync(join(dirOf(env), kind), "", { mode: 0o600 });
    utimesSync(join(dirOf(env), kind), now / 1000, now / 1000);
  } catch { /* it is not counted */ }
}
/** When it last did, 0 for never. */
export function happened(kind: Kind, env: Env): number { try { return statSync(join(dirOf(env), kind)).mtimeMs; } catch { return 0; } }
export const forgetLately = (env: Env): void => rmSync(dirOf(env), { recursive: true, force: true });
