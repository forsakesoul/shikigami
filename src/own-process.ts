// Runs a program that answers for itself. macOS asks "… would like to access data from other apps" in the name of the app that
// started a program, however far down. Started from our Mac app, chrome-use would read Chrome's files as Shikigami, which has
// no such permission, while chrome-use has or gets its own. macOS still decides; it only asks about the program that reads.
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CliResult, CliRun } from "./platforms/types.ts";

type Start = (bin: string, args: readonly string[], env: NodeJS.ProcessEnv, out: string, err: string, /** It goes on when this process ends, and adds to its files. */ apart?: boolean) => { pid: number; ended: () => number | undefined };

/** posix_spawn with the responsibility given up, as terminals do for what runs in them. Null where macOS does not offer it. */
export async function starter(): Promise<Start | null> {
  if (process.platform !== "darwin") return null;
  try {
    const { dlopen, ptr } = await import("bun:ffi");
    const c = dlopen("/usr/lib/libSystem.B.dylib", {
      posix_spawn: { args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr"], returns: "i32" },
      posix_spawnattr_init: { args: ["ptr"], returns: "i32" },
      posix_spawnattr_destroy: { args: ["ptr"], returns: "i32" },
      posix_spawnattr_setflags: { args: ["ptr", "i16"], returns: "i32" },
      posix_spawn_file_actions_init: { args: ["ptr"], returns: "i32" },
      posix_spawn_file_actions_destroy: { args: ["ptr"], returns: "i32" },
      posix_spawn_file_actions_addopen: { args: ["ptr", "i32", "ptr", "i32", "i32"], returns: "i32" },
      responsibility_spawnattrs_setdisclaim: { args: ["ptr", "i32"], returns: "i32" },
      waitpid: { args: ["i32", "ptr", "i32"], returns: "i32" },
    }).symbols;
    const text = (s: string) => Buffer.from(s + "\0");
    /** A list of strings for C. The strings are kept with it, so that they are not collected before the call. */
    const list = (items: readonly string[]) => { const kept = items.map(text); return { at: new BigUint64Array([...kept.map((b) => BigInt(ptr(b))), 0n]), kept }; };
    const O_RDONLY = 0, O_WRONLY = 1, CLOEXEC_DEFAULT = 0x4000, NO_HANG = 1, APPEND = 8, OWN_SESSION = 0x400;
    return (bin, args, env, out, err, apart = false) => {
      const attr = new BigUint64Array(1), files = new BigUint64Array(1), pid = new Int32Array(1), status = new Int32Array(1);
      const path = text(bin), argv = list([bin, ...args]), envp = list(Object.entries(env).flatMap(([k, v]) => (v === undefined ? [] : [k + "=" + v])));
      const names = [text("/dev/null"), text(out), text(err)];
      const must = (code: number) => { if (code !== 0) throw new Error("spawn " + code); };
      must(c.posix_spawnattr_init(ptr(attr)));
      must(c.posix_spawn_file_actions_init(ptr(files)));
      try {
        must(c.posix_spawnattr_setflags(ptr(attr), CLOEXEC_DEFAULT | (apart ? OWN_SESSION : 0)));
        must(c.responsibility_spawnattrs_setdisclaim(ptr(attr), 1));
        names.forEach((name, fd) => must(c.posix_spawn_file_actions_addopen(ptr(files), fd, ptr(name), fd === 0 ? O_RDONLY : O_WRONLY | (apart ? APPEND : 0), 0)));
        must(c.posix_spawn(ptr(pid), ptr(path), ptr(files), ptr(attr), ptr(argv.at), ptr(envp.at)));
      } finally { c.posix_spawn_file_actions_destroy(ptr(files)); c.posix_spawnattr_destroy(ptr(attr)); }
      void argv.kept; void envp.kept;
      const id = pid[0]!;
      return { pid: id, ended: () => {
        const got = c.waitpid(id, ptr(status), NO_HANG);
        if (got === 0) return undefined;
        const s = status[0]!;
        return got === id && (s & 0x7f) === 0 ? (s >> 8) & 0xff : 1;
      } };
    };
  } catch { return null; }
}

/** The process in whose name macOS asks for permissions of this one. Null where macOS does not say. */
export async function responsible(pid: number): Promise<number | null> {
  if (process.platform !== "darwin") return null;
  try {
    const { dlopen } = await import("bun:ffi");
    const got = dlopen("/usr/lib/libSystem.B.dylib", { responsibility_get_pid_responsible_for_pid: { args: ["i32"], returns: "i32" } }).symbols.responsibility_get_pid_responsible_for_pid(pid);
    return got > 0 ? got : null;
  } catch { return null; }
}

let start: Promise<Start | null> | undefined;
/** Like the usual runner, which `other` is and which it falls back to. */
export const ownRunner = (bin: string, env: NodeJS.ProcessEnv, timeoutMs: number, other: CliRun): CliRun => async (args) => {
  const run = await (start ??= starter());
  if (run === null) return other(args);
  const dir = mkdtempSync(join(tmpdir(), "shikigami-run-")), out = join(dir, "out"), err = join(dir, "err");
  try {
    for (const f of [out, err]) closeSync(openSync(f, "wx", 0o600));
    let p: ReturnType<Start>;
    try { p = run(bin, args, env, out, err); } catch { return await other(args); }
    const read = (code: number | null): CliResult => ({ code, stdout: readFileSync(out, "utf8"), stderr: readFileSync(err, "utf8") });
    for (const until = Date.now() + timeoutMs; Date.now() < until;) {
      const code = p.ended();
      if (code !== undefined) return read(code);
      await Bun.sleep(25);
    }
    try { process.kill(p.pid, "SIGKILL"); } catch { /* just ended */ }
    for (let i = 0; i < 40 && p.ended() === undefined; i++) await Bun.sleep(25);
    return read(null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
