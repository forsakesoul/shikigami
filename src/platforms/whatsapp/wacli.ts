// Running wacli (github.com/openclaw/wacli, MIT), which signs in to WhatsApp as one of the user's linked devices, and
// reading its JSON. Shikigami has a store of its own: an account that the user set up for wacli is never looked at.
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { cliRunner } from "../run.ts";
import type { ChatError, ChatResult, CliResult, CliRun } from "../types.ts";

type Env = NodeJS.ProcessEnv;
export type Json = Record<string, unknown>;
export const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const base = (env: Env): string => env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami");
/** The linked device and its messages. */
export const storeDir = (env: Env = process.env): string => join(base(env), "oncall", "whatsapp", "store");
/** Where Shikigami puts a wacli that it downloaded (install.ts). */
export const ownDir = (env: Env = process.env): string => join(base(env), "tools", "wacli");
export const programName = (platform: NodeJS.Platform = process.platform): string => (platform === "win32" ? "wacli.exe" : "wacli");

/** Older ones do not hand a send over to the process that listens, or print messages otherwise. */
export const OLDEST = [0, 28, 0] as const;
export function newEnough(version: string): boolean {
  const v = /(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1).map(Number);
  if (!v) return false;
  for (const [i, least] of OLDEST.entries()) if (v[i] !== least) return v[i]! > least;
  return true;
}
/** The version a program says it is; empty when it does not run. */
export function versionOf(bin: string, env: Env = process.env): string {
  const r = spawnSync(bin, ["version"], { windowsHide: true, env: childEnv(bin, env), encoding: "utf8", timeout: 15_000 });
  return r.status === 0 ? r.stdout.trim() : "";
}

const paths = (env: Env) => (env.PATH ?? (process.platform === "win32" ? env.Path : undefined) ?? "").split(delimiter);

/** The one Shikigami downloaded comes first: its version is known. */
export function wacliPath(env: Env = process.env): string | null {
  const explicit = env.OCS_WACLI_CLI;
  if (explicit) return existsSync(explicit) ? explicit : null;
  const dirs = [ownDir(env), ...paths(env), join(env.HOME || homedir(), ".local", "bin"), ...(process.platform === "win32" ? [] : ["/opt/homebrew/bin", "/usr/local/bin"])];
  return dirs.filter((d) => d !== "").map((d) => join(d, programName())).find((p) => existsSync(p)) ?? null;
}
const mark = (env: Env): string => join(storeDir(env), "shikigami-linked");
/** The account was linked here: wacli said so. Its session.db alone says nothing, it is there as soon as a code is shown. */
export const linkedOnce = (env: Env = process.env): boolean => existsSync(mark(env));

/** None of the user's own settings for wacli: another store, account or webhook must not get in here. */
export function childEnv(bin: string, env: Env): Env {
  const out: Env = {};
  for (const [k, v] of Object.entries(env)) if (!/^WACLI_/i.test(k)) out[k] = v;
  const dirs = [...paths(env), dirname(bin)];
  if (process.platform === "win32") {
    for (const k of Object.keys(out)) if (/^path$/i.test(k)) delete out[k];
  } else dirs.push("/usr/bin", "/bin");
  // The name under "Linked devices" on the phone.
  return { ...out, PATH: [...new Set(dirs.filter((d) => d !== ""))].join(delimiter), WACLI_DEVICE_LABEL: "Shikigami", WACLI_DEVICE_PLATFORM: "DESKTOP" };
}

/** What only looks. It never waits for the process that listens, and cannot change anything. */
const LOOKS = [["auth", "status"], ["messages", "list"], ["messages", "show"], ["chats", "list"], ["chats", "show"], ["groups", "list"], ["contacts", "search"], ["contacts", "show"]];
export const looks = (args: readonly string[]): boolean => LOOKS.some(([a, b]) => args[0] === a && args[1] === b);
/** What else may be run through here. Everything not in these lists is refused: no broadcasts, groups, deletions or profile changes. */
const DOES = [["send", "text"], ["auth", "logout"]];

export function wacliRunner(bin: string, env: Env = process.env, timeoutMs = 120_000): CliRun {
  const run = cliRunner(bin, childEnv(bin, env), timeoutMs), store = ["--store", storeDir(env), "--json"];
  return async (args) => {
    if (looks(args)) return run([...store, "--read-only", ...args]);
    if (!DOES.some(([a, b]) => args[0] === a && args[1] === b)) return { code: 3, stdout: "", stderr: "Shikigami does not run wacli " + args.slice(0, 2).join(" ") };
    // While the process that listens is still starting it holds the store and does not take a send yet.
    return run([...store, "--lock-wait", "20s", "--timeout", "90s", ...args]);
  };
}

/** Nothing went out, for certain: refused before there was a connection. */
const BEFORE = /store is locked|not authenticated|not found in local store|it was not sent|invalid|unknown flag|own (?:phone|number)|--allow-self|does not run wacli/i;
export const surelyUnsent = (e: ChatError): boolean => e.exit === 127 || BEFORE.test(e.message);

/** wacli answers {"success":true,"data":…,"error":null}; an error comes the same way on standard error. */
export function parseWacli(r: CliResult): ChatResult<unknown> {
  const read = (s: string): Json | null => {
    for (const line of [s, ...s.split("\n").reverse()]) { try { const v: unknown = JSON.parse(line); if (isObject(v) && typeof v.success === "boolean") return v; } catch { /* the next line */ } }
    return null;
  };
  const v = read(r.stdout) ?? read(r.stderr);
  if (r.code === 0 && v?.success === true) return { ok: true, value: v.data };
  const message = (typeof v?.error === "string" ? v.error : r.stderr || r.stdout).trim().slice(0, 300);
  const auth = /not authenticated|logged out|session (?:was )?revoked/i.test(message);
  return { ok: false, error: { type: r.code === null ? "timeout" : "wacli", subtype: auth ? "not_authenticated" : /store is locked/i.test(message) ? "locked" : "", message, exit: r.code, auth } };
}

/** The linked account, such as 15550100001@s.whatsapp.net; null: nobody is linked. */
export async function linked(run: CliRun): Promise<ChatResult<string | null>> { return account(parseWacli(await run(["auth", "status"]))); }
/** Asks wacli itself, and notes a yes for linkedOnce. undefined: no clear answer. */
export async function isLinked(bin: string | null, env: Env, run = bin === null ? undefined : wacliRunner(bin, env)): Promise<boolean | undefined> {
  if (!existsSync(join(storeDir(env), "session.db"))) return false;
  const r = run === undefined ? undefined : await linked(run);
  if (!r?.ok) return undefined;
  if (r.value !== null) writeFileSync(mark(env), "", { mode: 0o600 });
  return r.value !== null;
}
export function account(r: ChatResult<unknown>): ChatResult<string | null> {
  if (!r.ok) return r;
  const v = isObject(r.value) ? r.value : {};
  return { ok: true, value: v.authenticated === true && typeof v.linked_jid === "string" ? v.linked_jid : null };
}
