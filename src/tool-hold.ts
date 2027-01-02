// Shikigami upgrades wechat-use itself, and says so for that time: its WeChat is not opened meanwhile, and nobody is told that it
// does not answer. wechat-use says the same in a file of its own (platforms/wechat/hold.ts).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { shikigamiHome, type Env } from "./update-state.ts";

export const holdPath = (env: Env = process.env): string => join(shikigamiHome(env), "wechat-upgrade.json");
// Terminal setup can overlap a Tools upgrade. Each clears only its own mark.
export const setupHoldPath = (): string => holdPath() + ".setup";
/** Runs `work` with the mark there. Should this process end in between, the mark is over after `ms`. */
export async function whileUpgrading<T>(ids: readonly string[], ms: number, work: () => Promise<T>, env: Env = process.env, now = Date.now()): Promise<T> {
  if (!ids.includes("wechat-use")) return work();
  const path = holdPath(env);
  try {
    mkdirSync(shikigamiHome(env), { recursive: true });
    writeFileSync(path, JSON.stringify({ schema: "wechat-use/maintenance/v1", until_unix_ms: now + ms }) + "\n");
  } catch { /* then it is only not said */ }
  try { return await work(); } finally { rmSync(path, { force: true }); }
}
