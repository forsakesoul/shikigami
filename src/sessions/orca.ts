// The way to a terminal of Orca (github.com/stablyai/orca) that a session runs in. Orca names the pane to what runs there,
// and its own command line lists the terminals and shows one. Nothing is typed, sent or started there.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Exec } from "../platforms/lark/oncall-jump.ts";

/** The pane in ORCA_PANE_KEY, which is tab:pane. The tab may be another one by now. */
export const orcaPane = (key = ""): string | undefined => /^[\w-]+:([\w-]+)$/.exec(key)?.[1];
/** By its place: on Linux another program is called orca. */
export const orcaCli = (): string | undefined => ["/Applications", join(homedir(), "Applications")].map((d) => join(d, "Orca.app/Contents/Resources/bin/orca")).find((p) => existsSync(p));

/** True once Orca says that a window shows it. */
export async function showInOrca(pane: string, cli: string, run: Exec): Promise<boolean> {
  try {
    const list = JSON.parse((await run(cli, "terminal", "list", "--json"))!).result.terminals as { handle: string; leafId: string; connected?: boolean; orphaned?: boolean }[];
    const mine = list.filter((t) => t.leafId === pane && t.connected !== false && t.orphaned !== true);
    if (mine.length !== 1) return false;
    return JSON.parse((await run(cli, "terminal", "switch", "--terminal", mine[0]!.handle, "--json"))!).result.focus.navigated === true;
  } catch { return false; }
}
