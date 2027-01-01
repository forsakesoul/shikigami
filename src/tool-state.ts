// What is known of the tools on this computer: their versions, why one is still too old, and which were updated when. A small
// file, so that the service, the app and a command in a session all say the same. The updating is in keep-tools.ts.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { version } from "../package.json";
import { lacks, RAISED, type Raised, type Short, type Why } from "./tool-needs.ts";
import { autoUpdates, cacheDir, type Env } from "./update-state.ts";

const HOUR = 3_600_000, MINUTE = 60_000, DAY = 24 * HOUR;
export const TRIES = 3;
/** Programs that installers put in the usual places are found too: a service has no PATH of a shell. */
export function toolEnv(env: Env): NodeJS.ProcessEnv {
  const home = env.HOME || homedir(), had = (env.PATH ?? "").split(delimiter).filter(Boolean);
  return { ...env, PATH: [...new Set([...had, join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])].join(delimiter) } as NodeJS.ProcessEnv;
}

/** Why a tool was not brought to a version. `next`: not before then. `tries`: how often it failed since `day`. */
export interface Mark { least: string; why: Why; said?: string; next: number; day?: number; tries?: number }
interface State {
  /** The Shikigami that looked last: a new one may need more of them. */
  by?: string;
  /** Somebody looks since then. */
  claimed?: number;
  have: Partial<Record<Raised, { version: string; stamp: string; at?: number }>>;
  marks: Partial<Record<Raised, Mark>>;
  /** Tools that got a new version here, for the sessions that were open then. */
  renewed: Record<string, { version: string; at: number }>;
  /** Tools whose skill was left as it was in an update, because somebody seems to have changed it. */
  copies: Record<string, number>;
}
const path = (env: Env) => join(cacheDir(env), "tool-versions.json");
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export function toolState(env: Env = process.env): State {
  let v: unknown;
  try { v = JSON.parse(readFileSync(path(env), "utf8")); } catch { /* nothing is known yet */ }
  const x = isObject(v) ? v : {}, part = (k: string) => (isObject(x[k]) ? x[k] : {}) as never;
  return { ...(typeof x.by === "string" ? { by: x.by } : {}), ...(typeof x.claimed === "number" ? { claimed: x.claimed } : {}), have: part("have"), marks: part("marks"), renewed: part("renewed"), copies: part("copies") };
}
export function noteTools(env: Env, change: (s: State) => void): void {
  const s = toolState(env), next = path(env) + "." + process.pid + ".tmp";
  change(s);
  mkdirSync(cacheDir(env), { recursive: true });
  writeFileSync(next, JSON.stringify(s) + "\n", { mode: 0o600 });
  renameSync(next, path(env));
}

/** Where a tool is, and a sign of which file that is; null: not installed. */
export function toolAt(tool: string, env: Env): { bin: string; stamp: string } | null {
  const bin = Bun.which(tool, { PATH: toolEnv(env).PATH });
  if (bin === null) return null;
  try { const s = statSync(bin); return { bin, stamp: bin + ":" + s.mtimeMs + ":" + s.size }; } catch { return null; }
}
/** The version that was found last, if the same file is still there. */
export const knownVersion = (tool: Raised, env: Env, s = toolState(env)): string | undefined => { const at = toolAt(tool, env), h = s.have[tool]; return at && h?.stamp === at.stamp ? h.version : undefined; };

/** The tools that are too old for something in this Shikigami, going by what was found last. Starts nothing. */
export function shortTools(env: Env = process.env, now = Date.now()): Short[] {
  const s = toolState(env);
  return RAISED.flatMap((tool) => {
    const have = knownVersion(tool, env, s), gone = have === undefined ? undefined : lacks(tool, have), m = s.marks[tool];
    if (!gone) return [];
    const same = m !== undefined && m.least === gone.least && (m.why !== "busy" || m.next + HOUR > now), auto = autoUpdates(env);
    const why: Why = same && m.why === "unreleased" ? m.why : !auto || (same && m.why === "off") ? "off" : same ? m.why : "soon";
    return [{ tool, have: have!, ...gone, why, ...(same && why === m.why && m.said ? { said: m.said } : {}) }];
  });
}

/** Is it time to compare the versions: at once after an update of Shikigami, and when one that was put off is due? */
export function toolsDue(env: Env, now = Date.now()): boolean {
  const s = toolState(env);
  if (s.claimed !== undefined && s.claimed <= now && now - s.claimed < 15 * MINUTE) return false;
  return s.by !== version || (autoUpdates(env) && Object.values(s.marks).some((m) => m.why !== "off" && (m.next <= now || m.next > now + 2 * DAY)));
}
export const claimTools = (env: Env, now = Date.now()): void => noteTools(env, (s) => { s.claimed = now; });
/** This Shikigami has looked. */
export const toolsLooked = (env: Env): void => noteTools(env, (s) => { s.by = version; delete s.claimed; });

/** When to try again: after an hour, then after four, and then the next day. */
export function failedMark(was: Mark | undefined, least: string, said: string, now: number): Mark {
  const same = was?.why === "failed" && was.least === least && was.day !== undefined && now - was.day < DAY, day = same ? was.day! : now, tries = (same ? was.tries ?? 0 : 0) + 1;
  return { least, why: "failed", ...(said ? { said } : {}), day, tries, next: tries >= TRIES ? day + DAY : now + (tries === 1 ? HOUR : 4 * HOUR) };
}
