// What a feature keeps on this Mac in one JSON file, such as the to-dos and the plans.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { acquireLock } from "./store.ts";
import { platformDir } from "./wake.ts";

type Env = NodeJS.ProcessEnv;
/** `whole` adds what is missing, `tidy` drops what is too old. One that cannot be read throws, or everything would be made a second time. */
export function kept<S extends object>(folder: string, name: string, whole: (s: Partial<S>) => S, tidy: (s: S, now: number) => void) {
  const path = (env: Env) => join(platformDir(env, folder), name);
  const load = (env: Env): S => {
    let s: Partial<S> = {};
    try { s = JSON.parse(readFileSync(path(env), "utf8")) as Partial<S>; } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    return whole(s);
  };
  /** As it is, without a lock: for showing. */
  const look = (env: Env, now: number): S => { const s = load(env); tidy(s, now); return s; };
  /** Read, change and write under a lock. */
  const change = <T>(env: Env, now: number, fn: (s: S) => T): T => {
    const to = path(env);
    mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
    const unlock = acquireLock(to + ".lock", env);
    try {
      const s = load(env), before = JSON.stringify(s);
      tidy(s, now);
      const got = fn(s);
      if (JSON.stringify(s) !== before) {
        const tmp = to + "." + process.pid + ".tmp";
        writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
        renameSync(tmp, to);
      }
      return got;
    } finally { unlock(); }
  };
  return { look, change };
}
