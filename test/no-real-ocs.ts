// No test may call the ocs of the person at this computer: what it says would reach their sessions (#632).
//
// Bun starts a program with the settings the test run was started with unless `env` is named, so an OCS_HOME that a test
// has set does not reach it. Most callers also swallow errors, which is why such a call is noted here and fails the run.
import * as child from "node:child_process";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, sep } from "node:path";

type Env = Record<string, string | undefined>;
const started: Env = { ...process.env }, temps = [tmpdir(), realpathSync(tmpdir())];
const noted: string[] = [];

/** Whether this command is an ocs that no test has put there. */
export function realOcs(command: unknown, env: Env = started): boolean {
  if (typeof command !== "string" || !/^ocs(\.exe|\.cmd)?$/i.test(basename(command))) return false;
  const found = command === basename(command) ? Bun.which(command, { PATH: env.PATH ?? "" }) : command;
  if (found === null) return env.PATH === started.PATH; // not installed here, but it is where the tests are run by hand
  return !temps.some((t) => found.startsWith(t + sep));
}
/** What was called since the last look. */
export const calls = (): string[] => noted.splice(0);

function check(command: unknown, args: readonly unknown[], env: Env | undefined): void {
  if (!realOcs(command, env ?? started)) return;
  const what = [command, ...args].slice(0, 3).join(" ");
  noted.push(what);
  throw Error("A test called the real ocs: " + what);
}
/** For node:child_process: (command, args?, options?). */
const node = <F extends (...a: never[]) => unknown>(f: F): F => ((...a: unknown[]) => {
  const args = Array.isArray(a[1]) ? a[1] : [], options = (Array.isArray(a[1]) ? a[2] : a[1]) as { env?: Env } | undefined;
  check(a[0], args, options?.env);
  return (f as unknown as (...x: unknown[]) => unknown)(...a);
}) as unknown as F;
/** For Bun: (command[], options?) or ({ cmd, ... }). */
const bun = <F extends (...a: never[]) => unknown>(f: F): F => ((...a: unknown[]) => {
  const options = (Array.isArray(a[0]) ? a[1] : a[0]) as { cmd?: unknown[]; env?: Env } | undefined, [command, ...args] = Array.isArray(a[0]) ? a[0] : options?.cmd ?? [];
  check(command, args, options?.env);
  return (f as unknown as (...x: unknown[]) => unknown)(...a);
}) as unknown as F;

export function guarded(): typeof child {
  Bun.spawn = bun(Bun.spawn);
  Bun.spawnSync = bun(Bun.spawnSync);
  return { ...child, spawn: node(child.spawn), spawnSync: node(child.spawnSync), execFile: node(child.execFile), execFileSync: node(child.execFileSync) };
}
