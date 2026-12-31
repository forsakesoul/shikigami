// Where memory-use keeps the user's notes.
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";

/** Null where it is not installed or not set up. */
export function findNotes(env: NodeJS.ProcessEnv): string | null {
  const bin = [...(env.PATH ?? "").split(delimiter), join(env.HOME || homedir(), ".local", "bin")].filter(Boolean).map((d) => join(d, "memory-use")).find((f) => existsSync(f));
  if (bin === undefined) return null;
  try {
    const r = Bun.spawnSync([bin, "path"], { env: { ...env, MEMORY_USE_NO_UPDATE_CHECK: "1" }, stdout: "pipe", stderr: "ignore", timeout: 5000 });
    const dir = r.exitCode === 0 ? r.stdout.toString().trim() : "";
    return isAbsolute(dir) && existsSync(join(dir, ".git")) ? realpathSync(dir) : null;
  } catch { return null; }
}
