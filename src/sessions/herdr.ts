// The way to a pane of herdr (github.com/ogulcancelik/herdr) that a session runs in. A server holds the panes, and the
// windows that show them come and go: what the server was started in says nothing about where it shows now.
import type { Exec } from "../platforms/lark/oncall-jump.ts";
import type { Look } from "./index.ts";

export interface Herdr { bin: string; socket: string; pane: string }

/** By what herdr gives to all that runs in it. A terminal that was opened from there has a name of its own. */
export function herdrOf(env: (name: string) => string | undefined): Herdr | undefined {
  const socket = env("HERDR_SOCKET_PATH"), pane = env("HERDR_PANE_ID"), bin = env("HERDR_BIN_PATH");
  return env("TERM_PROGRAM") === "herdr" && socket?.startsWith("/") && pane && /^\w[\w:.-]*$/.test(pane) ? { bin: bin?.startsWith("/") ? bin : "herdr", socket, pane } : undefined;
}

/** From 0.9.1 on an open window follows. */
const follows = (version = ""): boolean => { const [a = 0, b = 0, c = 0] = version.split(/[.-]/).map(Number); return a > 0 || b > 9 || (b === 9 && c >= 1); };

/** True once herdr shows the pane, or at least its tab. */
export async function showInHerdr(h: Herdr, run: Exec): Promise<boolean> {
  const herdr = (...args: string[]) => run("/usr/bin/env", "HERDR_SOCKET_PATH=" + h.socket, h.bin, ...args);
  try {
    if (!follows(JSON.parse((await herdr("status", "--json"))!).server.version)) return false;
    // It only knows a pane as an agent once it has recognised the AI in it.
    if ((await herdr("agent", "focus", h.pane)) !== null) return true;
    const tab = JSON.parse((await herdr("pane", "get", h.pane))!).result.pane.tab_id as unknown;
    return typeof tab === "string" && (await herdr("tab", "focus", tab)) !== null;
  } catch { return false; }
}

/** The process of a window that shows this server now. If there are more, any will do: all of them follow. */
export function herdrWindow(socket: string, look: Look): number | undefined {
  const files: { pid: number; at: string; to: string }[] = [];
  let pid = 0, at = "";
  for (const l of (look("/usr/sbin/lsof", "-nP", "-a", "-U", "-c", "herdr", "-Fpdn") ?? "").split("\n")) {
    if (l[0] === "p") pid = Number(l.slice(1));
    else if (l[0] === "d") at = l.slice(1);
    else if (l[0] === "n") files.push({ pid, at, to: l.slice(1) });
  }
  // Windows have a socket of their own beside the one for commands. Each end names the other.
  const windows = socket.replace(/\.sock$/, "-client.sock");
  return files.filter((f) => f.to === windows).flatMap((s) => files.filter((f) => f.pid !== s.pid && f.to === "->" + s.at)).at(-1)?.pid;
}
