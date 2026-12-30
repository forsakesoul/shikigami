// The service is started by the system and not by a shell, so it does not know what the user sets in one. A few variables are
// asked of the user's login shell: those that the settings of their AI name, and the proxy. The values stay in memory. They
// are never written to a file, a log or the arguments of a program.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { basename, isAbsolute } from "node:path";

type Env = NodeJS.ProcessEnv;
const PROXY = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"], AROUND = ["NO_PROXY", "no_proxy"];
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/, PATIENCE_MS = 5_000, KEEP_MS = 6 * 3_600_000;

/** Null where there is none to ask: on Windows programs get the user's variables anyway, and whoever was started from a terminal has them. */
function shellOf(env: Env): string | null {
  if (process.platform === "win32" || env.TERM) return null;
  let shell = env.SHELL;
  // Only for the user themselves: with another home it would read what is not meant.
  if (!shell) try { const u = userInfo(); if ((env.HOME ?? homedir()) === u.homedir) shell = u.shell ?? undefined; } catch { /* unknown to the system */ }
  return shell && isAbsolute(shell) && existsSync(shell) && !/^(?:false|nologin)$/.test(basename(shell)) ? shell : null;
}
/** By shell and home: each name with its value, or that the shell has none. */
const had = new Map<string, { at: number; got: Map<string, string | undefined> }>();
/** Asks anew the next time. */
export const forgetShell = (): void => had.clear();
function ask(shell: string, wanted: readonly string[], env: Env, patience: number): Record<string, string> {
  const at = shell + "\0" + (env.HOME ?? "");
  let kept = had.get(at);
  if (!kept || Date.now() - kept.at > KEEP_MS) had.set(at, kept = { at: Date.now(), got: new Map() });
  const { got } = kept, names = wanted.filter((n) => !got.has(n));
  if (names.length > 0) {
    // Whatever its settings print stands before, between or after: only what is between two marks counts. printenv, since every shell has it.
    const mark = randomUUID(), script = ["echo", ...names.flatMap((n) => ["echo " + mark + n, "/usr/bin/printenv " + n]), "echo " + mark].join("; ");
    const own: Env = { ...env, TERM: "dumb", DISABLE_AUTO_UPDATE: "true" }, csh = /csh$/.test(shell);
    const r = spawnSync(shell, [...(csh ? [] : ["-l"]), "-i", "-c", script], { env: own, cwd: "/", encoding: "utf8", timeout: patience, killSignal: "SIGKILL", maxBuffer: 1 << 20, stdio: ["ignore", "pipe", "ignore"] });
    for (const n of names) got.set(n, undefined);
    for (const p of (r.stdout ?? "").split(mark).slice(1, -1)) {
      const end = p.indexOf("\n"), name = p.slice(0, end), value = p.slice(end + 1).replace(/\r?\n$/, "");
      if (names.includes(name) && value !== "") got.set(name, value);
    }
  }
  return Object.fromEntries(wanted.flatMap((n) => { const v = got.get(n); return v === undefined ? [] : [[n, v]]; }));
}
/** The environment with what is missing of these, and of the proxy where none is set. Takes a moment the first time. */
export function withShell(env: Env, names: readonly string[], patience = PATIENCE_MS): Env {
  const shell = shellOf(env);
  if (shell === null) return env;
  const proxy = PROXY.some((k) => env[k]) ? [] : [...PROXY, ...AROUND.filter((k) => !env[k])];
  const missing = [...new Set([...names.filter((n) => NAME.test(n) && !env[n]), ...proxy])];
  return missing.length === 0 ? env : { ...env, ...ask(shell, missing, env, patience) };
}
