import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** Where a program is: what the variable says, else on the PATH or in the usual places, as a service has no PATH of a shell. */
export function programPath(env: NodeJS.ProcessEnv, name: string, variable?: string): string | null {
  const explicit = variable === undefined ? undefined : env[variable];
  if (explicit) return existsSync(explicit) ? explicit : null;
  for (const dir of [...(env.PATH ?? "").split(delimiter), join(homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]) if (dir !== "" && existsSync(join(dir, name))) return join(dir, name);
  return null;
}
