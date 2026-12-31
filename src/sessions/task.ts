// A new session with a task of its own, where the user's sessions are: in a tab of Rex, else in the terminal they use.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { Sessions, systemDeps } from "./index.ts";

/** The address of the new session, or why there is none. `ai`: left out, the usual one. */
export async function taskSession(title: string, task: string, dir: string, env: NodeJS.ProcessEnv, ai?: "claude" | "codex", sessions = new Sessions(systemDeps(env))): Promise<{ address: string } | { error: string }> {
  const place = await sessions.place();
  if (place !== undefined && ai !== "codex") {
    const address = await sessions.begin(title, task, dir);
    if (address !== null) return { address };
  }
  // Only ocs learns the address of a new one of Codex. It knows Rex, tmux, Terminal, iTerm and, from 0.9.63 on, Ghostty.
  const via = ai === "codex" && place === "iTerm" && existsSync("/Applications/iTerm.app") ? ["--via", "iterm"] : ai === "codex" && place === "Ghostty" ? ["--via", "ghostty"] : [];
  const spawn = (via: string[]) => spawnSync("ocs", ["spawn", dir, ...(ai ? ["--host", ai] : []), ...via, "--no-report", "--json", "--title", title, "--", task], { env, encoding: "utf8", timeout: 60_000 });
  let r = spawn(via);
  // An older ocs, or an older Ghostty: it says so before it opens anything, and picks a terminal itself then.
  if (via[1] === "ghostty" && r.status !== 0 && /--via ghostty/.test(r.stderr ?? "")) r = spawn([]);
  try {
    const out = JSON.parse((r.stdout ?? "").trim().split("\n").at(-1) ?? "") as { address?: unknown; started?: unknown };
    if (typeof out.address === "string" && out.started !== false) return { address: out.address };
  } catch { /* said below */ }
  return { error: ((r.stderr ?? "").trim() || String(r.error?.message ?? "")).split("\n")[0]!.slice(0, 200) };
}
