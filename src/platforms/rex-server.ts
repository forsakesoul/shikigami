// The Rex server on this Mac for `shikigami doctor`: since when it runs, and in whose name macOS asks for the permissions of
// what runs in it. That should be the server itself, whoever started it (#643). It only looks and never starts a server.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { appPath } from "../mac-app.ts";
import { responsible } from "../own-process.ts";
import { rexApp } from "./lark/tabs.ts";
import type { CliRun } from "./types.ts";
import { cliRunner } from "./run.ts";

/** owner: null when it answers for itself, else the name of the program, "?" when macOS does not say. */
export type RexServer = { version: string; since: number; owner: string | null };

// Never echo a program name, arbitrary build label or error from a local command.
export const rexVersion = (raw: unknown): string | null =>
  typeof raw === "string" && /^v?\d{1,4}\.\d{1,4}(?:\.\d{1,6})?$/.test(raw) ? raw : null;

export function attribution(owner: string | null) {
  if (owner === null) return "self";
  if (!owner || owner === "?") return "unknown";
  return /^shikigami(?:-arm64|-x64)?$/i.test(owner) ? "shikigami" : "other";
}

const nameOf = (pid: number): string => basename(spawnSync("/bin/ps", ["-o", "comm=", "-p", String(pid)], { encoding: "utf8", timeout: 5000 }).stdout?.trim() ?? "") || "?";

/** "silent" when it does not answer in time, undefined when there is no server to ask. */
export async function rexServer(rex = [Bun.which("rex"), rexApp()].find((f) => f && existsSync(f)), who = responsible, ms = 10_000): Promise<RexServer | "silent" | undefined> {
  if (process.platform !== "darwin" || !rex) return undefined;
  // In a tab of a Rex on another computer this names that one.
  const { REX_SERVER: _, ...env } = process.env;
  return readRexStatus(cliRunner(rex, env, ms), who, nameOf);
}

export async function readRexStatus(run: CliRun, who: typeof responsible, name: typeof nameOf): Promise<RexServer | "silent" | undefined> {
  const got = await run(["--autostart=false", "server", "status", "--json"]);
  if (got.code === null) return "silent";
  try {
    const { pid, started_at, rex_version } = JSON.parse(got.stdout), since = Date.parse(started_at);
    if (got.code !== 0 || !Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff || typeof started_at !== "string" || !Number.isFinite(since) || since <= 0) return undefined;
    const by = await who(pid);
    return { version: rexVersion(rex_version) ?? "?", since, owner: by === pid ? null : by === null ? "?" : name(by) };
  } catch { return undefined; }
}

const local = {
  mac: process.platform === "darwin",
  server: () => rexServer(),
  macOS: () => productVersion("/usr/bin/sw_vers", ["-productVersion"]),
  app: () => {
    const app = appPath();
    return app && productVersion("/usr/bin/plutil", ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", join(app, "Contents", "Info.plist")]);
  },
};

function productVersion(bin: string, args: string[]): string | undefined {
  const r = spawnSync(bin, args, { encoding: "utf8", timeout: 2000, maxBuffer: 1024, stdio: ["ignore", "pipe", "ignore"] });
  return r.status === 0 ? r.stdout?.trim() : undefined;
}

/** One explicit check. No wall clock, identifiers, command lines, permission changes or background work. */
export async function rexCheck(cli: string, read = local, now = Date.now) {
  const safe = (get: () => string | undefined) => {
    try { return read.mac ? rexVersion(get()) : null; } catch { return null; }
  };
  let server: Awaited<ReturnType<typeof rexServer>>;
  try { if (read.mac) server = await read.server(); } catch { /* no command errors in the report */ }
  const status = !read.mac ? "unsupported" : !server ? "unavailable" : server === "silent" ? "timeout" : "responding";
  const rex = server && server !== "silent" ? server : undefined;
  const age = rex ? now() - rex.since : NaN;
  return {
    shikigami: rexVersion(cli), installedApp: safe(read.app), macOS: safe(read.macOS),
    status, rex: rexVersion(rex?.version), attribution: rex ? attribution(rex.owner) : "unknown",
    uptimeMinutes: Number.isFinite(age) && age >= 0 ? Math.floor(age / 60_000) : null,
  };
}
