// On-call that was set up before there was Rex moves into a tab of it by itself, in a quiet moment and without a new login item:
// launchd starts the same command again, which then looks after the tab instead of answering itself. Where Rex does not do its
// part, on-call goes on without it as before, and it is tried again after a while.
import { existsSync } from "node:fs";
import { working } from "../../auto-update.ts";
import { ownRunner } from "../../own-process.ts";
import { cliRunner } from "../run.ts";
import { serviceLabel } from "./oncall-bar.ts";
import { rexApp } from "./tabs.ts";

const AGAIN = 60 * 60_000, LOOK = 60_000;
type Notes = { get<T>(key: string): T | null | undefined; set(key: string, value: unknown): void };
const real = {
  now: Date.now as () => number,
  /** Started by the login item itself. What runs in a tab of Rex may have inherited its environment, but has another parent. */
  mine: () => process.platform === "darwin" && process.ppid === 1 && process.env.XPC_SERVICE_NAME === serviceLabel && !process.env.REX_BLOCK,
  rex: () => [Bun.which("rex"), rexApp()].find((f) => f && existsSync(f)) ?? null,
  /** Rex answers. It may be there and not work yet. */
  answers: async (rex: string) => {
    const got = await ownRunner(rex, process.env, 15_000, cliRunner(rex, process.env, 15_000))(["session", "ls", "--json"]).catch(() => null);
    try { return got?.code === 0 && Array.isArray(JSON.parse(got.stdout).sessions); } catch { return false; }
  },
  busy: () => working(),
};
export type RexDeps = typeof real;

const usable = async (desk: Notes, d: RexDeps): Promise<string | null> => {
  if (!d.mine() || d.now() - (desk.get<number>("rexFailed") ?? 0) < AGAIN) return null;
  const rex = d.rex();
  return rex !== null && (await d.answers(rex)) ? rex : null;
};
/** Asked when the login item starts on-call: the Rex whose tab to look after, or null to answer without it. */
export async function rexInstead(desk: Notes, d: RexDeps = real): Promise<string | null> {
  if (!d.mine()) return null; // in a tab: the one who looks after it keeps its notes
  const rex = await usable(desk, d);
  desk.set("supervisor", rex === null ? null : process.pid);
  // Taken back once on-call runs in the tab. If that never happens, the next start does without Rex.
  if (rex !== null) desk.set("rexFailed", d.now());
  return rex;
}
/** Whether on-call, which answers without Rex, should end now so that it starts again in a tab. */
export function rexArrived(desk: Notes, d: RexDeps = real): () => Promise<boolean> {
  let looked = 0;
  return async () => {
    if (d.now() - looked < LOOK) return false;
    looked = d.now();
    return !d.busy() && (await usable(desk, d)) !== null && !d.busy();
  };
}
