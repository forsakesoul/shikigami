// An explicitly requested, foreground diagnostic. Neither the on-call service
// nor ordinary doctor invocations start this loop.
import { spawnSync } from "node:child_process";
import { closeSync, fsyncSync, mkdirSync, openSync, writeSync } from "node:fs";
import { basename, join } from "node:path";
import { cacheDir } from "../update-state.ts";
import { rexCheck } from "./rex-server.ts";

/** ps reports percentages of one core. Never retain the executable path. */
export function cpuSnapshot(rows: string) {
  const top: { family: string; percent: number }[] = [];
  const totals = { rex: 0, tccd: 0, claude: 0, codex: 0, shikigami: 0, all: 0 };
  let count = 0;
  for (const row of rows.split("\n")) {
    const m = /^\s*(\d+(?:\.\d+)?)\s+(.+)$/.exec(row);
    if (!m) continue;
    const value = Number(m[1]);
    if (!Number.isFinite(value)) continue;
    count++;
    totals.all += value;
    const name = basename(m[2]!).toLowerCase().replace(/^shikigami-(arm64|x64)$/, "shikigami");
    const family = name === "rex" || name === "tccd" || name === "claude" || name === "codex" || name === "shikigami" ? name : "other";
    if (family !== "other") totals[family] += value;
    if (value > 0 && (top.length < 3 || value > top[2]!.percent)) {
      top.push({ family, percent: value });
      top.sort((a, b) => b.percent - a.percent);
      if (top.length > 3) top.pop();
    }
  }
  const cpu = count ? Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, Math.round(value * 10) / 10])) : null;
  return { cpu, topCpu: count ? top : null };
}
export function cpuTotals(rows: string) {
  return cpuSnapshot(rows).cpu;
}
function snapshot() {
  if (process.platform !== "darwin") return cpuSnapshot("");
  const r = spawnSync("/bin/ps", ["-axo", "%cpu=,comm="], { encoding: "utf8", timeout: 3000, maxBuffer: 2_000_000,
    env: { LC_ALL: "C" }, stdio: ["ignore","pipe","ignore"] });
  return cpuSnapshot(r.status === 0 ? r.stdout : "");
}

export async function rexWithCpu(cli: string, read = snapshot, check: (cli: string) => ReturnType<typeof rexCheck> = rexCheck) {
  // Capture before waiting for a potentially unresponsive server.
  return { ...read(), ...await check(cli) };
}
const system = { mac: process.platform === "darwin", dir: () => cacheDir(), now: Date.now, cpu: () => snapshot().cpu,
  check: (cli: string) => rexCheck(cli), sleep: (ms: number) => Bun.sleep(ms) };

export async function observeRex(cli: string, minutes: number, read = system) {
  if (!read.mac || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw Error("invalid duration or platform");
  const start = read.now(), end = start + minutes * 60_000;
  const dir = read.dir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "rex-health-" + start + ".jsonl");
  const fd = openSync(file, "wx", 0o600);
  try {
    for (let slot = start; slot < end && read.now() < end; slot += 60_000) {
      const at = read.now();
      const row = { minute: Math.floor((at - start) / 60_000), cpu: read.cpu(), ...await read.check(cli) };
      writeSync(fd, JSON.stringify(row) + "\n");
      fsyncSync(fd);
      // Do not fill gaps with invented observations after sleep.
      slot = Math.max(slot, start + Math.floor((read.now() - start) / 60_000) * 60_000);
      if (slot + 60_000 < end) await read.sleep(Math.max(0, slot + 60_000 - read.now()));
    }
  } finally { closeSync(fd); }
  return basename(file);
}
