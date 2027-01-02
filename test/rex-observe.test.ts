import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cpuSnapshot, cpuTotals, observeRex, rexWithCpu } from "../src/platforms/rex-observe.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

test("only process families and totals leave the parser", () => {
  expect(cpuTotals("bad")).toBeNull();
  const cpu = cpuTotals(" 1.1 /private/A B/Rex\n0.2 rex\n 85.0 /private/tccd\n 2 shikigami-arm64\n 12.0 /secret/other");
  expect(cpu).toEqual({ rex: 1.3, tccd: 85, claude: 0, codex: 0, shikigami: 2, all: 100.3 });
});
test("private, incremental reports do not backfill sleep or overwrite an existing file", async () => {
  const dir = tempDir("rex-observe-");
  let clock = 0;
  const fake = { mac: true, dir: () => dir, now: () => clock, cpu: () => null,
    check: async () => ({ status:"timeout" as const, installedApp:null, rex:null, macOS:null, shikigami:null, attribution:"unknown" as const, uptimeMinutes:null }),
    sleep: async (ms:number) => {clock += ms + 60_000;} };
  await expect(observeRex("x", 0, fake)).rejects.toThrow();
  await expect(observeRex("x", 720, {...fake,mac:false})).rejects.toThrow();
  expect(readdirSync(dir)).toEqual([]);
  const name = await observeRex("x", 4, fake), path = join(dir,name);
  const content = readFileSync(path,"utf8");
  expect(content.trim().split("\n").map(l=>JSON.parse(l).minute)).toEqual([0,2]);
  if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
  clock = 0;
  await expect(observeRex("x",1,fake)).rejects.toThrow();
  expect(readFileSync(path,"utf8")).toBe(content);
});

test("one-shot CPU ranks individual processes before the server check and never exposes unknown names", async () => {
  const calls: string[] = [];
  const report = await rexWithCpu("1.0.0", () => {
    calls.push("cpu");
    return cpuSnapshot(" 5 rex\n45 /private/Claude\n110.2 /private/secret\n40 claude\n0 tccd");
  }, async () => {
    calls.push("check");
    return { status: "timeout", installedApp: null, rex: null, macOS: null, shikigami: null, attribution: "unknown", uptimeMinutes: null };
  });
  expect(calls).toEqual(["cpu", "check"]);
  expect(report.topCpu).toEqual([{ family: "other", percent: 110.2 }, { family: "claude", percent: 45 }, { family: "claude", percent: 40 }]);
  expect(report.cpu?.claude).toBe(85);
  expect(report.status).toBe("timeout");
  expect(JSON.stringify(report)).not.toMatch(/private|secret/);
  expect(cpuSnapshot("unavailable")).toEqual({ cpu: null, topCpu: null });
  expect(cpuSnapshot("0 rex").topCpu).toEqual([]);
});
