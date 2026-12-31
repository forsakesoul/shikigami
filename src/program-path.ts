import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** Where a program is: what the variable says, else on the PATH or in the usual places, as a service has no PATH of a shell. */
export function programPath(env: NodeJS.ProcessEnv, name: string, variable?: string): string | null {
  const explicit = variable === undefined ? undefined : env[variable];
  if (explicit) return existsSync(explicit) ? explicit : null;
  const win = process.platform === "win32";
  const path = env.PATH ?? (win ? env.Path : undefined) ?? "";
  const file = win && !name.endsWith(".exe") ? name + ".exe" : name;
  const dirs = [...path.split(delimiter), join(homedir(), ".local", "bin")];
  if (!win) dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  for (const dir of dirs) if (dir !== "" && existsSync(join(dir, file))) return join(dir, file);
  return null;
}
