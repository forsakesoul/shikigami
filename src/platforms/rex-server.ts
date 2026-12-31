// The Rex server on this Mac for `shikigami doctor`: since when it runs, and in whose name macOS asks for the permissions of
// what runs in it. That should be the server itself, whoever started it (#643). It only looks and never starts a server.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { responsible } from "../own-process.ts";
import { rexApp } from "./lark/tabs.ts";
import { cliRunner } from "./run.ts";

/** owner: null when it answers for itself, else the name of the program, "?" when macOS does not say. */
export type RexServer = { version: string; since: number; owner: string | null };

const nameOf = (pid: number): string => basename(spawnSync("/bin/ps", ["-o", "comm=", "-p", String(pid)], { encoding: "utf8", timeout: 5000 }).stdout?.trim() ?? "") || "?";

/** "silent" when it does not answer in time, undefined when there is no server to ask. */
export async function rexServer(rex = [Bun.which("rex"), rexApp()].find((f) => f && existsSync(f)), who = responsible, ms = 10_000): Promise<RexServer | "silent" | undefined> {
  if (process.platform !== "darwin" || !rex) return undefined;
  // In a tab of a Rex on another computer this names that one.
  const { REX_SERVER: _, ...env } = process.env;
  const got = await cliRunner(rex, env, ms)(["--autostart=false", "server", "status", "--json"]);
  if (got.code === null) return "silent";
  try {
    const { pid, started_at, rex_version } = JSON.parse(got.stdout), since = Date.parse(started_at);
    if (got.code !== 0 || !Number.isInteger(pid) || Number.isNaN(since)) return undefined;
    const by = await who(pid);
    return { version: String(rex_version ?? "?"), since, owner: by === pid ? null : by === null ? "?" : nameOf(by) };
  } catch { return undefined; }
}
